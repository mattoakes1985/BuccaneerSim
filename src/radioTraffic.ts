import { LIGHTNING_LEADER } from "./lightningPatrol.ts";
/**
 * Turns simulation events into radio calls. Reads state only; it never changes the aircraft it describes.
 * The listener is any station, so the same traffic can serve a different player aircraft or crew position.
 * Ranges, cooldowns and wording are provisional game values. Contact reports use only radar tracks (E11.3), and come from whoever holds the track:
 * a patrol aircraft with its own radar, or the station ashore for the rest and for a patrol that cannot be heard (E06.7).
 * Collision and runway warnings use true positions on purpose: a missed sweep must never silence a safety call.
 */
import { airContact } from "./airContact.ts";
import type { ContactCall } from "./navigation.ts";
import { contactName } from "./radarPicture.ts";
import { runwayBusy } from "./aiSortie.ts";
import type { Runway } from "./airfieldGeometry.ts";
import type { AutonomousAircraft } from "./autonomousAircraft.ts";
import type { RadarTrack } from "./radarSensor.ts";
import type { OrderKind } from "./orders.ts";
import type { SkirmishEvent } from "./skirmish.ts";
import type { TheatreEvent } from "./theatre.ts";
import { createRadioNetwork, phraseText, transmissionSeconds, type Channel } from "./radioNetwork.ts";
import type { QueuedRadio } from "./radioQueue.ts";
import { ARK_STATION, type DeckFix } from "./shipTalkdown.ts";
import { createTalkdown, type Steer, type TalkdownFix } from "./talkdown.ts";
import type { PatrolEvent } from "./airPatrol.ts";
import type { FighterEvent } from "./playerIntercept.ts";
import { acknowledgement, agrees, type RadioReply } from "./radioReplies.ts";
import { cruiserRadioStation, radioStation, type RadioTransmission } from "./radioStations.ts";

export interface RadioListener {
  stationId: string;
  north: number; east: number; altitude: number; heading: number;
  northMps: number; eastMps: number;
  onGround: boolean;
  /** The runway the listener is landing on, or happens to be lined up with. */
  landing?: ListenerLanding;
  /** Where the listener is on the approach to the carrier, once her controller is bringing them in. */
  deck?: DeckFix;
}
export interface ListenerLanding {
  /** Changes when the listener picks another runway. */
  id: string;
  /** The listener asked for this runway, so the tower talks to them about it. */
  requested: boolean;
  tower: string;
  /** Phrases for reporting inbound and for being told to join. */
  inbound: string; join: string; ask: string;
  runway: Runway; crossing: readonly Runway[]; elevation: number;
  /** Metres to the aiming point while on final. */
  finalRange?: number;
  /** Where the listener is on the approach, once they have asked to be talked down. */
  talkdown?: Pick<TalkdownFix, "number" | "range" | "right" | "error" | "safeFt">;
}
export interface RadioWorld {
  time: number;
  listener: RadioListener;
  aircraft: readonly { id: string; state: AutonomousAircraft }[];
  /** What the radar station and the patrols hold, including the listener when the station can see them. */
  tracks: readonly RadarTrack[];
  /** Ships the listener might recognise by eye. */
  ships?: readonly { id: string; north: number; east: number; altitude?: number }[];
  /** What the listener is doing. On an exercise, real calls open with "no duff". One on the way to land, or already on a call, is not sent to look at anything else.
   * "undisturbed" is an exercise that the controller is leaving alone. */
  busy?: "exercise" | "undisturbed" | "engaged";
  /** The listener flies a fighter: aircraft are their work, and ships are not. The contact they have been sent to, and the one their own radar holds. */
  fighter?: { target?: string; ownRadar?: string; /** What they have chosen to steer for, sent or not. */ heading?: string };
  /** The listener is about to land on a deck that is in use. */
  foulDeck?: boolean;
}
const TALKDOWN = "moray-talkdown", ARK = ARK_STATION;
/** Closer in than this there is no time to call the ship first. */
const CALL_SHIP_METRES = 2500;
/** Ark Royal talks an aircraft down from further out than she can otherwise be overheard. */
const DECK_TALKDOWN_NM = 30;
/** Which stations a formation talks to, and where it calls. */
export interface RadioFlight { leader: string; wingman: string; ground: string; tower: string; radar: string }
/** What the listener has already been told, so a new flight does not start the introductions again. */
export interface RadioMemory {
  /** Strangers named so far. */
  known: readonly string[];
  /** When each reported contact was last held. */
  reported: Readonly<Record<string, number>>;
}
export interface RadioTrafficOptions {
  flights: readonly RadioFlight[];
  /** Aircraft that check in with radar as they patrol. */
  patrols: readonly { id: string; radar: string }[];
  /** Friendly aircraft the listener can call: how the listener asks, how the radar station names them, and how it calls them up. */
  friends?: Readonly<Record<string, { ask?: string; name: string; call?: string; /** What the radar station says when somebody calls it and it is lost. */ gone?: string }>>;
  /** A ship that controls her own deck, and the aircraft she operates. The ship is also in `ships`. */
  carrier?: { ship: string; aircraft: string };
  radar: string;
  /** Patrol aircraft that finds ships. */
  surfaceSearch?: string;
  /** Aircraft and ships that are not friendly. The controller reports these and nothing else, and cannot name them until the listener has seen them: the listener's report, the reply, and the name from then on. */
  strangers?: Readonly<Record<string, { report: string; reply: string; identity: string; name: string; sightNm?: number; /** The reply when the listener is to wait with an aircraft for the fighters, and when they are the fighter and see it home. */ stay?: string; escort?: string }>>;
  /** What was heard on earlier flights. */
  memory?: RadioMemory;
  /** Stations worked by a player are never spoken for. */
  isAi?: (stationId: string) => boolean;
}

const OBSERVE_SECONDS = 0.25;
const CONTACT_COOLDOWN = 12, CONTACT_MEMORY = 120, CHECK_IN_COOLDOWN = 420;
/** Calls to other aircraft that the listener only overhears: how often each kind comes, and the quiet left between any two of them. */
const VECTOR_COOLDOWN = 60, PASSED_COOLDOWN = 600, PASSED_NM = 40, PASSING_COOLDOWN = 300, PASSING_NM = 8, PASSING_FEET = 3000, IN_SIGHT_NM = 5, KEEP_CLEAR_NM = 6, CHATTER_GAP = 30;
/** Close to the field the tower has the aircraft, so losing it from radar is not worth a call. */
const SERVICE_COOLDOWN = 30, TOWER_NM = 5;
/** Updates come when a threat has moved noticeably, one a minute at most, and less often for ships and once it has been named. */
const UPDATE_COOLDOWN = 60, SLOW_COOLDOWN = 120, MOVED_NM = 3, MOVED_SHARE = 0.2, MOVED_DEGREES = 25, UPDATE_NEAREST_NM = 2;
/** How long radar gets to find an aircraft that has just taken off or started, before positions are given from the station instead. */
const FIND_SECONDS = 20;
/** Plots jump about, so a course is averaged over about this long before it is spoken. */
const COURSE_SECONDS = 20, SLOWEST_INTERCEPT = 150, ON_COURSE_DEGREES = 15;
/** Spoken numbers are slow, so a steer close to the bearing goes unsaid, and an update leaves out a height or heading that has hardly changed. */
const SAME_STEER = 20, SAME_HEADING = 30, SAME_FEET = 3000;
/** Close enough, for long enough, to recognise a large aircraft. Provisional; cloud and view direction are ignored. */
const SIGHT_NM = 1, SIGHT_SECONDS = 5, FORGET_SECONDS = 120, FORGET_NM = 5;
/** From the order to scramble until the fighters are flying, how fast they then go, and how much sooner the listener must be to be asked. */
const SCRAMBLE_SECONDS = 170, FIGHTER_SPEED = 260, SOONER_SECONDS = 30;
/** The fighters have the contact in sight and say so. */
const TAKEN_OVER_SECONDS = 5;
const ATTACK_COOLDOWN = 40, TRAFFIC_COOLDOWN = 60, GO_AROUND_COOLDOWN = 30, GO_AROUND_METRES = 2500, FINALS_METRES = 5000, LAST_CLEARANCE_METRES = 500, WAVE_OFF_COOLDOWN = 20;
/** The listener may be stepping through the runways, so the tower waits for them to settle on one. */
const SETTLED_SECONDS = 4;
/** An order to find a ship goes unsaid this soon after the report that asked for it. */
const JUST_ASKED_SECONDS = 60;
/** An answer goes ahead of other calls, and waits this long for the channel, so that it is never lost behind a long one. */
const ANSWER_WAIT = 45;
const NM = 1852, FEET = 0.3048;

