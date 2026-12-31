/**
 * What the Soviets are up to, for reasons of their own. The Bear, the Badger and the cruiser each choose something to do, get on with it whether
 * or not anyone is watching, and may change their minds because of what they meet. Nobody in Britain can see this state: the radar
 * station still knows only its tracks.
 * They see true positions, which stands in for their own radar and lookouts. State is plain data and is saved with the world.
 * The same state always plays out the same way; `passTime` stirs in something new between flights.
 * How each encounter counts is in measures.ts. They shift the odds by their confidence and by tension, and nothing is ever certain.
 * Aims, chances, times and distances are provisional game values.
 */
import { stepAutonomousAircraft, type AirWaypoint, type AutonomousAircraft } from "./autonomousAircraft.ts";
import { BADGER_ID, BADGER_STYLE, restingTrack } from "./badgerPatrol.ts";
import { BEAR_ID, BEAR_STYLE, bearVisit, chance, ENTRY, FEET, meetShip, SHIP, type FlyingStyle, type Spot } from "./bearPatrol.ts";
import { carrierPose } from "./carrier.ts";
import { contacts, shipMotion } from "./fleet.ts";
import { judge, nervousness, settle, type Heat, type Measures, type Verdict } from "./measures.ts";
import type { SkirmishEvent } from "./skirmish.ts";
import { CRUISER_ID, CRUISER_CRUISE, sail, type SurfaceShip } from "./sovietCruiser.ts";

/** `ark`: look for Ark Royal. `probe`: fly at the coast to see who comes. `pass`: on the way somewhere else. `cruiser`: work with their own ship. */
export const BEAR_AIMS = ["rest", "ark", "probe", "pass", "cruiser"] as const;
export type BearAim = (typeof BEAR_AIMS)[number];
/** `watch`: patrol the approaches. `trail`: follow Ark Royal. `coast`: come in and listen. `away`: out of the area. */
export const SHIP_AIMS = ["watch", "trail", "coast", "away"] as const;
export type ShipAim = (typeof SHIP_AIMS)[number];

interface Venture {
  /** The crew's own nerve, from 0 to 1. */
  nerve: number;
  /** Seconds that someone has been with them. */
  met: number;
  /** They have made up their minds about the company. */
  decided: boolean;
  /** The player was part of that company. */
  player: boolean;
  /** Times they have been crowded. */
  crowded: number;
  /** Seconds they have been within reach, and how long that had been when somebody first came. */
  here: number; waited?: number;
  /** How long Britain would take to answer this one while the player is away. */
  reply: number;
}
/** What the crew of a Soviet aircraft is doing. */
export interface BearVenture extends Venture {
  aim: BearAim;
  route: AirWaypoint[];
  /** The part of the route it was last on, and the part that is what it came for. */
  waypoint: number; goal: number;
  reached: boolean;
  /** Seconds the player has been too close. */
  close: number;
  /** Seconds since anyone was with it, and whether this venture has had its verdict. */
  alone: number; judged: boolean;
  /** When a rest ends. */
  until: number;
}
export interface ShipVenture extends Venture {
  aim: ShipAim;
  /** Where she is making for. Without one she keeps to the circle she started on. */
  station?: Spot;
  /** When she next thinks about doing something else. */
  until: number;
  arrived: boolean;
  /** The player has flown clear since the last low pass. */
  clear: boolean;
  /** Bombs already reacted to. */
  bombs: number;
  /** The player's present visit, judged as a whole once it is over. */
  visit?: { /** How long she had been there when the player came. */ waited: number; met: number; passes: number; bombed: boolean; /** Seconds since the player was near. */ gone: number;
    /** Turned away when warned; was fired at after pressing on; bombed her without leave. */ heeded?: boolean; provoked?: boolean; uncleared?: boolean };
  /** She was stopped or sunk, so the next to come is another ship. */
  lost: boolean;
}
export const NOTES = ["arkSeen", "arkStayed", "arkTurned", "probeUnmet", "probeDeeper", "probeMet", "probeTurned", "deeperMet", "deeperTurned", "passed", "cruiserVisit", "bearCrowded", "bearDowned",
  "shipWatch", "shipTrail", "shipCoast", "shipLeft", "shipShadowed", "shipStubborn", "shipBombed", "shipFired", "shipFiredNimrod", "shipBrokeOff", "shipStopped", "shipDowned", "nimrodDowned"] as const;
export type Note = (typeof NOTES)[number];
export interface SovietState {
  seed: number;
  /** Choices made so far, so that each draws a fresh number. */
  choices: number;
  /** World time they last thought. */
  at: number;
  /** Seconds they have been busy, counting the time between flights. */
  age: number;
  bear: BearVenture;
  badger: BearVenture;
  ship: ShipVenture;
  /** What happened, newest last. */
  notes: { at: number; note: Note; /** How the last aircraft of its type had fared, where that made this likelier. */ after?: Verdict; /** Left out for the Bear. */ by?: "badger" }[];
  /** World time up to which the time between flights has been lived. */
  caughtUp?: number;
  /** Their clock when the last flight ended. */
  leftAt?: number;
}
/** `player` on `left`: the player's shadowing is why she went. */
export type SovietEvent = { type: "met" | "turnedBack" | "unanswered" | "pressed"; who: string } | { type: "left"; who: string; player: boolean };

