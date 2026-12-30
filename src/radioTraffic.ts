/**
 * Turns simulation events into radio calls. Reads state only; it never changes the aircraft it describes.
 * The listener is any station, so the same traffic can serve a different player aircraft or crew position.
 * Ranges, cooldowns and wording are provisional game values. Contact reports use only the radar station's own tracks (E11.3).
 * Collision and runway warnings use true positions on purpose: a missed sweep must never silence a safety call.
 */
import { airContact } from "./airContact.ts";
import { contactName } from "./radarPicture.ts";
import { runwayBusy } from "./aiSortie.ts";
import type { Runway } from "./airfieldGeometry.ts";
import type { AutonomousAircraft } from "./autonomousAircraft.ts";
import type { RadarTrack } from "./radarSensor.ts";
import type { TheatreEvent } from "./theatre.ts";
import { createRadioNetwork, phraseText, transmissionSeconds, type Channel } from "./radioNetwork.ts";
import type { QueuedRadio } from "./radioQueue.ts";
import { createTalkdown, type Steer, type TalkdownFix } from "./talkdown.ts";
import { radioStation, type RadioTransmission } from "./radioStations.ts";

export interface RadioListener {
  stationId: string;
  north: number; east: number; altitude: number; heading: number;
  northMps: number; eastMps: number;
  onGround: boolean;
  /** The runway the listener is landing on, or happens to be lined up with. */
  landing?: ListenerLanding;
}
export interface ListenerLanding {
  /** Changes when the listener picks another runway. */
  id: string;
  /** The listener asked for this runway, so the tower talks to them about it. */
  requested: boolean;
  tower: string;
  /** Phrases for reporting inbound and for being told to join. */
  inbound: string; join: string;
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
  /** What the radar station holds, including the listener when it can see them. */
  tracks: readonly RadarTrack[];
  /** Ships the listener might recognise by eye. */
  ships?: readonly { id: string; north: number; east: number; altitude?: number }[];
  /** The listener is about to land on a deck that is in use. */
  foulDeck?: boolean;
}
const TALKDOWN = "moray-talkdown";
/** Which stations a formation talks to, and where it calls. */
export interface RadioFlight { leader: string; wingman: string; ground: string; tower: string; radar: string }
/** What the listener has already been told, so a new flight does not start the introductions again. */
export interface RadioMemory {
  /** Strangers named so far. */
  known: readonly string[];
  /** When each reported contact was last held, and how far off each stranger was when last called, in nautical miles. */
  reported: Readonly<Record<string, number>>;
  calledNm: Readonly<Record<string, number>>;
}
export interface RadioTrafficOptions {
  flights: readonly RadioFlight[];
  /** Aircraft that check in with radar as they patrol. */
  patrols: readonly { id: string; radar: string }[];
  /** A ship that controls her own deck, and the aircraft she operates. The ship is also in `ships`. */
  carrier?: { ship: string; aircraft: string };
  radar: string;
  /** Names the radar controller can speak. */
  identities: Readonly<Record<string, string>>;
  /** Patrol aircraft that finds ships and passes them to the controller. */
  surfaceSearch?: string;
  /** Contacts the controller cannot name until the listener has seen them: the listener's report, the reply, and the name from then on. */
  strangers?: Readonly<Record<string, { report: string; reply: string; identity: string; name: string; sightNm?: number }>>;
  /** What was heard on earlier flights. */
  memory?: RadioMemory;
  /** Stations worked by a player are never spoken for. */
  isAi?: (stationId: string) => boolean;
}