/** Closest approach within 40 s, passing within 1 km and 1,000 ft. Slow closure, as when joining formation, is ignored. */
export function trafficConflict(own: RadioListener, other: AutonomousAircraft): boolean {
  const n = other.north - own.north, e = other.east - own.east;
  const vn = Math.cos(other.heading) * other.speed - own.northMps, ve = Math.sin(other.heading) * other.speed - own.eastMps;
  const range = Math.hypot(n, e), closing = -(n * vn + e * ve) / Math.max(1, range), speed = vn * vn + ve * ve;
  if (closing < 40 || range > 4 * NM || Math.abs(other.altitude - own.altitude) > 1000 * FEET) return false;
  const t = -(n * vn + e * ve) / speed;
  return t < 40 && Math.hypot(n + vn * t, e + ve * t) < 1000;
}

const horizonNm = (a: number, b: number) => 1.23 * (Math.sqrt(Math.max(0, a) / FEET) + Math.sqrt(Math.max(0, b) / FEET));
const airborne = (s: AutonomousAircraft) => s.phase === undefined || ["climb", "patrol", "approach"].includes(s.phase);
const vertical = (feet: number) => feet > 500 ? "above" : feet < -500 ? "below" : "level";
const compass = (radians: number) => (radians * 180 / Math.PI + 360) % 360;
/** Spoken headings are rounded to ten degrees, and north is 360. */
const heading = (degrees: number) => digits(Math.round(degrees / 10) * 10 % 360 || 360, 3);
const turn = (from: number, to: number) => Math.abs(((to - from) % 360 + 540) % 360 - 180);

interface Course { north: number; east: number; northMps: number; eastMps: number }
/** Seconds to meet a moving contact at the listener's speed, and where. Undefined when it cannot be caught. */
function interceptIn(own: Course, contact: Course): { seconds: number; n: number; e: number } | undefined {
  const n = contact.north - own.north, e = contact.east - own.east, vn = contact.northMps, ve = contact.eastMps;
  const speed = Math.max(SLOWEST_INTERCEPT, Math.hypot(own.northMps, own.eastMps));
  const a = vn * vn + ve * ve - speed * speed, b = 2 * (n * vn + e * ve), c = n * n + e * e, root = b * b - 4 * a * c;
  const times = (Math.abs(a) < 1 ? [-c / b] : [(-b - Math.sqrt(root)) / (2 * a), (-b + Math.sqrt(root)) / (2 * a)]).filter(t => t > 0 && t < Infinity);
  if (!times.length) return undefined;
  const seconds = Math.min(...times);
  return { seconds, n: n + vn * seconds, e: e + ve * seconds };
}
/** Course to steer to meet a moving contact, in degrees. Straight at it when it cannot be caught. */
export function interceptHeading(own: Course, contact: Course): number {
  const { n, e } = interceptIn(own, contact) ?? { n: contact.north - own.north, e: contact.east - own.east };
  return compass(Math.atan2(e, n));
}
const digits = (value: number, width = 1) => [...String(value).padStart(width, "0")].map(d => "digit" + d);

interface Seen { phase?: string; leg?: string; along: number; joined: number; goArounds: number; waypoint: number }
const snapshot = (s: AutonomousAircraft): Seen => ({ phase: s.phase, leg: s.sortie?.leg, along: s.sortie?.along ?? 0,
  joined: s.sortie?.joined ?? 0, goArounds: s.sortie?.goArounds ?? 0, waypoint: s.waypoint });

/**
 * Something the listener asks for: the radar picture, clearance from the tower, or where a friendly aircraft is.
 * Or an answer to a call they were just given.
 */
export type RadioRequest = "picture" | "landing" | { readonly position: string } | { readonly reply: RadioReply; readonly to: RadioTransmission };
/** How many contacts a controller reads out before it is too much to take in. */
const PICTURE_CONTACTS = 3;