export interface Watcher { north: number; east: number; altitude: number }
export interface SovietInput {
  /** World time, for where Ark Royal is. */
  time: number;
  seconds: number;
  bear?: AutonomousAircraft;
  badger?: AutonomousAircraft;
  ship?: SurfaceShip;
  measures: Measures;
  /** Where tension is kept. */
  heat: Heat;
  /** Fighters in the air. */
  fighters: readonly Watcher[];
  /** The player, when flying. */
  player?: Watcher;
  /** Command has released weapons, so bombs on the cruiser are no fault of the player's. */
  cleared?: boolean;
  /** Nobody is flying, so whether they are met is a matter of chance. */
  unattended?: boolean;
}

const NM = 1852, MINUTE = 60, NEVER = 1e9;
/** Lossiemouth, where the fighters and the radar are. */
const BASE: Spot = { north: 0, east: 0 };
const KEPT_NOTES = 12;
const apart = (a: Spot, b: Spot) => Math.hypot(a.north - b.north, a.east - b.east);
const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));

const venture = (soviet: { seed: number; choices: number }): Venture => ({ nerve: chance(soviet.seed, soviet.choices++, 20), met: 0, decided: false, player: false, crowded: 0, here: 0, waited: undefined, reply: chance(soviet.seed, soviet.choices++, 20) < 0.2 ? NEVER : (2 + 14 * chance(soviet.seed, soviet.choices++, 20)) * MINUTE });

/** They begin as they always have: the Bear on its way to look at Ark Royal and the cruiser watching the approaches. */
export function createSovietState(seed: number, route = bearVisit(seed, 0), waypoint = ENTRY, bombs = 0, at = 0, badger?: AutonomousAircraft): SovietState {
  const dice = { seed, choices: 0 };
  const bear = venture(dice), ship = venture(dice);
  return { ...dice, at, age: 0, notes: [],
    bear: { ...bear, aim: "ark", route, waypoint, goal: SHIP, reached: waypoint > SHIP, close: 0, alone: 0, judged: false, until: 0 },
    badger: firstBadger(seed, badger),
    ship: { ...ship, aim: "watch", until: 25 * MINUTE + 35 * MINUTE * chance(seed, 0, 21), arrived: true, clear: true, bombs, lost: false } };
}

/** The Badger waits its turn far out, unless a link has started it on a visit. It draws its own numbers, so that nothing else changes. */
function firstBadger(seed: number, badger?: AutonomousAircraft): BearVenture {
  const crew = venture({ seed: seed ^ 0x2f6e2b1, choices: 0 }), rest = restingTrack(BADGER_STYLE);
  const visiting = badger && badger.route.length > rest.length, route = visiting ? badger.route.map(w => ({ ...w })) : rest, waypoint = badger?.waypoint ?? 1;
  return { ...crew, aim: visiting ? "ark" : "rest", route, waypoint, goal: visiting ? SHIP : 0, reached: visiting ? waypoint > SHIP : false, close: 0, alone: 0, judged: !visiting,
    until: visiting ? 0 : (6 + 14 * chance(seed, 0, 26)) * MINUTE };
}

export function stepSoviets(soviet: SovietState, input: SovietInput): SovietEvent[] {
  const events: SovietEvent[] = [];
  soviet.at = input.time;
  soviet.age += input.seconds;
  settle(input.measures, input.seconds, input.heat);
  for (const type of TYPES) { const aircraft = input[type.key]; if (aircraft) stepBear(soviet, input, type, aircraft, events); }
  if (input.ship) stepShip(soviet, input, input.ship, events);
  return events;
}

const roll = (soviet: SovietState, low = 0, high = 1) => low + (high - low) * chance(soviet.seed, soviet.choices++, 22);
/** One of several, each as likely as its weight. */
function pick<T extends string>(soviet: SovietState, weights: Partial<Record<T, number>>): T {
  const entries = Object.entries(weights) as [T, number][];
  let left = roll(soviet) * entries.reduce((sum, [, w]) => sum + w, 0);
  for (const [name, weight] of entries) if ((left -= weight) < 0) return name;
  return entries.at(-1)![0];
}
/** How the last Bear fared goes with what it helps to explain. */
const EXPLAINED: Partial<Record<Note, readonly Verdict[]>> = { arkTurned: ["calm"], probeTurned: ["calm"], arkStayed: ["unanswered"], probeDeeper: ["unanswered"] };
function note(soviet: SovietState, what: Note, measures?: Measures, type = BEAR) {
  const after = measures?.encounters.filter(e => e.who === type.id).at(-1)?.verdict;
  soviet.notes.push({ at: soviet.age, note: what, ...(after && EXPLAINED[what]?.includes(after) ? { after } : {}), ...(type === BADGER ? { by: "badger" as const } : {}) });
  if (soviet.notes.length > KEPT_NOTES) soviet.notes.shift();
}
const conclude = (soviet: SovietState, { measures, heat, unattended }: SovietInput, who: string, verdict: Verdict, player: boolean, waited?: number) =>
  judge(measures, heat, { who, verdict, player, ...(waited === undefined ? {} : { waited }), at: soviet.age }, chance(soviet.seed, soviet.choices++, 23), unattended);
