/**
 * The people on the ground who decide what happens next. It knows only radar tracks, what crews report and the state of its
 * own aircraft, and it runs whether or not the player takes part. State is plain data, so saving can follow later.
 * Reaction times, ranges and readiness times are provisional game values.
 */
import type { AutonomousAircraft } from "./autonomousAircraft.ts";
import { HIT_TENSION, NEAR_MISS_TENSION, TENSION_HALF_LIFE } from "./measures.ts";
import { stepOrders, type OrderBook, type OrderEvent, type OrderInput } from "./orders.ts";
import type { PatrolEvent } from "./airPatrol.ts";
import type { FighterEvent } from "./playerIntercept.ts";
import type { SkirmishEvent } from "./skirmish.ts";
import type { Loss } from "./losses.ts";
import type { RadarTrack } from "./radarSensor.ts";

/** How nervous everyone is. */
export const ALERTS = ["normal", "raised", "high"] as const;
export type Alert = (typeof ALERTS)[number];
/** Attacks on the other side's ships so far. */
export interface Attacks { hits: number; nearMisses: number; sunk?: number }
export type Readiness = "ready" | "scrambling" | "out" | "turnround";
export interface TheatreContact {
  firstSeen: number; lastSeen: number;
  north: number; east: number; altitude: number; northMps: number; eastMps: number;
  /** Someone has seen it and said what it is. */
  identified: boolean;
}
export interface TheatreState extends OrderBook {
  steppedAt: number;
  readiness: Readiness;
  /** Time of the last change of readiness. */
  since: number;
  /** Contact the pair has been sent after. */
  target?: string;
  /** The pair has been given its first vector on this mission. */
  vectored: boolean;
  scrambles: number;
  contacts: Record<string, TheatreContact>;
  /** 0 to 100. Watching and shadowing leave it alone, attacks raise it, and it eases with time. */
  tension: number;
  alert: Alert;
  /** See `Heat`. */
  floor?: number; losses?: Loss[];
  /** No fight breaks out by itself before this time. */
  peaceUntil?: number;
  /** Attacks already reacted to. */
  answered: Attacks;
}
export type TheatreEvent = { type: "scramble" | "vector" | "identified" | "home"; target: string } | { type: "attack"; /** Weapons had been released. */ cleared?: boolean } | { type: "sunk" } | { type: "alert"; alert: Alert; eased: boolean } | OrderEvent | SkirmishEvent | FighterEvent | PatrolEvent;
export interface TheatreInput {
  time: number;
  /** Everything the radar station holds. */
  tracks: readonly RadarTrack[];
  aircraft: (id: string) => AutonomousAircraft | undefined;
  /** The player or another crew has already named it. */
  identified: (id: string) => boolean;
  attacks?: Attacks;
  /** Weapons are released, so an attack is not a surprise. */
  cleared?: boolean;
  /** What the player is doing, for orders. Left out when there is nobody to give them to. */
  player?: Omit<OrderInput, "time" | "seconds" | "attack">;
  /** Whether the player will deal with this contact, so that the pair need not go. */
  offer?: (id: string) => boolean;
}
export interface TheatreOptions {
  base: { north: number; east: number };
  leader: string; wingman: string;
  /** Aircraft the station can name without help. */
  friendly: (id: string) => boolean;
}

const NM = 1852, STEP_SECONDS = 1;
/** A track must last this long before anyone acts on it. */
const CONSIDER_SECONDS = 12, FORGET_SECONDS = 120, LOST_SECONDS = 90;
/** Interest: anything unidentified this close, or closing from farther out. */
const FAR_NM = 65, LEAVING_NM = 45, CLOSING = 20;
/** From the order to the crews starting to move. */
const REACTION_SECONDS = 8, COURSE_GAIN = 0.1;
/** A pair on its way home can be sent after something else for this long after it took off. Later it needs its fuel to land. */
const TURNROUND_SECONDS = 480, LONGEST_MISSION = 3000, SENT_AGAIN_SECONDS = 1800;
/** And only once it has turned well away from the first, so that it never cuts across it. */
const BROKEN_OFF_METRES = 3000;
/** Where the alert state changes. It steps down later than it steps up. What moves tension is in measures.ts. */
const ALERT_AT = { raised: 20, high: 55 }, EASED = 0.7;
/** What the alert state changes: the wait for a routine patrol, the turn-round, and how far off a contact is worth a scramble. */
const POSTURE: Record<Alert, { quiet: number; turnround: number; near: number }> = {
  normal: { quiet: 420, turnround: TURNROUND_SECONDS, near: 35 },
  raised: { quiet: 180, turnround: 300, near: 45 },
  high: { quiet: 60, turnround: 180, near: 55 },
};
/** Where a contact vanishes into another aircraft's track, that track stands in for it. */
const MERGED_METRES = 2500;

