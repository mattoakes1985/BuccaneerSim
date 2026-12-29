/**
 * The people on the ground who decide what happens next. It knows only radar tracks, what crews report and the state of its
 * own aircraft, and it runs whether or not the player takes part. State is plain data, so saving can follow later.
 * Reaction times, ranges and readiness times are provisional game values.
 */
import type { AutonomousAircraft } from "./autonomousAircraft.ts";
import { planBearVisits } from "./bearPatrol.ts";
import type { RadarTrack } from "./radarSensor.ts";

export type Readiness = "ready" | "scrambling" | "out" | "turnround";
export interface TheatreContact {
  firstSeen: number; lastSeen: number;
  north: number; east: number; altitude: number; northMps: number; eastMps: number;
  /** Someone has seen it and said what it is. */
  identified: boolean;
}
export interface TheatreState {
  seed: number;
  /** The intruder's visit number, and the part of its route it was last on. */
  visit: number; waypoint: number;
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
}
export interface TheatreEvent { type: "scramble" | "vector" | "identified" | "home"; target: string }
export interface TheatreInput {
  time: number;
  /** Everything the radar station holds. */
  tracks: readonly RadarTrack[];
  aircraft: (id: string) => AutonomousAircraft | undefined;
  /** The player or another crew has already named it. */
  identified: (id: string) => boolean;
}
export interface TheatreOptions {
  base: { north: number; east: number };
  leader: string; wingman: string; intruder: string;
  /** Aircraft the station can name without help. */
  friendly: (id: string) => boolean;
}

const NM = 1852, STEP_SECONDS = 1;
/** A track must last this long before anyone acts on it. */
const CONSIDER_SECONDS = 12, FORGET_SECONDS = 120, LOST_SECONDS = 90;
/** Interest: anything unidentified this close, or closing from farther out. */
const NEAR_NM = 35, FAR_NM = 65, LEAVING_NM = 45, CLOSING = 20;
/** From the order to the crews starting to move. */
const REACTION_SECONDS = 8, COURSE_GAIN = 0.1;
const TURNROUND_SECONDS = 480, LONGEST_MISSION = 3000, QUIET_SECONDS = 420;
/** Where a contact vanishes into another aircraft's track, that track stands in for it. */
const MERGED_METRES = 2500;

export function createTheatreState(seed: number): TheatreState {
  return { seed, visit: 0, waypoint: 0, steppedAt: -Infinity, readiness: "ready", since: 0, vectored: false, scrambles: 0, contacts: {} };
}

/** Range from base and how fast it is shrinking, both from the track. */
function threat(contact: TheatreContact, base: { north: number; east: number }) {
  const n = contact.north - base.north, e = contact.east - base.east, range = Math.hypot(n, e);
  return { rangeNm: range / NM, closing: -(n * contact.northMps + e * contact.eastMps) / Math.max(1, range) };
}

/** Call every simulation tick; it thinks once a second. Changes only its own state, the pair's orders and the intruder's route. */
export function stepTheatre(theatre: TheatreState, options: TheatreOptions, input: TheatreInput): TheatreEvent[] {
  const { time } = input;
  if (time - theatre.steppedAt < STEP_SECONDS) return [];
  const seconds = Number.isFinite(theatre.steppedAt) ? time - theatre.steppedAt : 0;
  theatre.steppedAt = time;
  const events: TheatreEvent[] = [];

  const intruder = input.aircraft(options.intruder);
  if (intruder) {
    theatre.visit = planBearVisits(intruder, theatre.seed, theatre.visit, theatre.waypoint);
    theatre.waypoint = intruder.waypoint;
  }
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
  } else if (theatre.readiness === "turnround" && time - theatre.since >= TURNROUND_SECONDS) change("ready");
  else if (theatre.readiness === "ready") sortie.hold = true;

  if (theatre.target) direct(theatre, options, time, leader, events);
  // Send the pair if it is on the ground and ready, or already up with time to turn towards the contact.
  const available = theatre.readiness === "ready" || (theatre.readiness === "out" && !sortie.mission && sortie.goArounds === 0
    && (sortie.leg === "taxiOut" || (sortie.leg === "air" && sortie.along < sortie.plan.air.divert)));
  if (!theatre.target && available) {
    const chosen = Object.entries(theatre.contacts).filter(([, c]) => {
      const { rangeNm, closing } = threat(c, options.base);
      return c.lastSeen === time && time - c.firstSeen >= CONSIDER_SECONDS && (rangeNm < NEAR_NM ? closing > -CLOSING : rangeNm < FAR_NM && closing > CLOSING);
    }).sort(([, a], [, b]) => threat(a, options.base).rangeNm - threat(b, options.base).rangeNm)[0];
    if (chosen) {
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
  if (theatre.readiness === "scrambling" ? time - theatre.since >= REACTION_SECONDS : theatre.readiness === "ready" && time - theatre.since >= QUIET_SECONDS) {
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