/** From 0 to 1: how far one crew will push it, from the mood at home, their own nerve, and how much they fear a fight. */
const boldness = ({ measures: { confidence }, heat }: SovietInput, nerve: number) =>
  Math.max(0, 0.7 * confidence + 0.3 * nerve - 0.3 * nervousness(confidence, heat.tension / 100));

// ---- The Bear and the Badger ----

interface AircraftType {
  id: string; key: "bear" | "badger"; style: FlyingStyle;
  /** How likely it is to do each thing. A type does only what is listed. */
  aims: Partial<Record<BearAim, number>>;
  /** Metres per second on a run at the coast, and minutes between ventures, each from least to most. */
  probeSpeed: readonly [number, number]; rest: readonly [number, number];
}
const BEAR: AircraftType = { id: BEAR_ID, key: "bear", style: BEAR_STYLE, aims: { ark: 3, probe: 1, pass: 1.5, cruiser: 1 }, probeSpeed: [170, 215], rest: [5, 25] };
/** It goes for ships and the coast. The long patrols, and working with their own cruiser, are the Bear's. */
const BADGER: AircraftType = { id: BADGER_ID, key: "badger", style: BADGER_STYLE, aims: { ark: 3, probe: 1.3, pass: 0.7 }, probeSpeed: [200, 235], rest: [12, 35] };
const TYPES = [BEAR, BADGER];

/** Fighters or the player this close, for this long, count as being met. The crew then takes a while to decide what to do about it. */
const MET_METRES = 3000, MET_SECONDS = 20, DECIDE_SECONDS = 60;
/** The verdict waits until they have been alone this long, and an aircraft is this far off on its way out. */
const GONE_SECONDS = 90, GOING_METRES = 80_000;
const CROWDED_METRES = 110, CROWDED_SECONDS = 4;
/** From here on Moray Radar could see it, so the wait for an answer begins. */
const REACH_METRES = 125_000;
/** Beyond Moray Radar's 70 NM. */
const out = ({ cruise: altitude, cruiseSpeed: speed }: FlyingStyle): AirWaypoint => ({ north: 125_000, east: 85_000, altitude, speed });

function fly(soviet: SovietState, { key }: AircraftType, bear: AutonomousAircraft, route: AirWaypoint[], goal: number) {
  bear.route = route.map(w => ({ ...w }));
  bear.waypoint = 0;
  Object.assign(soviet[key], { route, waypoint: 0, goal });
}
/** Out to sea first, clear of Caithness, then away north-east. */
const homeFrom = (at: Spot, style: FlyingStyle): AirWaypoint[] =>
  [{ north: Math.max(80_000, at.north + 25_000), east: Math.max(52_000, at.east + 12_000), altitude: style.cruise, speed: style.cruiseSpeed }, out(style)];
const COAST_CLEAR = 14_000;
/** Once round a place, starting from the side it is on. A moving place is met where it will be. */
function orbit(from: AutonomousAircraft, radius: number, altitude: number, speed: number, centre: (seconds: number) => Spot): AirWaypoint[] {
  const start = centre(0), bearing = Math.atan2(from.east - start.east, from.north - start.north);
  const side = Math.sin(wrap(from.heading - bearing)) < 0 ? -1 : 1, quarter = radius * Math.SQRT2 / speed;
  return [1, 2, 3, 4].map(i => {
    const { north, east } = centre(quarter * i), angle = bearing + side * i * Math.PI / 2;
    // Never over the coast.
    return { north: Math.max(COAST_CLEAR, north + radius * Math.cos(angle)), east: east + radius * Math.sin(angle), altitude, speed };
  });
}
/** A run at the coast that turns away `reach` metres from Lossiemouth. */
function probe(soviet: SovietState, { style, probeSpeed }: AircraftType, reach: number): AirWaypoint[] {
  const bearing = roll(soviet, 28, 52) * Math.PI / 180, altitude = roll(soviet, 9_000, 30_000) * FEET, speed = roll(soviet, ...probeSpeed);
  const north = BASE.north + reach * Math.cos(bearing), east = BASE.east + reach * Math.sin(bearing);
  return [{ north, east, altitude, speed }, { north: north + 6_000, east: east + 28_000, altitude, speed }, { north: 115_000, east: 110_000, altitude: style.cruise, speed: style.cruiseSpeed }];
}