export function createTheatreState(): TheatreState {
  return { steppedAt: -Infinity, readiness: "ready", since: 0, vectored: false, scrambles: 0, contacts: {}, nextOrder: 0,
    tension: 0, alert: "normal", answered: { hits: 0, nearMisses: 0 } };
}

/** Range from base and how fast it is shrinking, both from the track. */
export function threat(contact: TheatreContact, base: { north: number; east: number }) {
  const n = contact.north - base.north, e = contact.east - base.east, range = Math.hypot(n, e);
  return { rangeNm: range / NM, closing: -(n * contact.northMps + e * contact.eastMps) / Math.max(1, range) };
}

function weigh(theatre: TheatreState, attacks: Attacks | undefined, seconds: number, cleared = false): TheatreEvent[] {
  const events: TheatreEvent[] = [], { answered } = theatre;
  theatre.tension = Math.max(theatre.floor ?? 0, theatre.tension * 0.5 ** (seconds / TENSION_HALF_LIFE));
  const hits = attacks ? attacks.hits - answered.hits : 0, nearMisses = attacks ? attacks.nearMisses - answered.nearMisses : 0;
  if (attacks?.sunk && !answered.sunk) {
    theatre.tension = 100;
    events.push({ type: "sunk" });
  }
  if (attacks) theatre.answered = { ...attacks };
  // Fewer than before means that another ship has taken her place.
  if (hits > 0 || nearMisses > 0) {
    theatre.tension = Math.min(100, theatre.tension + Math.max(0, hits) * HIT_TENSION + Math.max(0, nearMisses) * NEAR_MISS_TENSION);
    events.push({ type: "attack", ...(cleared ? { cleared } : {}) });
  }
  const { tension } = theatre, was = ALERTS.indexOf(theatre.alert);
  const up = tension >= ALERT_AT.high ? 2 : tension >= ALERT_AT.raised ? 1 : 0, down = tension >= ALERT_AT.high * EASED ? 2 : tension >= ALERT_AT.raised * EASED ? 1 : 0;
  const now = up > was ? up : Math.min(was, down);
  if (now !== was) {
    theatre.alert = ALERTS[now];
    events.push({ type: "alert", alert: theatre.alert, eased: now < was });
  }
  return events;
}

/** Call every simulation tick; it thinks once a second. Changes only its own state and the pair's orders. */
export function stepTheatre(theatre: TheatreState, options: TheatreOptions, input: TheatreInput): TheatreEvent[] {
  const { time } = input;
  if (time - theatre.steppedAt < STEP_SECONDS) return [];
  const seconds = Number.isFinite(theatre.steppedAt) ? time - theatre.steppedAt : 0;
  theatre.steppedAt = time;
  const events = weigh(theatre, input.attacks, seconds, input.cleared), posture = POSTURE[theatre.alert];
  if (input.player) events.push(...stepOrders(theatre, { ...input.player, time, seconds, attack: events.some(e => e.type === "attack") }));

  followContacts(theatre, options, input, seconds);

  const leader = input.aircraft(options.leader), wingman = input.aircraft(options.wingman), sortie = leader?.sortie;
  if (!sortie || !wingman?.sortie) return events;
  const change = (readiness: Readiness) => { theatre.readiness = readiness; theatre.since = time; };
  const home = sortie.leg === "parked" && wingman.sortie.leg === "parked";
  // From the moment it leaves the stand, the next departure needs a new order.
  if (sortie.leg !== "parked") {
    sortie.hold = true;
    if (theatre.readiness !== "out") change("out");
  } else if (theatre.readiness === "out" && home && sortie.hold) {
    theatre.target = undefined;
    sortie.mission = undefined;
    change("turnround");
  } else if (theatre.readiness === "turnround" && time - theatre.since >= posture.turnround) change("ready");
  else if (theatre.readiness === "ready") sortie.hold = true;

  if (theatre.target) direct(theatre, options, time, leader, events);
  // Send the pair if it is on the ground and ready, or already up with time to turn towards the contact.
  const available = theatre.readiness === "ready" || (theatre.readiness === "out" && !sortie.mission && sortie.goArounds === 0
    && (sortie.leg === "taxiOut" || (sortie.leg === "air" && sortie.along < sortie.plan.air.divert)));
  // Another aircraft may come while the pair is seeing off the first.
  const old = theatre.target ? input.aircraft(theatre.target) : undefined;
  const clear = !old || [leader, wingman].every(a => Math.hypot(a.north - old.north, a.east - old.east) > BROKEN_OFF_METRES);
  const diverted = clear && !!theatre.target && !!sortie.mission?.recall && !sortie.mission.inbound && sortie.leg === "away" && time - theatre.since < SENT_AGAIN_SECONDS;
  if (diverted || (!theatre.target && (available || input.offer))) {
    const chosen = Object.entries(theatre.contacts).filter(([id, c]) => {
      if (id === theatre.target) return false;
      const { rangeNm, closing } = threat(c, options.base);
      return c.lastSeen === time && time - c.firstSeen >= CONSIDER_SECONDS && (rangeNm < posture.near ? closing > -CLOSING : rangeNm < FAR_NM && closing > CLOSING);
    }).sort(([, a], [, b]) => threat(a, options.base).rangeNm - threat(b, options.base).rangeNm)[0];
    if (chosen && !input.offer?.(chosen[0]) && (available || diverted)) {
      const [id, c] = chosen;
      theatre.target = id;
      theatre.vectored = false;
      sortie.mission = { target: id, north: c.north, east: c.east, altitude: c.altitude, northMps: c.northMps, eastMps: c.eastMps, seen: 0, recall: false, inbound: false };
      if (theatre.readiness === "ready") {
        theatre.scrambles++;
        change("scrambling");
        events.push({ type: "scramble", target: id });
      }
    }
  }
  // Released by an order, or for a routine patrol after a quiet spell.
  if (theatre.readiness === "scrambling" ? time - theatre.since >= REACTION_SECONDS : theatre.readiness === "ready" && time - theatre.since >= posture.quiet) {
    sortie.hold = false;
    change("out");
  }
  return events;
}