export function createRadioTraffic(options: RadioTrafficOptions) {
  const { isAi = () => true } = options;
  const network = createRadioNetwork(m => transmissionSeconds(m, radioStation(m.stationId)?.voiceId ?? ""));
  const seen = new Map<string, Seen>(), reported = new Map<string, number>(Object.entries(options.memory?.reported ?? {})), held = new Set<string>();
  const sighted = new Map<string, number>(), known = new Set<string>(options.memory?.known), trackedAt = new Map<string, number>(), fromListener = new Map<string, ContactCall>();
  /** The last call about each threat on this flight, and whether its position was from the listener. */
  const called = new Map<string, { at: number; bearing: number; rangeNm: number; own: boolean; heading: number; altitudeFt: number }>(), courses = new Map<string, { northMps: number; eastMps: number }>();
  const pending: TheatreEvent[] = [];
  let observedAt = -Infinity, identified = false, unseenSince: number | undefined, coursesAt = -Infinity;
  /** Strangers the listener has answered about, those they are going to look at, and aircraft they have been asked to look at. */
  const settled = new Set<string>(), looking = new Set<string>(), requested = new Set<string>();
  /** Aircraft the listener has been told to leave to the fighters. */
  const left = new Set<string>();
  /** When radar last had something to say to other aircraft, and who has taken off without checking in yet. */
  let chatterAt = -Infinity;
  const departed = new Set<string>();
  /** Contacts that the patrols have passed on among themselves without troubling the listener, who was on an exercise. */
  const unmentioned = new Set<string>();
  /** When the listener was last asked to find each ship. */
  const foundAt = new Map<string, number>();
  /** Contacts the listener has said they hold on their own radar. */
  const ownHeld = new Set<string>();
  const asked: { request: RadioRequest; alert?: string }[] = [];
  let world: RadioWorld;
  /** How far the listener's arrival has got with the tower. */
  let circuit: { id: string; inbound: boolean; finals: boolean; cleared: boolean } | undefined;
  /** The runway the listener last asked for, and when. */
  let destination: { id?: string; since: number } = { since: -Infinity };
  /** The radar controller, while the listener is being talked down. */
  let controller: ReturnType<typeof createTalkdown> | undefined, inContact = false, controllerStation = TALKDOWN;

  const stranger = (id: string) => !!options.strangers?.[id] && !known.has(id);
  const strangerName = (id: string) => options.strangers?.[id] && (known.has(id) ? options.strangers[id].name : "Unidentified");
  const state = (id: string) => world.aircraft.find(a => a.id === id)?.state;
  const distanceNm = (p: { north: number; east: number }) => Math.hypot(p.north - world.listener.north, p.east - world.listener.east) / NM;
  /** Where a station transmits from, if it is anywhere in particular. */
  const place = (stationId: string) => {
    const { landing } = world.listener;
    if (stationId === TALKDOWN) return landing && { north: landing.runway.centre[1], east: landing.runway.centre[0], altitude: landing.elevation + 20 };
    const ship = world.ships?.find(s => s.id === (radioStation(stationId)?.ship ?? stationId));
    return radioStation(stationId)?.site ?? state(stationId) ?? (ship && { ...ship, altitude: ship.altitude ?? 0 });
  };
  /** Who reports this contact: the aircraft whose radar holds it, if the listener can hear it, or else the station. */
  const holder = ({ by }: RadarTrack) => by && by !== world.listener.stationId && isAi(by) && state(by) && !state(by)!.down && audible(by) ? by : options.radar;
  /** Words for a contact's position that differ between the station, which says "on the surface" last, and an aircraft, which says it first. */
  const opening = (from: string, surface: boolean | undefined, fresh: boolean) => surface && from !== options.radar ? fresh ? "surfaceContact" : "surfaceUnknownAt" : fresh ? "contact" : "unknownAt";
  /** Within radio line of sight of the speaker. */
  const audible = (stationId: string) => {
    if (stationId === world.listener.stationId) return true;
    const from = place(stationId);
    return !!from && distanceNm(from) <= horizonNm(from.altitude, world.listener.altitude);
  };
  /** The listener is close enough to a controller to be on its frequency. */
  const inService = (controller: string) => {
    const site = place(controller);
    return !!site && distanceNm(site) <= (controller === ARK && world.listener.deck ? DECK_TALKDOWN_NM : radioStation(controller)?.serviceNm ?? Infinity);
  };
  const line = (stationId: string, recipientId: string, ...clips: string[]): RadioTransmission =>
    ({ stationId, recipientId, clips, simulationTime: world.time, text: phraseText(radioStation(stationId)!.voiceId, clips) });
  function call(controller: string, topic: string, lines: RadioTransmission[], expires = 20, priority: QueuedRadio["priority"] = "routine", next = false): boolean {
    if (!inService(controller)) return false;
    // A talk-down has a frequency to itself, so only calls that matter to the listener come through.
    if (((world.listener.landing?.talkdown && !world.listener.onGround) || (inContact && world.listener.deck && !world.listener.deck.caught)) && priority === "routine") return false;
    const heard = lines.filter(l => isAi(l.stationId) && audible(l.stationId)).map(l => l.contact && settled.has(l.contact.id) ? { ...l, answered: true } : l);
    const last = heard.at(-1), reply = last && acknowledgement(last);
    if (reply && isAi(last.recipientId)) heard.push(line(last.recipientId, last.stationId, reply));
    const [first, ...replies] = heard;
    return !!first && network.submit({ ...first, replies, topic, priority, ...(next ? { next } : {}), expiresAt: world.time + expires }, world.time);
  }

  function formation(flight: RadioFlight) {
    const { leader, wingman, ground, tower, radar } = flight;
    const lead = state(leader), wing = state(wingman), was = seen.get(leader), wingWas = seen.get(wingman);
    if (lead?.sortie && was) {
      const { plan, leg, along, goArounds } = lead.sortie;
      const passed = (s: number) => leg === was.leg && was.along < s && along >= s;
      if (leg === "taxiOut" && was.leg === "parked")
        call(ground, leader + ":taxi", [line(leader, ground, "taxi"), line(ground, leader, "taxi")]);
      if (leg === "taxiOut" && passed(plan.taxiOut.runwayHold - 150)) {
        const { listener } = world;
        const other = { north: listener.north, east: listener.east, altitude: listener.altitude, speed: Math.hypot(listener.northMps, listener.eastMps) };
        const busy = runwayBusy(plan.runway, plan.elevation, other) || plan.crossingRunways.some(r => runwayBusy(r, plan.elevation, other, true));
        if (busy) held.add(leader);
        call(tower, leader + ":departure", [line(leader, tower, "ready"), line(tower, leader, busy ? "hold" : "takeoff")]);
      }
      if (held.has(leader) && (leg !== "taxiOut" || along > plan.taxiOut.runwayHold + 1)) {
        held.delete(leader);
        call(tower, leader + ":departure", [line(tower, leader, "takeoff")], 6);
      }
      if (lead.phase === "patrol" && was.phase === "climb" && goArounds === 0 && !lead.sortie.mission)
        call(radar, leader + ":patrol", [line(leader, radar, "patrol"), line(radar, leader, "patrol")], 40);
      if (leg === "air" && goArounds === 0 && passed(plan.air.breakTurn - 6000))
        call(tower, leader + ":inbound", [line(leader, tower, "inbound"), line(tower, leader, "join")]);
    }
    if (wing?.sortie && wingWas) {
      if (wing.phase === "climb" && wingWas.phase === "takeoff") call(tower, wingman + ":airborne", [line(wingman, tower, "airborne")]);
      if (wing.sortie.joined === 1 && wingWas.joined < 1) call(tower, wingman + ":joined", [line(wingman, leader, "joined")]);
      if (wing.sortie.leg === "taxiIn" && wingWas.leg === "air") call(tower, wingman + ":vacated", [line(wingman, tower, "vacated")]);
    }
    for (const [id, s, before, clearance] of [[leader, lead, was, "landOne"], [wingman, wing, wingWas, "landTwo"]] as const) {
      if (!s?.sortie || !before || s.sortie.leg !== "air") continue;
      const finals = s.sortie.plan.air.touchdown - 3500;
      if (before.leg === "air" && before.along < finals && s.sortie.along >= finals)
        call(tower, id + ":final", [line(id, tower, "final"), line(tower, id, clearance)], 14);
      if (s.sortie.goArounds > before.goArounds) call(tower, id + ":final", [line(id, tower, "around")], 8);
    }
  }

  /** The controller's directions to the fighters, from their own position. */
  function vector(target: string) {
    const { leader } = options.flights[0], own = world.tracks.find(t => t.id === leader && t.live), contact = world.tracks.find(t => t.id === target);
    if (!own || !contact || known.has(target)) return;
    const from = holder(contact);
    call(from, leader + ":mission", [line(from, leader, "sabreCall", "unknownAt", ...whereabouts(own, contact, from)), line(leader, from, "looking")], 20);
  }
  /** Bearing, range and relative height of one track from another. */
  function whereabouts(own: RadarTrack, other: RadarTrack, from = options.radar) {
    const { bearing, rangeNm, differenceFt } = airContact({ ...own, heading: 0 }, other), miles = Math.max(1, Math.round(rangeNm));
    return [...digits(Math.round(bearing) % 360, 3), "range", ...digits(miles), miles === 1 ? "mile" : "miles", ...(!other.surface ? [vertical(differenceFt)] : from === options.radar ? ["surface"] : [])];
  }

  /**
   * What the listener overhears: directions to the fighters, contacts passed between the patrols, and radar warning them of traffic.
   * They say only what their own tracks show, and never need an answer from the listener.
   */
  function others() {
    const { time, tracks, listener } = world, station = options.radar, { flights: [fighters], friends = {} } = options;
    const target = mission()?.target;
    if (fighters && target && fightersAfter(target) && state(fighters.leader)?.sortie?.leg === "away" && !mission()!.seen && network.ready(fighters.leader + ":mission", VECTOR_COOLDOWN, time)) vector(target);
    // The channel is left clear for a listener about to see what an unknown contact is.
    if (time - chatterAt < CHATTER_GAP || tracks.some(t => stranger(t.id) && t.live && distanceNm(t) < KEEP_CLEAR_NM)) return;
    const say = (topic: string, lines: RadioTransmission[]) => { if (call(lines[0].stationId, topic, lines)) chatterAt = time; };
    for (const id of departed) if (friends[id]?.call && tracks.some(t => t.id === id && t.live)) {
      departed.delete(id);
      if (call(station, id + ":airborne", [line(id, station, "airborne"), line(station, id, friends[id].call!, "identified")])) chatterAt = time;
      return;
    }
    const held = options.patrols.flatMap(({ id }) => {
      const track = tracks.find(t => t.id === id && t.live), name = friends[id]?.call;
      return track && name && id !== listener.stationId && !state(id)?.down ? [{ id, track, name }] : [];
    });
    const near = (a: RadarTrack, b: RadarTrack) => Math.hypot(a.north - b.north, a.east - b.east) / NM;
    // A contact goes to the patrol nearest to it. The one that found it knows already.
    for (const t of tracks) {
      if (!options.strangers?.[t.id] || !t.live || !reported.has(t.id) || !network.ready(t.id + ":passed", PASSED_COOLDOWN, time)) continue;
      const nearest = held.filter(({ id, track }) => near(track, t) <= PASSED_NM && id !== t.by).sort((a, b) => near(a.track, t) - near(b.track, t))[0];
      const from = holder(t);
      if (nearest) return say(t.id + ":passed", [line(from, nearest.id, nearest.name, ...(stranger(t.id) ? [opening(from, t.surface, false)] : [options.strangers[t.id].identity, "bearing"]), ...whereabouts(nearest.track, t, from)), line(nearest.id, from, "roger")]);
    }
    // Friendly traffic, the listener included.
    for (const { id, track, name } of held) for (const t of tracks) {
      if (t.id === id || !t.live || t.surface || options.strangers?.[t.id] || near(track, t) > PASSING_NM || Math.abs(t.altitude - track.altitude) > PASSING_FEET * FEET) continue;
      // Only one of a pair is told, and only as they come together.
      const pair = [id, t.id].sort().join("+") + ":passing";
      const closing = (t.north - track.north) * (t.northMps - track.northMps) + (t.east - track.east) * (t.eastMps - track.eastMps) < 0;
      if (closing && network.ready(pair, PASSING_COOLDOWN, time)) return say(pair, [line(station, id, name, "traffic", "bearing", ...whereabouts(track, t)), line(id, station, near(track, t) <= IN_SIGHT_NM ? "visual" : "roger")]);
    }
  }

  function deck() {
    if (!options.carrier) return;
    const { ship, aircraft } = options.carrier, s = state(aircraft), before = seen.get(aircraft), { time, listener } = world;
    if (world.foulDeck && !(inContact && listener.deck) && network.ready("foul", WAVE_OFF_COOLDOWN, time)) call(ship, "foul", [line(ship, listener.stationId, "waveOff")], 4, "urgent");
    if (s && before) {
      if (!airborne(s)) departed.delete(aircraft);
      else if (before.phase === "takeoff") departed.add(aircraft);
    }
    if (!s?.sortie || before?.leg !== "air" || s.sortie.leg !== "air") return;
    const finals = s.sortie.plan.air.touchdown - 2500;
    if (before.along < finals && s.sortie.along >= finals) call(ship, aircraft + ":final", [line(aircraft, ship, "final"), line(ship, aircraft, "land")], 14);
    if (s.sortie.goArounds > before.goArounds) call(ship, aircraft + ":final", [line(aircraft, ship, "around")], 8);
  }

  /** Who is being called, and that the call is real when they are on an exercise. */
  const exercising = () => world.busy === "exercise" || world.busy === "undisturbed";
  const hail = () => ["player", ...(exercising() ? ["noDuff"] : [])];

  /** The controller asks the listener to find a ship, or to stay with her. The position is the last the station holds. */
  function shipOrder(kind: OrderKind, id: string) {
    const { listener, time, tracks } = world, station = options.radar, t = tracks.find(other => other.id === id), site = radioStation(station)?.site;
    // The first report of a ship already asks the listener to find her.
    if (!t || (kind === "identify" && time - (foundAt.get(id) ?? -Infinity) < JUST_ASKED_SECONDS)) return;
    const own = tracks.find(other => other.id === listener.stationId && other.live), from = own ?? site;
    if (!from) return;
    const { bearing, rangeNm } = airContact({ ...from, heading: 0 }, t), miles = Math.max(1, Math.round(rangeNm)), degrees = Math.round(bearing) % 360;
    // A new order needs a new answer.
    settled.delete(id);
    call(station, "order", [{ ...line(station, listener.stationId, ...hail(), ...(kind === "identify" ? ["unknownAt"] : [options.strangers![id].identity, "bearing"]),
      ...digits(degrees, 3), "range", ...digits(miles), miles === 1 ? "mile" : "miles", ...(own ? [] : ["fromLossie"]), kind === "identify" ? "unknown" : "shadow"),
      contact: { id, name: contactName(id, strangerName), friendly: false, surface: true, position: { bearing: degrees, rangeNm: miles, ...(own ? {} : { from: { north: from.north, east: from.east } }) } } }], 60, "prompt");
  }

  /** Where a ship is, as the controller would say it. The listener has a new decision to make about her. */
  function shipAt(id: string): { clips: string[]; contact?: ContactCall } {
    const { listener, tracks } = world, t = tracks.find(other => other.id === id), own = tracks.find(other => other.id === listener.stationId && other.live), from = own ?? radioStation(options.radar)?.site;
    settled.delete(id);
    if (!t || !from) return { clips: [] };
    const { bearing, rangeNm } = airContact({ ...from, heading: 0 }, t), miles = Math.max(1, Math.round(rangeNm)), degrees = Math.round(bearing) % 360;
    return { clips: [options.strangers![id].identity, "bearing", ...digits(degrees, 3), "range", ...digits(miles), miles === 1 ? "mile" : "miles", ...(own ? [] : ["fromLossie"])],
      contact: { id, name: contactName(id, strangerName), friendly: false, surface: true, position: { bearing: degrees, rangeNm: miles, ...(own ? {} : { from: { north: from.north, east: from.east } }) } } };
  }
  /** The listener takes up a patrol station, and the controller keeps an eye on them there. */
  function patrolling({ say, charge }: PatrolEvent) {
    const station = options.radar, me = world.listener.stationId;
    network.withdraw("patrol");
    call(station, "patrol", say === "onStation" ? [line(me, station, "onStation"), line(station, me, "player", charge === "ark" ? "coverArk" : "coverMariner")]
      : say === "left" ? [line(me, station, "leavingStation"), line(station, me, "player", "roger")]
      : [line(station, me, "player", say === "offStation" ? "offStation" : "patrolOver")], 60, "prompt");
  }
  /** The controller sends the listener after an aircraft, and lets them go again. */
  function fighterControl({ say, target }: FighterEvent) {
    const { listener, tracks, time } = world, station = options.radar, me = listener.stationId, site = radioStation(station)!.site!;
    if (say === "call") {
      const t = tracks.find(other => other.id === target), own = listener.onGround ? undefined : tracks.find(other => other.id === me && other.live), from = own ?? site;
      if (!t) return;
      const { bearing, rangeNm, altitudeFt } = airContact({ ...from, heading: 0 }, t), miles = Math.max(1, Math.round(rangeNm)), degrees = Math.round(bearing) % 360;
      settled.delete(target);
      network.withdraw("contact");
      call(station, "order", [{ ...line(station, me, ...hail(), ...(listener.onGround ? ["scramble"] : []), ...(stranger(target) ? ["unknownAt"] : [options.strangers![target].identity, "bearing"]), ...digits(degrees, 3), "range", ...digits(miles), miles === 1 ? "mile" : "miles",
        ...(own ? [] : ["fromLossie"]), ...(altitudeFt < 1000 ? ["low"] : ["angels", ...digits(Math.round(altitudeFt / 1000))]), "intercept"),
        contact: { id: target, name: contactName(target, strangerName), friendly: false, position: { bearing: degrees, rangeNm: miles, ...(own ? {} : { from: { north: site.north, east: site.east } }) }, track: { northMps: t.northMps, eastMps: t.eastMps } } }], 60, "prompt");
      reported.set(target, time);
      called.set(target, { at: time, bearing, rangeNm, own: !!own, heading: compass(Math.atan2(t.eastMps, t.northMps)), altitudeFt });
      return;
    }
    if (say === "relief") { requested.add(target); call(station, "order", [line(station, me, "player", "reliefComing")], 60, "prompt"); return; }
    network.withdraw("order");
    looking.delete(target);
    ownHeld.delete(target);
    left.add(target);
    call(station, "handOver", [line(station, me, "player", say === "over" ? "seenOff" : say === "left" ? "leftIt" : "overdue")], 60, "prompt");
  }
  /** Once the listener's own radar has it, they need no more steers. */
  function takeOverIntercept() {
    const { fighter, listener } = world, id = fighter?.ownRadar;
    if (!id || id !== fighter.target || ownHeld.has(id) || !looking.has(id) || !stranger(id)) return;
    if (call(options.radar, "answer", [line(listener.stationId, options.radar, "ownRadar"), line(options.radar, listener.stationId, "player", "roger")], 30, "prompt")) ownHeld.add(id);
  }

  /** Warnings from the ship herself, and Command's word on who may shoot. */
  function skirmish(event: SkirmishEvent) {
    const { target } = event, station = options.radar, me = world.listener.stationId, search = options.surfaceSearch;
    if (event.type === "warned") {
      call(cruiserRadioStation.id, "guard", [line(cruiserRadioStation.id, me, event.last ? "lastWarning" : "warnOff")], 12, "urgent");
      if (event.last) call(station, "skirmish", [line(station, me, ...hail(), "openOut")], 20, "prompt");
      return;
    }
    if (event.type === "heeded") { network.withdraw("guard"); network.withdraw("skirmish"); return; }
    if (event.type === "openedFire") {
      // Everyone knows what she is now.
      known.add(target);
      reported.set(target, world.time);
      network.withdraw("guard");
      // Nothing said about her before matters now.
      for (const topic of ["order", "contact", "answer"]) network.withdraw(topic);
      // Bombs without leave have a call of their own.
      if (event.bombed) return;
      if (event.at === "player") call(station, "skirmish", [line(station, me, ...hail(), "underFire")], 20, "urgent");
      else if (search) call(station, "skirmish", [line(search, station, "firedOn")], 30, "urgent");
      return;
    }
    if (event.type === "released") {
      const { clips, contact } = event.at === "nimrod" ? shipAt(target) : (settled.delete(target), { clips: [], contact: shipAt(target).contact });
      // Nobody asks a fighter without bombs to attack a ship.
      if (!world.fighter) call(station, "released", [{ ...line(station, me, ...hail(), ...clips, event.at === "nimrod" ? "firedOnMariner" : "cleared"), ...(contact ? { contact } : {}) }], 60, "urgent");
      return;
    }
    network.withdraw("released");
    network.withdraw("skirmish");
    if (event.how === "lost") return;
    if (event.how === "nimrod") {
      call(station, "skirmish", [...(search ? [line(search, station, "ditching")] : []), line(station, me, ...hail(), "marinerDown", "ceaseFire")], 40, "urgent");
      return;
    }
    call(station, "skirmish", [line(station, me, ...hail(), ...(event.how === "ship" ? ["sheBreaks"] : event.how === "player" ? ["clearOf"] : event.how === "stopped" ? ["sheStopped"] : []), "ceaseFire")], 40, "prompt");
  }

  /** What the controller orders and what the crew sent reports back. */
  function orders(event: TheatreEvent) {
    const station = options.radar, listener = world.listener.stationId;
    if (event.type === "warned" || event.type === "heeded" || event.type === "openedFire" || event.type === "released" || event.type === "fightOver") { skirmish(event); return; }
    if (event.type === "attack") {
      // Nobody objects once weapons are released.
      if (event.cleared) return;
      if (network.ready("attack", ATTACK_COOLDOWN, world.time)) call(station, "attack", [line(station, listener, "player", "ceaseAttack")], 30, "prompt");
      return;
    }
    if (event.type === "alert") {
      call(station, "alert", [line(station, listener, event.eased ? "alertEased" : event.alert === "high" ? "alertHigh" : "alertRaised")], 60, "prompt");
      return;
    }
    if (event.type === "sunk") {
      const search = options.surfaceSearch;
      if (search) call(station, "sunk", [line(search, station, "sunk")], 60, "prompt");
      return;
    }
    if (event.type === "fighter") { fighterControl(event); return; }
    if (event.type === "patrol") { patrolling(event); return; }
    if (event.type === "order") { shipOrder(event.kind, event.target); return; }
    if (event.type === "relieved" || event.type === "unwatched") {
      looking.delete(event.target);
      call(station, "order", [line(station, listener, "player", event.type === "relieved" && options.surfaceSearch !== options.patrols[0]?.id ? "relievedByWatchman" : event.type)], 60, "prompt");
      return;
    }
    if (event.type === "reserve") {
      const { target } = event, station = options.radar;
      const name = options.strangers?.[target]?.name ?? "unidentified aircraft";
      const captions = {
        scramble: "Lancer flight, scramble from Kinloss. Unidentified aircraft.",
        vector: "Lancer flight, continue to the contact.",
        identified: `Lancer flight reports visual on ${name}. Shadowing.`,
        home: "Lancer flight, break off and return to Kinloss.",
        landed: "Lancer flight is back at Kinloss.",
      };
      if (event.call === "identified") {
        known.add(target);
        reported.set(target, world.time);
        trackedAt.set(target, world.time);
      }
      call(station, LIGHTNING_LEADER + ":" + event.call, [{
        stationId: station, recipientId: LIGHTNING_LEADER, text: captions[event.call], simulationTime: world.time,
        ...(event.call === "identified" ? { contact: { id: target, name, friendly: false } } : {}),
      }], 60, "prompt");
      return;
    }
    const { type, target } = event;
    const { leader, radar } = options.flights[0], { time } = world;
    if (type === "scramble") call(radar, leader + ":mission", [line(radar, leader, "sabreCall", "scramble")], 45, "prompt");
    if (type === "vector") vector(target);
    if (type === "identified") {
      call(radar, leader + ":mission", [{ ...line(leader, radar, options.strangers?.[target]?.report ?? "bear"), contact: { id: target, name: options.strangers?.[target]?.name ?? "Soviet Bear", friendly: false } }, line(radar, leader, "patrol")], 60);
      // The controller knows from now on, whether or not the listener was in range to hear it.
      known.add(target);
      reported.set(target, time);
      trackedAt.set(target, time);
    }
    if (type === "home") call(radar, leader + ":mission", [line(leader, radar, "home"), line(radar, leader, "patrol")], 60);
  }

  function warnings() {
    const { listener, time } = world, station = options.radar;
    if (listener.onGround) return;
    // A joined wingman is part of its leader's contact.
    const others = world.aircraft.filter(a => airborne(a.state) && !(a.state.sortie?.formation && a.state.sortie.joined > 0.5))
      .map(a => ({ ...a, ...airContact(listener, a.state) })).sort((a, b) => a.rangeNm - b.rangeNm);
    for (const t of others) {
      const topic = t.id + ":conflict";
      if (t.id === world.fighter?.target || !trafficConflict(listener, t.state) || !network.ready(topic, TRAFFIC_COOLDOWN, time)) continue;
      const clock = Math.round(((t.relative + 360) % 360) / 30) || 12, miles = Math.round(t.rangeNm);
      call(station, topic, [line(station, listener.stationId, "player", "traffic", "clock" + clock,
        ...(miles < 1 ? ["close"] : [...digits(miles), miles === 1 ? "mile" : "miles"]), vertical(t.differenceFt))], 6, "urgent");
    }
  }

  /** The listener recognises a stranger by eye and tells the controller, who can name it until the track is long gone. */
  function sightings() {
    const { listener, time, tracks } = world, station = options.radar;
    for (const [id, { report, reply, identity, name: title, sightNm = SIGHT_NM, stay: waitWith = reply, escort = reply }] of Object.entries(options.strangers ?? {})) {
      const ship = world.ships?.find(other => other.id === id), s = ship ? { ...ship, altitude: 0 } : state(id);
      if (!s) continue;
      const rangeNm = Math.hypot(distanceNm(s), (s.altitude - listener.altitude) / NM);
      fromListener.set(id, { id, name: title, friendly: false, surface: !!ship, position: { bearing: airContact(listener, s).bearing, rangeNm: distanceNm(s) } });
      if (!trackedAt.has(id) || tracks.some(t => t.id === id)) trackedAt.set(id, time);
      if (known.has(id)) {
        // Off radar and out of sight: whatever appears next is a new contact.
        if (time - trackedAt.get(id)! > FORGET_SECONDS && rangeNm > FORGET_NM) { known.delete(id); reported.delete(id); called.delete(id); }
        continue;
      }
      if (listener.onGround || rangeNm > sightNm) { sighted.delete(id); continue; }
      if (!sighted.has(id)) sighted.set(id, time);
      if (time - sighted.get(id)! < SIGHT_SECONDS) continue;
      const stay = !ship && fightersAfter(id) && mission()!.seen < TAKEN_OVER_SECONDS, mine = world.fighter?.target === id;
      // Everyone on the channel has now heard what it is, so it needs no further introduction.
      if (call(station, "contact", [{ ...line(listener.stationId, station, report),
        contact: { id, name: title, friendly: false, surface: !!ship, position: { bearing: airContact(listener, s).bearing, rangeNm: distanceNm(s) } } }, line(station, listener.stationId, "player", mine ? escort : stay ? waitWith : reply)], 60, "prompt")) {
        if (mine) looking.add(id);
        else if (stay) { looking.add(id); requested.add(id); } else looking.delete(id);
        known.add(id);
        reported.set(id, time);
        // Fighters already on their way are told what they will find.
        const [fighters] = options.flights;
        if (stay) call(station, fighters.leader + ":mission", [line(station, fighters.leader, "sabreCall", identity)], 60, "prompt");
      } else if (!inService(station)) {
        // Too far out for the radio. The crew has still seen what it is, and the controller is told in time.
        known.add(id);
        reported.set(id, time);
      }
    }
  }

  const mission = () => state(options.flights[0]?.leader)?.sortie?.mission;
  /** The fighters have been sent after this contact and have not been called back. */
  const fightersAfter = (id: string) => mission()?.target === id && !mission()!.recall;
  /** The listener can reach the contact well before the fighters. */
  function firstThere(own: Course, contact: Course) {
    const leader = state(options.flights[0].leader)!, flying = leader.sortie?.leg === "air" || leader.sortie?.leg === "away";
    const course = { north: leader.north, east: leader.east, northMps: FIGHTER_SPEED * Math.cos(leader.heading), eastMps: FIGHTER_SPEED * Math.sin(leader.heading) };
    const mine = interceptIn(own, contact)?.seconds ?? Infinity, theirs = (flying ? 0 : SCRAMBLE_SECONDS) + (interceptIn(course, contact)?.seconds ?? Infinity);
    return mine + SOONER_SECONDS < theirs;
  }

  /** The fighters have arrived, so the listener need not stay with the contact any longer. */
  function handOver() {
    const target = mission()?.target, { listener } = world;
    // It has turned for home, so the fighters were called back before they got there.
    for (const id of looking) if (options.strangers?.[id] && !world.ships?.some(s => s.id === id) && requested.has(id) && id !== world.fighter?.target && !fightersAfter(id) && !listener.onGround
      && call(options.radar, "handOver", [line(options.radar, listener.stationId, "player", "seenOff")], 40, "prompt")) looking.delete(id);
    if (!target || !looking.has(target) || !fightersAfter(target) || mission()!.seen < TAKEN_OVER_SECONDS || listener.onGround) return;
    const { leader, radar } = options.flights[0];
    if (audible(leader) ? call(radar, "handOver", [line(leader, listener.stationId, "takeOver")], 40, "prompt") : call(radar, "handOver", [line(radar, listener.stationId, "player", "sabreThere")], 40, "prompt")) looking.delete(target);
  }

  function radar() {
    const { listener, time, tracks } = world, station = options.radar, site = radioStation(station)?.site;
    const own = tracks.find(t => t.id === listener.stationId && t.live);
    if (listener.onGround || (!own && site && distanceNm(site) < TOWER_NM)) identified = false;
    else if (!!own !== identified && network.ready("service", SERVICE_COOLDOWN, time)
      && call(station, "service", [line(station, listener.stationId, "player", own ? "identified" : "lost")], 15)) identified = !!own;
    const threats = tracks.filter(t => options.strangers?.[t.id] && t.live);
    const share = Math.min(1, (time - coursesAt) / COURSE_SECONDS);
    coursesAt = time;
    for (const { id, northMps, eastMps } of threats) {
      const course = courses.get(id);
      if (course) { course.northMps += (northMps - course.northMps) * share; course.eastMps += (eastMps - course.eastMps) * share; }
      else courses.set(id, { northMps, eastMps });
      if (reported.has(id)) reported.set(id, time);
    }
    for (const [id, at] of reported) if (time - at > CONTACT_MEMORY) {
      // Hidden in the plot of whoever is alongside, it is still the contact the fighters are after.
      if (!fightersAfter(id)) for (const set of [settled, looking, requested, left]) set.delete(id);
      reported.delete(id);
      called.delete(id);
      unmentioned.delete(id);
      courses.delete(id);
    }

    // Positions are from the listener if radar can see it. Otherwise, as at low level, they are from the station.
    unseenSince = listener.onGround || own ? undefined : unseenSince ?? time;
    const origin = own ?? (unseenSince !== undefined && time - unseenSince >= FIND_SECONDS ? site : undefined);
    if (listener.onGround || !origin || (own && !identified) || !network.ready("contact", CONTACT_COOLDOWN, time)) return;
    // Unnamed first, then nearest.
    const contacts = threats.map(t => ({ ...t, ...courses.get(t.id)!, ...airContact({ ...origin, heading: 0 }, t) }))
      .sort((a, b) => Number(stranger(b.id)) - Number(stranger(a.id)) || a.rangeNm - b.rangeNm);
    // Aircraft are for the fighters. Once they are on their way the listener hears so, and is asked to look if they can be there first.
    // The one whose radar holds a contact speaks about it, so most reports come from the patrols and not from the station.
    const covered = (t: typeof contacts[number]) => !!own && !t.surface && stranger(t.id) && !requested.has(t.id) && fightersAfter(t.id);
    const report = (t: typeof contacts[number]) => {
      const from = holder(t), aloft = from !== station, news = covered(t), look = news && world.busy !== "engaged" && firstThere(own!, t);
      if (news && !look && reported.has(t.id)) {
        if (call(from, "contact", [line(from, listener.stationId, "player", "keepClear")], 30, "prompt")) { requested.add(t.id); left.add(t.id); }
        return;
      }
      const { identity } = options.strangers![t.id], fresh = !reported.has(t.id) || unmentioned.has(t.id), miles = Math.max(1, Math.round(t.rangeNm)), bearing = Math.round(t.bearing) % 360;
      const steer = own && stranger(t.id) && ((t.surface && !world.fighter) || look || looking.has(t.id)) ? interceptHeading(own, t) : undefined, ships = !!world.fighter && !!t.surface;
      const last = called.get(t.id), course = compass(Math.atan2(t.eastMps, t.northMps));
      const height = !last || Math.abs(t.altitudeFt - last.altitudeFt) >= SAME_FEET, turned = !last || turn(course, last.heading) >= SAME_HEADING;
      const accepted = call(from, "contact", [{ ...line(from, listener.stationId, ...(fresh || look ? hail() : ["player"]),
        ...((fresh && !look) || stranger(t.id) ? [opening(from, t.surface, fresh && !look)] : [identity, "bearing"]), ...digits(bearing, 3), "range", ...digits(miles), miles === 1 ? "mile" : "miles",
        ...(own ? [] : ["fromLossie"]),
        ...(t.surface ? aloft ? [] : ["surface"] : [...(!height ? [] : t.altitudeFt < 1000 ? [aloft ? "lowLevel" : "low"] : ["angels", ...digits(Math.round(t.altitudeFt / 1000))]), ...(turned ? ["heading", ...heading(course)] : [])]),
        ...(look || !fresh ? [] : [!stranger(t.id) ? identity : t.surface && !ships && world.busy !== "engaged" ? "unknown" : news ? "keepClear" : "standBy"]),
        ...(steer !== undefined && turn(compass(listener.heading), steer) > ON_COURSE_DEGREES && (world.fighter || turn(t.bearing, steer) >= SAME_STEER) ? ["steer", ...heading(steer)] : []), ...(look ? ["look"] : [])),
        contact: { id: t.id, name: contactName(t.id, strangerName), friendly: false, surface: !!t.surface, position: { bearing, rangeNm: miles, ...(own ? {} : { from: { north: origin.north, east: origin.east } }) }, ...(t.surface ? {} : { track: { northMps: t.northMps, eastMps: t.eastMps } }) } }], 30, fresh || news ? "prompt" : "routine");
      if (!accepted) return;
      if (fresh && t.surface && stranger(t.id) && world.busy !== "engaged") foundAt.set(t.id, time);
      if (news) { requested.add(t.id); if (!look) left.add(t.id); }
      unmentioned.delete(t.id);
      reported.set(t.id, time);
      called.set(t.id, { at: time, bearing: t.bearing, rangeNm: t.rangeNm, own: !!own, heading: turned ? course : last!.heading, altitudeFt: height ? t.altitudeFt : last!.altitudeFt });
    };
    const due = (t: typeof contacts[number]) => {
      const last = called.get(t.id);
      // A named ship is on the chart and hardly moves, unless the listener has been told to go back to her. Anything alongside needs no directions.
      if (!stranger(t.id) && t.surface && !looking.has(t.id)) return false;
      if (own && t.rangeNm <= UPDATE_NEAREST_NM) return false;
      if (world.fighter && ((t.surface && t.id !== world.fighter.heading) || (left.has(t.id) && !!last) || (ownHeld.has(t.id) && world.fighter.ownRadar === t.id))) return false;
      if (covered(t)) return true;
      // The fighters are told where it is now, not a listener who is not going there.
      if (!t.surface && last && fightersAfter(t.id) && !looking.has(t.id) && (!own || left.has(t.id) || settled.has(t.id) || mission()!.seen >= TAKEN_OVER_SECONDS)) return false;
      if (!last) return true;
      if (time - last.at < (stranger(t.id) && !t.surface && (looking.has(t.id) || !settled.has(t.id)) ? UPDATE_COOLDOWN : SLOW_COOLDOWN)) return false;
      if (t.surface && last.own === !!own) {
        // A ship matters while the listener is heading for it.
        last.rangeNm = Math.max(last.rangeNm, t.rangeNm);
        return last.rangeNm - t.rangeNm >= Math.max(MOVED_NM, last.rangeNm * MOVED_SHARE);
      }
      return last.own !== !!own || Math.abs(t.rangeNm - last.rangeNm) >= Math.max(MOVED_NM, last.rangeNm * MOVED_SHARE) || turn(last.bearing, t.bearing) >= MOVED_DEGREES;
    };
    /** On an exercise the listener hears only what they are being asked to do something about. */
    const wanted = (t: typeof contacts[number]) => !exercising() || (world.busy === "exercise" && stranger(t.id) && (t.surface || (covered(t) && firstThere(own!, t))));
    for (const t of contacts) if (!reported.has(t.id) && !wanted(t)) { unmentioned.add(t.id); reported.set(t.id, time); }
    const worth = contacts.filter(wanted), next = worth.find(t => !reported.has(t.id) || unmentioned.has(t.id)) ?? worth.find(due);
    if (next) report(next);
  }

  /** Someone is on the listener's runway, or moving on one that crosses it. */
  function runwayBlocked({ runway: r, crossing, elevation }: ListenerLanding) {
    return world.aircraft.some(({ state: s }) => {
      if (s.altitude > elevation + 30) return false;
      const x = s.east - r.centre[0], z = s.north - r.centre[1], sin = Math.sin(r.heading), cos = Math.cos(r.heading);
      const onRunway = Math.abs(x * cos - z * sin) < r.width / 2 + 15 && Math.abs(x * sin + z * cos) < r.length / 2;
      return onRunway || ((s.phase === "takeoff" || s.phase === "landing") && crossing.some(c => runwayBusy(c, elevation, s, true)));
    });
  }
  const runwayWanted = ({ runway, elevation }: ListenerLanding) => world.aircraft.some(({ state: s }) => runwayBusy(runway, elevation, s, true));

  /** The controller speaks for the tower too, so the listener hears one voice all the way down. True while in contact. */
  function talkdown(): boolean {
    const { listener, time } = world, { landing, deck } = listener, station = deck ? ARK : TALKDOWN;
    if (station !== controllerStation) { controller = undefined; controllerStation = station; }
    if (deck?.caught) {
      if (controller && inContact) call(ARK, "talkdown", [line(ARK, listener.stationId, "aboard")], 8, "prompt");
      controller = undefined;
      return inContact = false;
    }
    if (!deck && (!landing?.talkdown || listener.onGround)) { controller = undefined; return inContact = false; }
    inContact = inService(station) && audible(station);
    // The airfield's tower stays quiet for someone bound for either controller.
    if (!inContact) return true;
    if (!controller) {
      controller = createTalkdown();
      if (!deck || Math.hypot(deck.range, deck.right) > CALL_SHIP_METRES) call(station, "request", [line(listener.stationId, station, deck ? "inboundArk" : "talkdown")], 5, "prompt");
    }
    const own = { time, heading: listener.heading, speed: Math.hypot(listener.northMps, listener.eastMps), altitudeFt: listener.altitude / FEET };
    let next;
    if (deck) next = controller.observe({ ...own, range: deck.range, right: deck.right, error: deck.error, safeFt: deck.safeFt, blocked: deck.blocked, wait: deck.wait,
      id: ARK, number: "", runwayHeading: deck.course, deck: { bolter: deck.bolter, unready: deck.unready } });
    else {
      const blocked = runwayBlocked(landing!);
      next = controller.observe({ ...landing!.talkdown!, ...own, id: landing!.id, runwayHeading: landing!.runway.heading, blocked, wait: blocked || runwayWanted(landing!) });
    }
    // A newer call replaces one still waiting, and none waits long, so what is heard is true when it is heard.
    if (next && (!next.urgent || network.ready("goAround", GO_AROUND_COOLDOWN, time)))
      call(station, next.urgent ? "goAround" : "talkdown", [line(station, listener.stationId, ...next.keys)], 0.6, next.urgent ? "urgent" : "prompt");
    return true;
  }

  /** Calls about a runway the listener no longer wants are dropped before they go out. */
  function redirect() {
    const { listener: { landing }, time } = world, id = world.listener.deck ? ARK : landing?.requested ? landing.id : undefined;
    if (id === destination.id) return;
    // The first choice of a flight was made before it began.
    destination = { id, since: destination.since === -Infinity ? time - SETTLED_SECONDS : time };
    const unsaid = network.withdraw("circuit");
    network.withdraw("finals");
    network.withdraw("request");
    network.withdraw("talkdown");
    if (circuit) circuit = { id: "", inbound: circuit.inbound && !unsaid, finals: false, cleared: false };
  }

  /** The tower's side of the listener's arrival: join, clearance to land, and going around when the runway is not clear. */
  function landing() {
    const { listener, time } = world, { landing } = listener;
    if (landing?.requested !== true) circuit = undefined;
    else if (!circuit) circuit = { id: "", inbound: false, finals: false, cleared: false };
    // Having landed, nobody is inbound until they have been out of the tower's range.
    if (circuit && listener.onGround) circuit = { id: landing!.id, inbound: true, finals: false, cleared: false };
    if (!landing || listener.onGround) return;
    const { tower, finalRange } = landing, me = listener.stationId;
    if (circuit && finalRange === undefined) {
      circuit.finals = circuit.cleared = false;
      if (!inService(tower)) circuit = { id: "", inbound: false, finals: false, cleared: false };
      else if (circuit.id !== landing.id && time - destination.since >= SETTLED_SECONDS && call(tower, "circuit", [...(circuit.inbound ? [] : [line(me, tower, landing.inbound)]), line(tower, me, landing.join)], 20, "prompt"))
        circuit = { ...circuit, id: landing.id, inbound: true };
    }
    if (finalRange === undefined || finalRange > FINALS_METRES) return;
    const blocked = runwayBlocked(landing);
    if (circuit && !circuit.cleared && finalRange > LAST_CLEARANCE_METRES) {
      const wait = blocked || runwayWanted(landing);
      if (!circuit.finals) {
        if (call(tower, "finals", [line(me, tower, "finals"), line(tower, me, wait ? "playerContinue" : "playerLand")], 10, "prompt")) { circuit.finals = true; circuit.cleared = !wait; }
      } else if (!wait && network.ready("finals", 5, time) && call(tower, "finals", [line(tower, me, "playerLand")], 6, "prompt")) circuit.cleared = true;
    }
    if (blocked && finalRange <= GO_AROUND_METRES && network.ready("runway", GO_AROUND_COOLDOWN, time))
      call(tower, "runway", [line(tower, me, "playerAround")], 4, "urgent");
  }

  /** Threats first, then the nearest friendly aircraft, from the listener if radar can see them. */
  function picture(alert?: string) {
    const { listener, tracks } = world, station = options.radar;
    const own = listener.onGround ? undefined : tracks.find(t => t.id === listener.stationId && t.live), from = own ?? radioStation(station)?.site;
    if (!from) return;
    const contacts = tracks.filter(t => t.live && t.id !== listener.stationId && (options.strangers?.[t.id] || options.friends?.[t.id]))
      .map(t => ({ ...t, threat: !!options.strangers?.[t.id], ...airContact({ ...from, heading: 0 }, t) }))
      .sort((a, b) => Number(b.threat) - Number(a.threat) || a.rangeNm - b.rangeNm);
    const place = (t: typeof contacts[number]) => {
      const miles = Math.max(1, Math.round(t.rangeNm));
      return [...digits(Math.round(t.bearing) % 360, 3), "range", ...digits(miles), miles === 1 ? "mile" : "miles", ...(own ? [] : ["fromLossie"])];
    };
    const unknown = contacts.find(t => stranger(t.id));
    call(station, "picture", [line(listener.stationId, station, "askPicture"), { ...line(station, listener.stationId, "player",
      ...(contacts.some(t => t.threat) ? [] : ["noThreats"]),
      ...contacts.slice(0, PICTURE_CONTACTS).flatMap(t => !t.threat ? [options.friends![t.id].name, "bearing", ...place(t)]
        : [...(stranger(t.id) ? ["unknownAt"] : [options.strangers![t.id].identity, "bearing"]), ...place(t),
          ...(t.surface ? ["surface"] : t.altitudeFt < 1000 ? ["low"] : ["angels", ...digits(Math.round(t.altitudeFt / 1000))])]),
      ...(contacts.length > PICTURE_CONTACTS ? ["more"] : []),
      ...(alert === "high" ? ["stateHigh"] : alert === "raised" ? ["stateRaised"] : [])),
      ...(unknown ? { contact: { id: unknown.id, name: contactName(unknown.id, strangerName), friendly: false } } : {}) }], 20, "prompt");
  }

  /** The tower clears the listener to land once on final with the runway free. Before that it says how to join. */
  function clearance() {
    const { listener } = world, { landing } = listener;
    if (!landing || listener.onGround || landing.talkdown) return;
    const { tower, finalRange, id } = landing, me = listener.stationId, final = finalRange !== undefined && finalRange <= FINALS_METRES;
    const wait = final && (runwayBlocked(landing) || runwayWanted(landing));
    network.withdraw("circuit");
    network.withdraw("finals");
    if (call(tower, "finals", [line(me, tower, landing.ask), line(tower, me, ...(final ? [wait ? "playerContinue" : "playerLand"] : [landing.join, "callFinals"]))], 20, "prompt"))
      circuit = { id, inbound: true, finals: final, cleared: final && !wait };
  }

  /** A friendly aircraft says where it is, from the airfield everyone knows. */
  function position(id: string) {
    const { listener } = world, s = state(id), site = radioStation(options.radar)?.site, ask = options.friends?.[id]?.ask;
    if (!site || !ask) return;
    if (!s || s.down) {
      const { gone } = options.friends![id];
      if (gone) call(options.radar, id + ":position", [line(listener.stationId, id, ask), line(options.radar, listener.stationId, "player", gone)], 20, "prompt");
      return;
    }
    const { bearing, rangeNm, altitudeFt } = airContact({ ...site, heading: 0 }, s), miles = Math.max(1, Math.round(rangeNm)), degrees = Math.round(bearing) % 360;
    call(id, id + ":position", [line(listener.stationId, id, ask), { ...line(id, listener.stationId, ...(!airborne(s) ? ["onGround"]
      : ["position", ...digits(degrees, 3), "range", ...digits(miles), miles === 1 ? "mile" : "miles", ...(altitudeFt < 1000 ? ["low"] : ["angels", ...digits(Math.round(altitudeFt / 1000))])])),
      contact: { id, name: radioStation(id)!.callsign, friendly: true, position: { bearing: degrees, rangeNm: miles, from: { north: site.north, east: site.east } } } }], 20, "prompt");
  }

  /** The listener answers a call, and the caller acknowledges or says it again. */
  function answer({ clip, answer }: RadioReply, { stationId: caller, clips: said = [], contact }: RadioTransmission) {
    // The station answers for a patrol that can no longer be heard, in its own words.
    const me = world.listener.stationId, gone = caller !== options.radar && !!options.friends?.[caller] && !(state(caller) && !state(caller)!.down && audible(caller));
    const stationId = gone ? options.radar : caller, clips = gone ? ["player", "roger"] : said;
    if (contact && answer === "roger") {
      settled.add(contact.id);
      agrees(clip) ? looking.add(contact.id) : looking.delete(contact.id);
    }
    // Ships are the listener's to find. An aircraft they will not look at is left to the fighters.
    const decided = clip === "engaging" || clip === "breakingOff" ? "roger" : contact?.surface && clip !== "unable" ? "yours" : contact?.surface ? "goesUnwatched" : contact && !contact.surface && clip === "unable" ? "leaveIt" : "roger";
    const back = answer === "repeat" ? [{ ...line(stationId, me, ...clips), ...(contact ? { contact } : {}) }] : answer && stationId === options.radar ? [line(stationId, me, "player", decided)]
      : answer && contact && !contact.friendly ? [line(stationId, me, ...(decided === "roger" ? [] : ["player"]), decided)] : [];
    call(stationId, "answer", [line(me, stationId, clip), ...back], ANSWER_WAIT, "prompt", true);
  }

  function fulfil(request: RadioRequest, alert?: string) {
    if (request === "picture") picture(alert);
    else if (request === "landing") clearance();
    else if ("position" in request) position(request.position);
    else answer(request.reply, request.to);
  }

  const reaches = (station: string) => !!world && inService(station) && audible(station);
  return {
    reaches,
    /** The listener has had a report of this contact on this flight. */
    told: (id: string) => called.has(id),
    /** How near a stranger must be to be recognised, for how long, and how long it has been that near. */
    inSight(id: string): { seconds?: number; needed: number; rangeNm: number } {
      const since = sighted.get(id);
      return { needed: SIGHT_SECONDS, rangeNm: options.strangers?.[id]?.sightNm ?? SIGHT_NM, ...(since === undefined ? {} : { seconds: observedAt - since }) };
    },
    /** A call about a contact, or an order, has yet to be heard to its end. */
    closing: () => pending.length > 0 || asked.length > 0 || ["contact", "order", "handOver", "answer"].some(topic => network.pending(topic, observedAt)),
    /** Where a stranger is from the listener. Only for one the crew is staying with. */
    whereabouts: (id: string): ContactCall | undefined => fromListener.get(id),
    /** Command's leave to attack is waiting to be said. */
    unsaid: () => network.waiting("released", observedAt) || pending.some(e => e.type === "released"),
    /** The call that lets the listener leave an aircraft has yet to go out. */
    releasing: () => network.waiting("handOver", observedAt),
    /** The listener has agreed to look at this contact and has not been released. */
    looking: (id: string) => looking.has(id),
    /** The listener has shown by what they do that they will go after this contact. */
    pursue(id: string): void { looking.add(id); settled.add(id); left.delete(id); },
    /** Nothing more is to be said about this contact. */
    drop(id: string): void { for (const set of [looking, requested, ownHeld]) set.delete(id); for (const topic of ["contact", "order", "handOver"]) network.withdraw(topic); },
    /** Asks on the listener's behalf. False when the station is out of range or does not exist, so nobody will answer. */
    request(request: RadioRequest, station: string, alert?: string): boolean {
      // The radar station answers for one that is lost.
      const answers = options.friends?.[station]?.gone && (!state(station) || state(station)!.down) ? options.radar : station;
      if (!world || !reaches(answers)) return false;
      asked.push({ request, alert });
      return true;
    },
    /** Call every simulation tick. The world is only read four times a second. */
    observe(time: number, read: () => RadioWorld): void {
      if (time - observedAt < OBSERVE_SECONDS) return;
      observedAt = time;
      world = read();
      // The player speaks before anyone acts on what they said.
      redirect();
      for (const { request, alert } of asked.splice(0)) fulfil(request, alert);
      for (const flight of options.flights) formation(flight);
      for (const event of pending.splice(0)) orders(event);
      for (const { id, radar: controller } of options.patrols) {
        const s = state(id), before = seen.get(id);
        if (s && !s.down && before && s.waypoint !== before.waypoint && network.ready(id + ":normal", CHECK_IN_COOLDOWN, time))
          call(controller, id + ":normal", [line(id, controller, "normal"), ...(options.friends?.[id]?.call ? [line(controller, id, options.friends[id].call!, "roger")] : [])], 40);
      }
      deck();
      warnings();
      sightings();
      handOver();
      takeOverIntercept();
      radar();
      others();
      if (!talkdown()) landing();
      for (const { id, state: s } of world.aircraft) seen.set(id, snapshot(s));
    },
    memory: (): RadioMemory => ({ known: [...known], reported: Object.fromEntries([...reported].filter(([id]) => !unmentioned.has(id))) }),
    /** What the controller calls an aircraft nobody recognised at first. Undefined for the rest. */
    strangerName,
    report(events: readonly TheatreEvent[]): void { pending.push(...events); },
    next(now: number, channel: Channel) {
      const sent = network.next(now, channel);
      if (sent?.stationId === controllerStation && sent.recipientId === world.listener.stationId) controller?.sent(sent.clips ?? [], now, sent.seconds);
      return sent;
    },
    /** What the talk-down controller wants flown. Undefined until they have made contact. */
    get steer(): Steer | undefined { return inContact ? controller?.steer : undefined; },
  };
}