function chooseAim(soviet: SovietState, input: SovietInput, type: AircraftType, bear: AutonomousAircraft) {
  const { aims, style } = type, { cruise: CRUISE, cruiseSpeed: CRUISE_SPEED, lowSpeed: LOW_SPEED } = style;
  const last = soviet.notes.at(-1)?.note, mood = input.measures.confidence, tension = input.heat.tension / 100;
  const shipHere = input.ship && soviet.ship.aim !== "away" && !soviet.ship.lost;
  // A coast that nobody guarded is worth another look, and a cruiser in trouble needs one.
  const aim = pick<BearAim>(soviet, { ark: aims.ark, probe: aims.probe! * (1 + 2 * mood) * (last === "probeUnmet" || last === "probeDeeper" ? 1.6 : last === "probeTurned" || last === "deeperTurned" ? 0.4 : 1),
    // When things are tense they keep an eye on the ships that matter.
    pass: aims.pass! * (1 - 0.6 * tension), ...(shipHere && aims.cruiser ? { cruiser: last === "shipBombed" ? 6 : 1 + tension } : {}) });
  const crew = venture(soviet), bold = boldness(input, crew.nerve);
  Object.assign(soviet[type.key], crew, { aim, reached: false, close: 0, alone: 0, judged: false });
  if (aim === "ark") fly(soviet, type, bear, meetShip(bear, soviet.seed, soviet.choices++, input.time, style), SHIP);
  else if (aim === "probe") fly(soviet, type, bear, [{ north: 108_000 + roll(soviet, 0, 15_000), east: 70_000 + roll(soviet, 0, 25_000), altitude: CRUISE, speed: CRUISE_SPEED }, ...probe(soviet, type, 85_000 - 50_000 * bold)], 1);
  else if (aim === "cruiser") {
    const at = input.ship!.motion, spot = { north: at.north, east: at.east };
    fly(soviet, type, bear, [{ north: 105_000, east: 80_000 + roll(soviet, -8_000, 8_000), altitude: 18_000 * FEET, speed: CRUISE_SPEED }, { ...spot, altitude: 3_000 * FEET, speed: LOW_SPEED },
      ...orbit({ ...bear, north: spot.north + 1000, east: spot.east + 1000, heading: -2.4 }, 11_000, 3_000 * FEET, LOW_SPEED, () => spot), ...homeFrom(spot, style)], 1);
  } else {
    const track: AirWaypoint[] = [{ north: 122_000, east: 40_000 + roll(soviet, 0, 25_000) }, { north: 75_000, east: 82_000 + roll(soviet, 0, 25_000) }, { north: 10_000, east: 122_000 + roll(soviet, 0, 10_000) }]
      .map(p => ({ ...p, altitude: CRUISE, speed: CRUISE_SPEED }));
    fly(soviet, type, bear, roll(soviet) < 0.5 ? [...track, { ...track[2], north: -20_000, east: 185_000 }, { ...track[2], north: 90_000, east: 170_000 }] : [{ ...track[2], north: 60_000, east: 185_000 }, ...track.reverse(), out(style)], 1);
  }
}

function stepBear(soviet: SovietState, input: SovietInput, type: AircraftType, bear: AutonomousAircraft, events: SovietEvent[]) {
  const plan = soviet[type.key], { seconds } = input, was = plan.waypoint, finished = bear.waypoint === 0 && was === plan.route.length - 1;
  plan.waypoint = bear.waypoint;
  if (plan.aim === "rest") {
    if (soviet.age >= plan.until) chooseAim(soviet, input, type, bear);
    return;
  }
  if (finished) { finishBear(soviet, input, type, bear, events); return; }

  if (apart(bear, BASE) < REACH_METRES) plan.here += seconds;
  // Who is with it?
  const near = (w: Watcher) => Math.hypot(w.north - bear.north, w.east - bear.east, w.altitude - bear.altitude);
  const closest = Math.min(...[...input.fighters, ...(input.player ? [input.player] : [])].map(near), Infinity);
  const company = input.unattended ? plan.here > plan.reply && plan.aim !== "pass" && apart(bear, BASE) < REACH_METRES : closest < MET_METRES;
  plan.alone = company ? 0 : plan.alone + seconds;
  if (company) {
    if (plan.met < MET_SECONDS && plan.met + seconds >= MET_SECONDS) {
      plan.waited = plan.here;
      events.push({ type: "met", who: type.id });
    }
    plan.met += seconds;
    if (input.player && near(input.player) < MET_METRES) plan.player = true;
  }
  plan.close = input.player && near(input.player) < CROWDED_METRES ? plan.close + seconds : 0;
  if (plan.close >= CROWDED_SECONDS && !plan.crowded) {
    plan.crowded++;
    note(soviet, "bearCrowded", undefined, type);
    events.push({ type: "pressed", who: type.id });
  }

  const home = plan.waypoint >= plan.route.length - 2 && plan.reached;
  if (home && plan.alone > GONE_SECONDS && apart(bear, BASE) > GOING_METRES) judgeBear(soviet, input, type, events);
  if (!plan.reached && plan.waypoint > plan.goal) {
    plan.reached = true;
    if (plan.aim === "ark") note(soviet, "arkSeen", undefined, type);
    if (plan.aim === "cruiser") note(soviet, "cruiserVisit");
    if (!plan.met && !home) pushOn(soviet, input, type, bear);
  }
  if (plan.decided || plan.met < DECIDE_SECONDS || plan.aim === "pass" || home) return;
  plan.decided = true;
  const bold = boldness(input, plan.nerve);
  if (roll(soviet) < 0.75 - 0.7 * bold + (plan.crowded ? 0.15 : 0)) {
    note(soviet, plan.aim !== "probe" ? "arkTurned" : cameCloser(soviet, type) ? "deeperTurned" : "probeTurned", input.measures, type);
    events.push({ type: "turnedBack", who: type.id });
    plan.reached = true;
    fly(soviet, type, bear, homeFrom(bear, type.style), 0);
  } else if (plan.aim === "probe") note(soviet, cameCloser(soviet, type) ? "deeperMet" : "probeMet", undefined, type);
}
/** This aircraft had met nobody and come in closer. That is then part of the story of how it was met, not a story of its own. */
function cameCloser(soviet: SovietState, { key }: AircraftType): boolean {
  const { notes } = soviet;
  if (soviet[key].goal !== 0) return false;
  const at = notes.map(n => (n.by ?? "bear") === key && n.note).lastIndexOf("probeDeeper");
  if (at >= 0) notes.splice(at, 1);
  return true;
}