function followContacts(theatre: TheatreState, options: TheatreOptions, input: TheatreInput, seconds: number) {
  const { time, tracks } = input;
  for (const t of tracks) {
    if (options.friendly(t.id) || !t.live) continue;
    const { north, east, altitude, northMps, eastMps } = t;
    theatre.contacts[t.id] = { firstSeen: theatre.contacts[t.id]?.firstSeen ?? time, lastSeen: time, north, east, altitude, northMps, eastMps,
      identified: theatre.contacts[t.id]?.identified ?? false };
  }
  for (const [id, c] of Object.entries(theatre.contacts)) {
    if (c.lastSeen !== time) {
      c.north += c.northMps * seconds;
      c.east += c.eastMps * seconds;
      const own = [options.leader, options.wingman];
      const over = tracks.find(t => t.live && !own.includes(t.id) && Math.hypot(t.north - c.north, t.east - c.east) < MERGED_METRES);
      if (over) Object.assign(c, { north: over.north, east: over.east, altitude: over.altitude, northMps: over.northMps, eastMps: over.eastMps, lastSeen: time });
    }
    if (input.identified(id)) c.identified = true;
    if (time - c.lastSeen > FORGET_SECONDS) delete theatre.contacts[id];
  }
}

/** Pass the pair the latest position, note what it reports, and decide when it is finished. */
function direct(theatre: TheatreState, options: TheatreOptions, time: number, leader: AutonomousAircraft, events: TheatreEvent[]) {
  const id = theatre.target!, sortie = leader.sortie!, { mission } = sortie, contact = theatre.contacts[id];
  if (!mission) { theatre.target = undefined; return; }
  if (mission.recall) return;
  const alongside = mission.seen >= 5;
  if (contact && contact.lastSeen === time) {
    const { north, east, altitude, northMps, eastMps } = contact;
    // Single plots make a distant contact appear to swing about, so its course is averaged.
    Object.assign(mission, { north, east, altitude, northMps: mission.northMps + (northMps - mission.northMps) * COURSE_GAIN,
      eastMps: mission.eastMps + (eastMps - mission.eastMps) * COURSE_GAIN });
  }
  if (sortie.leg === "away" && !theatre.vectored) { theatre.vectored = true; events.push({ type: "vector", target: id }); }
  if (alongside && contact && !contact.identified) { contact.identified = true; events.push({ type: "identified", target: id }); }
  const lost = !contact || time - contact.lastSeen > LOST_SECONDS;
  const leaving = contact && threat(contact, options.base).rangeNm > LEAVING_NM && threat(contact, options.base).closing < -CLOSING;
  if (!lost && !leaving && time - theatre.since < LONGEST_MISSION) return;
  mission.recall = true;
  if (sortie.leg === "away") events.push({ type: "home", target: id });
}