const OBSERVE_SECONDS = 0.25;
const CONTACT_NM = 20, CONTACT_LOST_NM = 26, CONTACT_COOLDOWN = 45, STRANGER_COOLDOWN = 12, CONTACT_MEMORY = 120, CHECK_IN_COOLDOWN = 420;
/** Close to the field the tower has the aircraft, so losing it from radar is not worth a call. */
const SERVICE_COOLDOWN = 30, TOWER_NM = 5;
/** Strangers are reported at any range. Updates come only while the listener is closing on them. */
const UPDATE_COOLDOWN = 60, UPDATE_CLOSED_NM = 3, UPDATE_NEAREST_NM = 2;
/** Close enough, for long enough, to recognise a large aircraft. Provisional; cloud and view direction are ignored. */
const SIGHT_NM = 1, SIGHT_SECONDS = 5, FORGET_SECONDS = 120, FORGET_NM = 5;
const ATTACK_COOLDOWN = 40, TRAFFIC_COOLDOWN = 60, GO_AROUND_COOLDOWN = 30, GO_AROUND_METRES = 2500, FINALS_METRES = 5000, LAST_CLEARANCE_METRES = 500, WAVE_OFF_COOLDOWN = 20;
/** The listener may be stepping through the runways, so the tower waits for them to settle on one. */
const SETTLED_SECONDS = 4;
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
const digits = (value: number, width = 1) => [...String(value).padStart(width, "0")].map(d => "digit" + d);

interface Seen { phase?: string; leg?: string; along: number; joined: number; goArounds: number; waypoint: number }
const snapshot = (s: AutonomousAircraft): Seen => ({ phase: s.phase, leg: s.sortie?.leg, along: s.sortie?.along ?? 0,
  joined: s.sortie?.joined ?? 0, goArounds: s.sortie?.goArounds ?? 0, waypoint: s.waypoint });