/** It has what it came for and nobody has come. */
function pushOn(soviet: SovietState, input: SovietInput, type: AircraftType, bear: AutonomousAircraft) {
  const { style } = type, { aim, nerve } = soviet[type.key], bold = boldness(input, nerve);
  if (roll(soviet) > 0.25 + 0.6 * bold) return;
  if (aim === "ark") {
    note(soviet, "arkStayed", input.measures, type);
    fly(soviet, type, bear, [...orbit(bear, 13_000, 3_000 * FEET, style.lowSpeed, after => carrierPose(input.time + after)), ...homeFrom(carrierPose(input.time), style)], 0);
  } else if (aim === "probe" && apart(bear, BASE) > 34_000) {
    note(soviet, "probeDeeper", input.measures, type);
    fly(soviet, type, bear, probe(soviet, type, Math.max(28_000, apart(bear, BASE) * roll(soviet, 0.5, 0.7))), 0);
  }
}

/** One verdict for the whole venture, once it is on its way out and nobody is with it. */
function judgeBear(soviet: SovietState, input: SovietInput, type: AircraftType, events: SovietEvent[]) {
  const plan = soviet[type.key];
  if (plan.judged || plan.aim === "rest" || (plan.aim === "pass" && !plan.crowded)) return;
  plan.judged = true;
  const unmet = plan.met < MET_SECONDS && !plan.crowded;
  if (unmet) {
    events.push({ type: "unanswered", who: type.id });
    if (plan.aim === "probe" && plan.goal !== 0) note(soviet, "probeUnmet", undefined, type);
  }
  conclude(soviet, input, type.id, unmet ? "unanswered" : plan.crowded ? "aggressive" : "calm", plan.player || plan.crowded > 0, plan.waited);
}
function finishBear(soviet: SovietState, input: SovietInput, type: AircraftType, bear: AutonomousAircraft, events: SovietEvent[]) {
  const plan = soviet[type.key];
  judgeBear(soviet, input, type, events);
  if (plan.aim === "pass") note(soviet, "passed", undefined, type);
  plan.aim = "rest";
  // The surer they are, and the tenser things are, the sooner they are back.
  plan.until = soviet.age + roll(soviet, ...type.rest) * MINUTE * (1 - 0.6 * Math.max(input.measures.confidence, input.heat.tension / 100));
  fly(soviet, type, bear, restingTrack(type.style), 0);
}

/** The time before another crew comes after one has been shot down. */
const SHOT_DOWN_HOURS = 3;
/** Someone British has shot it down without leave. The next to come is another aircraft, much later. */
export function loseAircraft(soviet: SovietState, minds: { measures: Measures; heat: Heat }, id: string, bear: AutonomousAircraft): void {
  const type = TYPES.find(t => t.id === id);
  if (!type) return;
  note(soviet, "bearDowned", undefined, type);
  conclude(soviet, { ...minds, time: soviet.at, seconds: 0, fighters: [] }, id, "attacked", true);
  Object.assign(soviet[type.key], { aim: "rest", judged: true, until: soviet.age + SHOT_DOWN_HOURS * 60 * MINUTE });
  fly(soviet, type, bear, restingTrack(type.style), 0);
}
/** Another of the same type, far out of everyone's sight, takes the place of the one that was lost. */
export function replaceAircraft(lost: AutonomousAircraft): AutonomousAircraft {
  const { down: _, ...bear } = lost, [from, to] = restingTrack(TYPES.find(t => t.style.aircraftId === lost.aircraftId)?.style ?? BEAR_STYLE);
  return { ...bear, ...from, heading: Math.atan2(to.east - from.east, to.north - from.north), bank: 0, pitch: 0, waypoint: 0, route: lost.route };
}

// ---- The cruiser ----

const LOOK_AHEAD = 12_000, TRAIL_SPEED = 13, LEAVE_SPEED = 15.5, TRAIL_METRES = 11_000;
const ARRIVED_METRES = 2500, WATCHED_NM = 5;
/** Being shadowed this long gives her something to think about. She does so once left alone, or when it goes on and on. */
const WATCHED_SECONDS = 200, WEARY_SECONDS = 420;
/** A pass this close and low is pressing. She minds the second one. */
const PASS_METRES = 700, PASS_HEIGHT = 250, PASS_CLEAR = 3000, PASSES = 2;
/** Lower than this, and not close, she does not see an aircraft. */
const UNSEEN_HEIGHT = 40;
/** Beyond the Nimrod's reach. */
const FAR_OUT = { north: 122_000, east: 95_000 };
/** Open water she keeps to, east of where Ark Royal works. Its edges bow outwards, so a straight course between two places inside it stays inside. */
export const SEA_ROOM: readonly Spot[] = [{ north: 16_000, east: 32_000 }, { north: 40_000, east: 30_000 }, { north: 130_000, east: 60_000 }, { north: 130_000, east: 130_000 }, { north: 40_000, east: 120_000 }, { north: 16_000, east: 70_000 }];
/** The nearest place inside it. */
export function seaRoom(spot: Spot): Spot {
  let { north, east } = spot;
  for (let pass = 0; pass < 3; pass++) SEA_ROOM.forEach((a, i) => {
    const b = SEA_ROOM[(i + 1) % SEA_ROOM.length], n = b.north - a.north, e = b.east - a.east, length = Math.hypot(n, e);
    const outside = ((east - a.east) * n - (north - a.north) * e) / length;
    if (outside < 0) { north += outside * e / length; east -= outside * n / length; }
  });
  return { north, east };
}

function setAim(soviet: SovietState, aim: ShipAim) {
  const minutes = { watch: [30, 90], trail: [25, 75], coast: [20, 50], away: [70, 150] }[aim];
  Object.assign(soviet.ship, venture(soviet), { aim, arrived: false, until: soviet.age + roll(soviet, minutes[0], minutes[1]) * MINUTE, station: newStation(soviet, aim) });
}
function newStation(soviet: SovietState, aim: ShipAim): Spot {
  if (aim === "away") return { north: FAR_OUT.north, east: FAR_OUT.east + roll(soviet, -20_000, 20_000) };
  if (aim === "coast") return { north: roll(soviet, 18_000, 24_000), east: roll(soviet, 42_000, 58_000) };
  return { north: roll(soviet, 38_000, 62_000), east: roll(soviet, 34_000, 62_000) };
}
const lastShipNote = (soviet: SovietState) => soviet.notes.filter(n => n.note.startsWith("ship")).at(-1)?.note;
const shipNotes: Record<ShipAim, Note> = { watch: "shipWatch", trail: "shipTrail", coast: "shipCoast", away: "shipLeft" };

function chooseShipAim(soviet: SovietState, input: SovietInput, now: ShipAim) {
  const bold = boldness(input, soviet.ship.nerve);
  const weights: Record<ShipAim, number> = { watch: 1, trail: 0.6 + 1.2 * bold + input.heat.tension / 100, coast: 0.3 + 1.2 * bold, away: now === "away" ? 0 : 0.8 - 0.6 * bold };
  weights[now] *= 0.3;
  const aim = pick<ShipAim>(soviet, weights);
  if (aim === "away" && now !== "away") note(soviet, "shipLeft");
  setAim(soviet, aim);
  return aim;
}

/** The player has gone: one verdict for the whole visit. A look in passing earns none. */
function judgeVisit(soviet: SovietState, input: SovietInput) {
  const { visit } = soviet.ship;
  if (!visit) return;
  delete soviet.ship.visit;
  const verdict = visit.bombed && visit.uncleared ? "attacked" : visit.provoked ? "provoked" : visit.bombed ? "defended" : visit.passes >= PASSES ? "aggressive" : visit.heeded ? "warnedOff" : visit.met >= WATCHED_SECONDS ? "calm" : undefined;
  if (verdict) conclude(soviet, input, CRUISER_ID, verdict, true, visit.waited);
}