export function createRadioTraffic(options: RadioTrafficOptions) {
  const { isAi = () => true } = options;
  const network = createRadioNetwork(m => transmissionSeconds(m, radioStation(m.stationId)?.voiceId ?? ""));
  const seen = new Map<string, Seen>(), reported = new Map<string, number>(Object.entries(options.memory?.reported ?? {})), held = new Set<string>();
  const partner = new Map(options.flights.flatMap(f => [[f.leader, f.wingman], [f.wingman, f.leader]]));
  const sighted = new Map<string, number>(), known = new Set<string>(options.memory?.known), trackedAt = new Map<string, number>(), updatedNm = new Map<string, number>(Object.entries(options.memory?.calledNm ?? {}));
  const pending: TheatreEvent[] = [];
  let observedAt = -Infinity, identified = false;
  let world: RadioWorld;
  /** How far the listener's arrival has got with the tower. */
  let circuit: { id: string; inbound: boolean; finals: boolean; cleared: boolean } | undefined;
  /** The runway the listener last asked for, and when. */
  let destination: { id?: string; since: number } = { since: -Infinity };
  /** The radar controller, while the listener is being talked down. */
  let controller: ReturnType<typeof createTalkdown> | undefined, inContact = false;

  const stranger = (id: string) => !!options.strangers?.[id] && !known.has(id);
  const name = (id: string) => known.has(id) ? options.strangers![id].identity : options.identities[id];
  const strangerName = (id: string) => options.strangers?.[id] && (known.has(id) ? options.strangers[id].name : "Unidentified");
  const state = (id: string) => world.aircraft.find(a => a.id === id)?.state;
  const distanceNm = (p: { north: number; east: number }) => Math.hypot(p.north - world.listener.north, p.east - world.listener.east) / NM;
  /** Where a station transmits from, if it is anywhere in particular. */
  const place = (stationId: string) => {
    const ship = world.ships?.find(s => s.id === stationId);
    return radioStation(stationId)?.site ?? state(stationId) ?? (ship && { ...ship, altitude: ship.altitude ?? 0 });
  };
  /** Within radio line of sight of the speaker. */
  const audible = (stationId: string) => {
    if (stationId === world.listener.stationId) return true;
    const from = place(stationId);
    return !!from && distanceNm(from) <= horizonNm(from.altitude, world.listener.altitude);
  };
  /** The listener is close enough to a controller to be on its frequency. */
  const inService = (controller: string) => {
    const site = place(controller);
    return !!site && distanceNm(site) <= (radioStation(controller)?.serviceNm ?? Infinity);
  };
  const line = (stationId: string, recipientId: string, ...clips: string[]): RadioTransmission =>
    ({ stationId, recipientId, clips, simulationTime: world.time, text: phraseText(radioStation(stationId)!.voiceId, clips) });
  function call(controller: string, topic: string, lines: RadioTransmission[], expires = 20, priority: QueuedRadio["priority"] = "routine"): boolean {
    if (!inService(controller)) return false;
    // A talk-down has a frequency to itself, so only calls that matter to the listener come through.
    if (world.listener.landing?.talkdown && !world.listener.onGround && priority === "routine") return false;
    const [first, ...replies] = lines.filter(l => isAi(l.stationId) && audible(l.stationId));
    return !!first && network.submit({ ...first, replies, topic, priority, expiresAt: world.time + expires }, world.time);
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

  function deck() {
    if (!options.carrier) return;
    const { ship, aircraft } = options.carrier, s = state(aircraft), before = seen.get(aircraft), { time, listener } = world;
    if (world.foulDeck && network.ready("foul", WAVE_OFF_COOLDOWN, time)) call(ship, "foul", [line(ship, listener.stationId, "waveOff")], 4, "urgent");
    if (!s?.sortie || before?.leg !== "air" || s.sortie.leg !== "air") return;
    const finals = s.sortie.plan.air.touchdown - 2500;
    if (before.along < finals && s.sortie.along >= finals) call(ship, aircraft + ":final", [line(aircraft, ship, "final"), line(ship, aircraft, "land")], 14);
    if (s.sortie.goArounds > before.goArounds) call(ship, aircraft + ":final", [line(aircraft, ship, "around")], 8);
  }

  /** What the controller orders and what the crew sent reports back. */
  function orders(event: TheatreEvent) {
    const station = options.radar, listener = world.listener.stationId;
    if (event.type === "attack") {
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
    const { type, target } = event;
    const { leader, radar } = options.flights[0], { time, tracks } = world;
    if (type === "scramble") call(radar, leader + ":mission", [line(radar, leader, "sabreCall", "scramble")], 25);
    if (type === "vector") {
      const own = tracks.find(t => t.id === leader), contact = tracks.find(t => t.id === target);
      if (!own || !contact || known.has(target)) return;
      const { bearing, rangeNm, differenceFt } = airContact({ ...own, heading: 0 }, contact), miles = Math.max(1, Math.round(rangeNm));
      call(radar, leader + ":mission", [line(radar, leader, "sabreCall", "unknownAt", ...digits(Math.round(bearing) % 360, 3), "range",
        ...digits(miles), miles === 1 ? "mile" : "miles", vertical(differenceFt))], 20);
    }
    if (type === "identified") {
      call(radar, leader + ":mission", [{ ...line(leader, radar, "bear"), contact: { id: target, name: options.strangers?.[target]?.name ?? "Soviet Bear", friendly: false } }, line(radar, leader, "patrol")], 60);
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
      if (!trafficConflict(listener, t.state) || !network.ready(topic, TRAFFIC_COOLDOWN, time)) continue;
      const clock = Math.round(((t.relative + 360) % 360) / 30) || 12, miles = Math.round(t.rangeNm);
      call(station, topic, [line(station, listener.stationId, "player", "traffic", "clock" + clock,
        ...(miles < 1 ? ["close"] : [...digits(miles), miles === 1 ? "mile" : "miles"]), vertical(t.differenceFt))], 6, "urgent");
    }
  }

  /** The listener recognises a stranger by eye and tells the controller, who can name it until the track is long gone. */
  function sightings() {
    const { listener, time, tracks } = world, station = options.radar;
    for (const [id, { report, reply, name: title, sightNm = SIGHT_NM }] of Object.entries(options.strangers ?? {})) {
      const ship = world.ships?.find(other => other.id === id), s = ship ? { ...ship, altitude: 0 } : state(id);
      if (!s) continue;
      const rangeNm = Math.hypot(distanceNm(s), (s.altitude - listener.altitude) / NM);
      if (!trackedAt.has(id) || tracks.some(t => t.id === id)) trackedAt.set(id, time);
      if (known.has(id)) {
        // Off radar and out of sight: whatever appears next is a new contact.
        if (time - trackedAt.get(id)! > FORGET_SECONDS && rangeNm > FORGET_NM) { known.delete(id); reported.delete(id); updatedNm.delete(id); }
        continue;
      }
      if (listener.onGround || rangeNm > sightNm) { sighted.delete(id); continue; }
      if (!sighted.has(id)) sighted.set(id, time);
      if (time - sighted.get(id)! < SIGHT_SECONDS) continue;
      // Everyone on the channel has now heard what it is, so it needs no further introduction.
      if (call(station, "contact", [{ ...line(listener.stationId, station, report),
        contact: { id, name: title, friendly: false, surface: !!ship, position: { bearing: airContact(listener, s).bearing, rangeNm: distanceNm(s) } } }, line(station, listener.stationId, "player", reply)], 60, "prompt")) { known.add(id); reported.set(id, time); }
    }
  }

  function radar() {
    const { listener, time, tracks } = world, station = options.radar, site = radioStation(station)?.site;
    const own = tracks.find(t => t.id === listener.stationId && t.live);
    if (listener.onGround || (!own && site && distanceNm(site) < TOWER_NM)) identified = false;
    else if (!!own !== identified && network.ready("service", SERVICE_COOLDOWN, time)
      && call(station, "service", [line(station, listener.stationId, "player", own ? "identified" : "lost")], 15)) identified = !!own;
    // Positions can only be given to an aircraft the radar can see.
    const contacts = !own ? [] : tracks.filter(t => t.id !== listener.stationId).map(t => ({ ...t, ...airContact({ ...own, heading: 0 }, t) })).sort((a, b) => a.rangeNm - b.rangeNm);
    for (const t of contacts) if (reported.has(t.id) && t.live && (t.rangeNm <= CONTACT_LOST_NM || stranger(t.id))) reported.set(t.id, time);
    for (const t of contacts) if (updatedNm.has(t.id)) updatedNm.set(t.id, Math.max(updatedNm.get(t.id)!, t.rangeNm));
    // While the listener is off the radar nobody is counting ranges, but a contact still held is not a new one.
    if (!own) for (const t of tracks) if (reported.has(t.id) && t.live) reported.set(t.id, time);
    for (const [id, at] of reported) if (time - at > CONTACT_MEMORY) reported.delete(id);
    if (!identified || !network.ready("contact", STRANGER_COOLDOWN, time)) return;
    // An unknown does not wait its turn behind friendly traffic. One report covers a pair, even before it has joined up.
    const unknown = contacts.find(t => t.live && !reported.has(t.id) && stranger(t.id));
    if (!unknown && !network.ready("contact", CONTACT_COOLDOWN, time)) return;
    const fresh = unknown ?? contacts.find(t => t.live && !reported.has(t.id) && !reported.has(partner.get(t.id) ?? "") && t.rangeNm <= CONTACT_NM && name(t.id));
    const report = (t: typeof contacts[number], opening: string, ...ending: string[]) => {
      const miles = Math.max(1, Math.round(t.rangeNm));
      const search = options.surfaceSearch;
      const found = t.surface && search && opening === "contact" && stranger(t.id) ? [line(search, station, "surface")] : [];
      return call(station, "contact", [...found, { ...line(station, listener.stationId, "player", opening, ...digits(Math.round(t.bearing) % 360, 3), "range",
        ...digits(miles), miles === 1 ? "mile" : "miles", t.surface ? "surface" : vertical(t.differenceFt), ...ending),
        contact: { id: t.id, name: contactName(t.id, strangerName), friendly: !!radioStation(t.id), surface: !!t.surface, position: { bearing: Math.round(t.bearing) % 360, rangeNm: miles } } }], 15);
    };
    if (fresh) {
      if (!report(fresh, "contact", name(fresh.id) ?? "unknown")) return;
      reported.set(fresh.id, time);
      if (stranger(fresh.id)) updatedNm.set(fresh.id, fresh.rangeNm);
      return;
    }
    if (!network.ready("contact", UPDATE_COOLDOWN, time)) return;
    const chased = contacts.find(t => t.live && stranger(t.id) && t.rangeNm > UPDATE_NEAREST_NM && t.rangeNm <= (updatedNm.get(t.id) ?? 0) - UPDATE_CLOSED_NM);
    if (chased && report(chased, "unknownAt")) updatedNm.set(chased.id, chased.rangeNm);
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
    const { listener, time } = world, { landing } = listener;
    if (!landing?.talkdown || listener.onGround) { controller = undefined; return inContact = false; }
    inContact = inService(TALKDOWN) && audible(TALKDOWN);
    if (!inContact) return true;
    if (!controller) {
      controller = createTalkdown();
      call(TALKDOWN, "request", [line(listener.stationId, TALKDOWN, "talkdown")], 5, "prompt");
    }
    const blocked = runwayBlocked(landing);
    const next = controller.observe({ ...landing.talkdown, time, id: landing.id, runwayHeading: landing.runway.heading, heading: listener.heading,
      speed: Math.hypot(listener.northMps, listener.eastMps), altitudeFt: listener.altitude / FEET, blocked, wait: blocked || runwayWanted(landing) });
    // A newer call replaces one still waiting, and none waits long, so what is heard is true when it is heard.
    if (next && (!next.urgent || network.ready("goAround", GO_AROUND_COOLDOWN, time)))
      call(TALKDOWN, next.urgent ? "goAround" : "talkdown", [line(TALKDOWN, listener.stationId, ...next.keys)], 0.6, next.urgent ? "urgent" : "prompt");
    return true;
  }

  /** Calls about a runway the listener no longer wants are dropped before they go out. */
  function redirect() {
    const { listener: { landing }, time } = world, id = landing?.requested ? landing.id : undefined;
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

  return {
    /** Call every simulation tick. The world is only read four times a second. */
    observe(time: number, read: () => RadioWorld): void {
      if (time - observedAt < OBSERVE_SECONDS) return;
      observedAt = time;
      world = read();
      for (const flight of options.flights) formation(flight);
      for (const event of pending.splice(0)) orders(event);
      for (const { id, radar: controller } of options.patrols) {
        const s = state(id), before = seen.get(id);
        if (s && before && s.waypoint !== before.waypoint && network.ready(id + ":normal", CHECK_IN_COOLDOWN, time))
          call(controller, id + ":normal", [line(id, controller, "normal")], 40);
      }
      deck();
      warnings();
      sightings();
      radar();
      redirect();
      if (!talkdown()) landing();
      for (const { id, state: s } of world.aircraft) seen.set(id, snapshot(s));
    },
    memory: (): RadioMemory => ({ known: [...known], reported: Object.fromEntries(reported), calledNm: Object.fromEntries(updatedNm) }),
    /** What the controller calls an aircraft nobody recognised at first. Undefined for the rest. */
    strangerName,
    report(events: readonly TheatreEvent[]): void { pending.push(...events); },
    next(now: number, channel: Channel) {
      const sent = network.next(now, channel);
      if (sent?.stationId === TALKDOWN) controller?.sent(sent.clips ?? [], now, sent.seconds);
      return sent;
    },
    /** What the talk-down controller wants flown. Undefined until they have made contact. */
    get steer(): Steer | undefined { return inContact ? controller?.steer : undefined; },
  };
}