function stepShip(soviet: SovietState, input: SovietInput, ship: SurfaceShip, events: SovietEvent[]) {
  const plan = soviet.ship, { seconds, player } = input;
  const bombs = ship.hits + ship.nearMisses;
  if (bombs > plan.bombs) {
    const visit = plan.visit ??= { waited: plan.here, met: 0, passes: 0, bombed: true, gone: 0 };
    visit.bombed = true;
    if (!input.cleared) visit.uncleared = true;
  }
  if (isFinite(ship.disabledAt) || isFinite(ship.sunkAt)) {
    plan.lost = true;
    plan.bombs = bombs;
    judgeVisit(soviet, input);
    return;
  }
  const leave = (why: Note, byPlayer: boolean) => {
    if (plan.aim === "away") return;
    note(soviet, why);
    setAim(soviet, "away");
    events.push({ type: "left", who: CRUISER_ID, player: byPlayer });
  };
  // Fewer than before means that she has been repaired or relieved.
  if (bombs > plan.bombs) {
    plan.bombs = bombs;
    leave("shipBombed", false);
  } else plan.bombs = bombs;

  if (plan.arrived && plan.aim !== "away") plan.here += seconds;
  const range = player ? apart(player, ship.motion) : Infinity;
  const company = input.unattended ? plan.arrived && plan.here > 4 * plan.reply : range < WATCHED_NM * NM && (player!.altitude > UNSEEN_HEIGHT || range < 2 * NM);
  if (!input.unattended && range < WATCHED_NM * NM && company) {
    plan.visit ??= { waited: plan.here, met: 0, passes: 0, bombed: false, gone: 0 };
    plan.visit.met += seconds;
    plan.visit.gone = 0;
  } else if (plan.visit && (plan.visit.gone += seconds) > GONE_SECONDS) judgeVisit(soviet, input);
  if (company) {
    if (plan.met < WATCHED_SECONDS && plan.met + seconds >= WATCHED_SECONDS) { plan.waited = plan.here; events.push({ type: "met", who: CRUISER_ID }); }
    plan.met += seconds;
  }
  if (range > PASS_CLEAR) plan.clear = true;
  else if (plan.clear && range < PASS_METRES && player!.altitude < PASS_HEIGHT) {
    plan.clear = false;
    if (plan.visit) plan.visit.passes++;
    if (++plan.crowded === PASSES) {
      // She will not be seen to run from this, and stays longer.
      events.push({ type: "pressed", who: CRUISER_ID });
      if (plan.aim !== "away") {
        note(soviet, "shipStubborn");
        plan.decided = true;
        plan.until = soviet.age + 40 * MINUTE;
      }
    }
  }
  if (!plan.decided && plan.met >= (company ? WEARY_SECONDS : WATCHED_SECONDS) && plan.aim !== "away") {
    plan.decided = true;
    const doubt = roll(soviet), bold = boldness(input, plan.nerve);
    if (doubt < 0.75 - 0.6 * bold) leave("shipShadowed", !input.unattended);
    else if (doubt < 0.9 - 0.6 * bold && plan.aim !== "watch") setAim(soviet, "watch");
  }
  if (soviet.age >= plan.until) {
    if (plan.aim !== "away" && plan.arrived && plan.met < WATCHED_SECONDS && plan.aim !== "watch") {
      conclude(soviet, input, CRUISER_ID, "unanswered", false);
      events.push({ type: "unanswered", who: CRUISER_ID });
    }
    const was = plan.aim;
    if (chooseShipAim(soviet, input, was) === "away" && was !== "away") events.push({ type: "left", who: CRUISER_ID, player: false });
  }
  steerShip(soviet, input, ship);
}

/** What a warning or a fight means for her own plans, and for the verdict on the player's visit. */
export function noteFight(soviet: SovietState, e: SkirmishEvent): void {
  const plan = soviet.ship, visit = () => plan.visit ??= { waited: plan.here, met: 0, passes: 0, bombed: false, gone: 0 };
  if (e.type === "heeded") visit().heeded = true;
  if (e.type === "openedFire") {
    if (e.asked) visit().provoked = true;
    note(soviet, e.at === "nimrod" ? "shipFiredNimrod" : "shipFired");
  }
  if (e.type !== "fightOver") return;
  if (e.how === "lost") note(soviet, "shipDowned");
  if (e.how === "stopped") note(soviet, "shipStopped");
  if (e.how === "nimrod") {
    // One story, not two.
    soviet.notes = soviet.notes.filter((n, i, all) => n.note !== "shipFiredNimrod" || i !== all.map(o => o.note).lastIndexOf("shipFiredNimrod"));
    note(soviet, "nimrodDowned");
  }
  if (e.how === "ship") {
    note(soviet, "shipBrokeOff");
    if (plan.aim !== "away") setAim(soviet, "away");
  }
}
/** Where the other ships in her way are, and how much room to give each. */
const keepClear = (time: number): (Spot & { northMps: number; eastMps: number; room: number })[] => [{ ...carrierPose(time), room: 5000 },
  ...Object.values(contacts).map(c => ({ ...centreOf(c), northMps: 0, eastMps: 0, room: c.radiusMetres + 2000 }))];
const centreOf = (track: typeof contacts[keyof typeof contacts]): Spot => {
  const { north, east } = shipMotion(track, 0);
  return { north: north - track.radiusMetres * Math.sin(track.heading0), east: east + track.radiusMetres * Math.cos(track.heading0) };
};

function steerShip(soviet: SovietState, { time }: SovietInput, ship: SurfaceShip) {
  const plan = soviet.ship, at = ship.motion;
  if (!plan.station) return;
  if (plan.aim === "trail") {
    // Off whichever side of Ark Royal she is already on, as far as there is sea.
    const ark = carrierPose(time), away = Math.max(1, apart(at, ark));
    plan.station = seaRoom({ north: ark.north + (at.north - ark.north) / away * TRAIL_METRES, east: ark.east + (at.east - ark.east) / away * TRAIL_METRES });
  }
  const others = keepClear(time);
  // Never make for somewhere another ship needs.
  for (const o of others) {
    const range = Math.max(1, apart(plan.station, o));
    if (range < o.room + 3000) plan.station = { north: o.north + (plan.station.north - o.north) / range * (o.room + 3000), east: o.east + (plan.station.east - o.east) / range * (o.room + 3000) };
  }
  const left = apart(at, plan.station);
  if (left < ARRIVED_METRES) {
    if (!plan.arrived && plan.aim !== "away" && lastShipNote(soviet) !== shipNotes[plan.aim]) note(soviet, shipNotes[plan.aim]);
    plan.arrived = true;
    // Patrolling is going from place to place.
    if (plan.aim === "watch" || plan.aim === "coast") plan.station = newStation(soviet, plan.aim);
  }
  const speed = plan.aim === "away" ? LEAVE_SPEED : plan.aim === "trail" && left > ARRIVED_METRES ? TRAIL_SPEED : plan.arrived && (plan.aim === "trail") ? 11 : CRUISER_CRUISE;
  const direct = Math.atan2(plan.station.east - at.east, plan.station.north - at.north);
  /** How far inside anyone's room this course would take her, or keep her if she is there already. */
  const trespass = (heading: number) => others.reduce((worst, o) => {
    // As seen from the other ship, which may be moving too.
    const n = o.north - at.north, e = o.east - at.east, vn = speed * Math.cos(heading) - o.northMps, ve = speed * Math.sin(heading) - o.eastMps;
    const soonest = (n * vn + e * ve) / Math.max(1, vn * vn + ve * ve), t = Math.max(0, Math.min(LOOK_AHEAD / speed, left / speed, soonest));
    const least = Math.hypot(n - t * vn, e - t * ve), range = Math.hypot(n, e);
    return Math.max(worst, o.room - least + (range < o.room ? Math.max(0, (n * vn + e * ve) / range / speed) * o.room : 0));
  }, 0);
  // The course nearest to the direct one that keeps clear of everybody, or the least bad.
  let heading = direct, best = trespass(direct);
  for (let turn = 10; turn <= 180 && best > 0; turn += 10) for (const side of [1, -1]) {
    const tried = direct + side * turn * Math.PI / 180, bad = trespass(tried);
    if (bad < best) { heading = tried; best = bad; }
  }
  ship.helm = { heading: wrap(heading), speed: plan.arrived && plan.aim === "away" ? 3 : speed };
}

/**
 * The hours between two flights. Only the Soviets live through them: the clock, repairs and everyone else stand still.
 * It ends at the present world time, so nothing jumps once the flight begins. `salt` makes each return different.
 */
export function passTime(soviet: SovietState, hours: number, time: number, minds: { measures: Measures; heat: Heat }, bear?: AutonomousAircraft, ship?: SurfaceShip, salt = 0, badger?: AutonomousAircraft): void {
  // Whatever the player was doing with her when the flight ended is over.
  judgeVisit(soviet, { ...minds, time, seconds: 0, fighters: [] });
  soviet.seed = (soviet.seed ^ Math.imul(salt, 0x9e3779b1)) >>> 0;
  if (ship && soviet.ship.lost && !isFinite(ship.disabledAt) && !isFinite(ship.sunkAt)) {
    // The one that comes next starts from far out.
    ship.motion = { ...ship.motion, ...FAR_OUT, heading: -2.4 };
    ship.trackTime = 0;
    soviet.ship.lost = false;
    setAim(soviet, "watch");
  }
  if (ship && !soviet.ship.station) soviet.ship.station = newStation(soviet, "watch");
  soviet.leftAt = soviet.age;
  const seconds = hours * 3600, dt = 0.25;
  // Her saved track counts only time the world has seen.
  const trackTime = ship?.trackTime;
  for (let i = 1; i <= seconds / dt; i++) {
    if (bear) stepAutonomousAircraft(bear, dt);
    if (badger) stepAutonomousAircraft(badger, dt);
    if (i % 4) continue;
    if (ship && !soviet.ship.lost) sail(ship, 1);
    stepSoviets(soviet, { time: time - seconds + i * dt, seconds: 1, bear, badger, ship, fighters: [], unattended: true, ...minds });
  }
  if (ship) ship.trackTime = trackTime!;
  soviet.caughtUp = time;
}
