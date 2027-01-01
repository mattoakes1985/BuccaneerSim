import { isLightning } from "./lightningPatrol.ts";
/**
 * The Moray world between flights: its clock, ships, aircraft, the controller's picture and Ark Royal's stocks.
 * A flight borrows the world and hands it back. The save holds only what changes; tracks and routes are rebuilt from code.
 * The world stands still while nobody is flying. The player's aircraft and radio chatter are not kept.
 * Hits on ships are. Ships are repaired or replaced between flights after a while.
 */
import { stepSortie, runwayBusy, type Sortie } from "./aiSortie.ts";
import type { AIFlightPhase } from "./aiAircraftConfiguration.ts";
import { stepAutonomousAircraft, type AutonomousAircraft } from "./autonomousAircraft.ts";
import { BADGER_ID, isSovietAircraft, SOVIET_AIRCRAFT } from "./badgerPatrol.ts";
import { BEAR_ID, bearVisit } from "./bearPatrol.ts";
import { BEAR_AIMS, createSovietState, NOTES, passTime, SHIP_AIMS, type SovietState } from "./sovietForces.ts";
import { ARK_BUCCANEER_ID } from "./arkBuccaneer.ts";
import { DECK } from "./carrier.ts";
import { deckBlocksStart } from "./deckTraffic.ts";
import { contactIds, contacts, CRUISER_TARGET, isExerciseTarget, shipMotion, type Contact, type PatrolShip, type StrikeId } from "./fleet.ts";
import { stepDamage, strikeHit, undamaged, type ShipDamage } from "./shipDamage.ts";
import { createMorayAirTraffic, type AirTrafficEntry } from "./morayAirTraffic.ts";
import { readResults, type ExerciseResult } from "./exerciseResults.ts";
import { readNavigation, type NavigationState } from "./navigation.ts";
import { PHANTOM_PATROL_ID } from "./phantomPatrol.ts";
import type { RadioMemory } from "./radioTraffic.ts";
import type { FlightState } from "./simulation.ts";
import { CRUISER_ID, createCruiser, stepSurfaceShip, type SurfaceShip } from "./sovietCruiser.ts";
import type { Stores } from "./stores.ts";
import { madeGood, missing, readLosses } from "./losses.ts";
import { createMeasures, VERDICTS, type Measures } from "./measures.ts";
import { ALERTS, createTheatreState, type TheatreContact, type TheatreState } from "./theatre.ts";
import { REPAIR_SECONDS, WORLD_VERSION } from "./worldStore.ts";

/** Ark Royal's stocks, topped up from her support ships at a steady rate. Provisional game values. */
const FULL_FUEL_KG = 20_000, FULL_STORES = 24, FUEL_PER_SECOND = 10_000 / 3600, STORES_PER_SECOND = 12 / 3600;

export interface World {
  seed: number;
  /** Seconds since this world began. */
  time: number;
  aircraft: AirTrafficEntry[];
  /** How far each ship of the strike patrol is along its track, in seconds of steaming. */
  ships: Record<Contact, number>;
  /** What each of those ships has suffered. The cruiser carries her own. */
  damage: Record<Contact, ShipDamage>;
  cruiser?: SurfaceShip;
  /** `stores` can hold part of a delivery. */
  stocks: { fuelKg: number; stores: number };
  /** Absent until the first flight has begun. */
  saved?: { theatre: TheatreState; radio: RadioMemory; soviet: SovietState; measures: Measures };
  /** The player's chart: waypoints and reported contacts. */
  navigation?: NavigationState;
  /** How the player's exercises went, oldest first. */
  exercises: ExerciseResult[];
}
export interface WorldOptions { sortie?: number; bear?: number; badger?: number; closeCruiser?: boolean; /** Bombs that have already hit the cruiser, for a quick look at damage. */ cruiserHits?: number; traffic?: boolean; ark?: number }

/** A link that brings the Badger close keeps the Bear this far away. */
const FAR_OFF_SECONDS = 3600;
export function newWorld(seed: number, { sortie = 0, bear, badger, closeCruiser = false, cruiserHits = 0, traffic = true, ark = 0 }: WorldOptions = {}): World {
  const cruiser = traffic ? createCruiser(closeCruiser) : undefined;
  for (let i = 0; cruiser && i < Math.min(cruiserHits, 20); i++) strikeHit(cruiser, 0, 0.4, 1);
  return { seed, time: 0, aircraft: traffic ? createMorayAirTraffic(sortie, bear ?? (badger === undefined ? undefined : -FAR_OFF_SECONDS), seed, ark, badger) : [],
    ships: { alpha: 0, bravo: 0, charlie: 0 }, damage: { alpha: undamaged(), bravo: undamaged(), charlie: undamaged() }, cruiser, exercises: [],
    stocks: { fuelKg: FULL_FUEL_KG, stores: FULL_STORES } };
}

/** How long before the Soviets send another cruiser. Provisional. */
const RELIEF_SECONDS = 7200;
const lastBlow = ({ hitAt, disabledAt, sunkAt }: ShipDamage) => [sunkAt, disabledAt, hitAt].find(isFinite) ?? Infinity;
/** Ships hit long enough ago are sound again, or others have taken their place. Called only between flights, so nobody sees it happen. */
export function repairShips(world: World): void {
  for (const id of contactIds) {
    if (world.time - lastBlow(world.damage[id]) >= REPAIR_SECONDS) world.damage[id] = undamaged();
  }
  if (world.cruiser && world.time - lastBlow(world.cruiser) >= RELIEF_SECONDS) Object.assign(world.cruiser, undamaged());
}

/** A cruiser put out of action is gone by the next flight, although she went under tow. For everyone here that is the same as sunk. */
function towAway({ cruiser }: World, theatre: TheatreState): void {
  if (!cruiser || !isFinite(cruiser.disabledAt) || isFinite(cruiser.sunkAt)) return;
  // Backdated, so that nobody sees her go.
  Object.assign(cruiser, { sunkAt: Math.max(0, cruiser.disabledAt - 120), flood: 1, way: 0, fire: 0 });
  theatre.answered.sunk = Math.max(1, theatre.answered.sunk ?? 0);
}

/** A flight shorter than this is a false start, and the next one carries straight on from it. */
const FALSE_START_SECONDS = 180, LEAST_HOURS = 2, MOST_HOURS = 6;
/** Between two flights the Soviets get on with things for a few hours. `luck` is from 0 to 1 and makes each return different. */
export function liveBetweenFlights(world: World, luck: number): void {
  const find = (id: string) => world.aircraft.find(a => a.id === id)?.state, bear = find(BEAR_ID), badger = find(BADGER_ID);
  if (!bear) return;
  world.saved ??= { theatre: createTheatreState(), radio: { known: [], reported: {} }, soviet: createSovietState(world.seed, bear.route.map(w => ({ ...w })), bear.waypoint, 0, world.time, badger), measures: createMeasures() };
  const { theatre, radio, soviet, measures } = world.saved;
  // By the same clock as the start menu, so that both say the same.
  if (theatre.losses) theatre.losses = madeGood(theatre.losses, soviet.age);
  if (soviet.caughtUp !== undefined && world.time - soviet.caughtUp < FALSE_START_SECONDS) return;
  towAway(world, theatre);
  passTime(soviet, LEAST_HOURS + (MOST_HOURS - LEAST_HOURS) * luck, world.time, { measures, heat: theatre }, bear, world.cruiser, 1 + Math.floor(luck * 2 ** 31), badger);
  // By now nobody knows where either of them is, or who the next contact will be, and the fighters after the last one are on their way home.
  theatre.contacts = {};
  delete theatre.order;
  delete theatre.lostUntil;
  world.saved.radio = { ...radio, known: radio.known.filter(id => !isSovietAircraft(id) && id !== CRUISER_ID),
    reported: Object.fromEntries(Object.entries(radio.reported).filter(([id]) => !isSovietAircraft(id) && id !== CRUISER_ID)) };
  for (const { state } of world.aircraft) if (state.sortie?.mission) state.sortie.mission.recall = true;
}

/** The ship to send the player after: the one asked for, or the next practice ship still moving. */
export function strikeTarget(world: World, wanted: StrikeId = "alpha"): Contact | typeof CRUISER_TARGET {
  if (isExerciseTarget(wanted)) return "alpha";
  if (wanted === CRUISER_TARGET) return world.cruiser ? wanted : "alpha";
  const from = contactIds.indexOf(wanted);
  return [...contactIds.slice(from), ...contactIds].find(id => !isFinite(world.damage[id].disabledAt)) ?? wanted;
}
/** Where a target is at the moment. */
export const targetMotion = (world: World, id: Contact | typeof CRUISER_TARGET) =>
  id === CRUISER_TARGET && world.cruiser ? world.cruiser.motion : id === CRUISER_TARGET ? shipMotion(contacts.alpha, 0) : shipMotion(contacts[id], world.ships[id]);

/** Put the strike patrol where the world has it, and run weapon times on the world clock. */
export function placeShips(world: World, stores: Stores): void {
  stores.seconds = world.time;
  for (const ship of stores.ships) {
    ship.trackTime = world.ships[ship.id];
    Object.assign(ship, world.damage[ship.id]);
    ship.motion = shipMotion(contacts[ship.id], ship.trackTime);
  }
}

/** Let the world run on, for up to ten minutes, until nothing is in the way of the player's start. */
export function clearTheStart(world: World, start: (time: number) => FlightState): void {
  const dt = 1 / 30, find = (id: string) => world.aircraft.find(a => a.id === id)?.state;
  const blocked = () => {
    const flight = start(world.time), ark = find(ARK_BUCCANEER_ID);
    if (deckBlocksStart(flight, ark)) return true;
    const { positionNed: p, altitudeMeters, heightAboveGroundMeters, onGround } = flight, room = onGround ? 250 : 2500;
    const plan = find(PHANTOM_PATROL_ID)?.sortie?.plan;
    const atField = !!plan && Math.hypot(p.x - plan.runway.centre[1], p.y - plan.runway.centre[0]) < 5000 && (onGround || heightAboveGroundMeters < 300);
    return world.aircraft.some(({ state: s }) => (!(s === ark && s.altitude < DECK + 8) && Math.hypot(s.north - p.x, s.east - p.y) < room && Math.abs(s.altitude - altitudeMeters) < 300)
      || (atField && [plan.runway, ...plan.crossingRunways].some((r, i) => runwayBusy(r, plan.elevation, s, i > 0))));
  };
  for (let waited = 0; waited < 600 && blocked(); waited++) for (let i = 0; i < 30; i++) {
    for (const { state } of world.aircraft) {
      if (state.sortie) stepSortie(state, dt, undefined, find, world.time);
      else stepAutonomousAircraft(state, dt);
    }
    for (const id of contactIds) {
      const damage = { id, ...world.damage[id] };
      stepDamage(damage, dt, world.time + dt);
      world.damage[id] = damage;
      world.ships[id] += dt * damage.way;
    }
    if (world.cruiser) stepSurfaceShip(world.cruiser, dt, world.time + dt);
    world.time += dt;
  }
}

/** The world as the current flight has left it. */
export interface FlownWorld {
  time: number;
  aircraft: readonly { id: string; state: AutonomousAircraft }[];
  ships: readonly (Pick<PatrolShip, "id" | "trackTime"> & ShipDamage)[];
  cruiser: SurfaceShip;
  stocks: { fuelStockKg: number; storeStock: number };
  theatre: TheatreState;
  soviet: SovietState | undefined;
  measures: Measures;
  radio: RadioMemory;
  navigation?: NavigationState;
}

const keepDamage = ({ hits, nearMisses, hitAt, disabledAt, sunkAt, way, flood, fire, side, trim }: ShipDamage) =>
  ({ hits, nearMisses, way, flood, fire, side, trim, ...(isFinite(sunkAt) ? { sunkAt } : {}), ...(isFinite(hitAt) ? { hitAt } : {}), ...(isFinite(disabledAt) ? { disabledAt } : {}) });

/** `world` is what the flight started with, so that part-deliveries are not lost. */
export function saveWorld(world: World, now: FlownWorld): string {
  const flown = Math.max(0, now.time - world.time), used = Math.floor(world.stocks.stores) - now.stocks.storeStock;
  const { steppedAt: _steppedAt, ...theatre } = now.theatre;
  return JSON.stringify({
    version: WORLD_VERSION, seed: world.seed, time: now.time,
    ships: Object.fromEntries(now.ships.map(s => [s.id, s.trackTime])), cruiser: now.cruiser.trackTime,
    ...(now.cruiser.helm ? { cruiserAt: { ...now.cruiser.motion, helm: now.cruiser.helm } } : {}), soviet: now.soviet, measures: now.measures,
    damage: Object.fromEntries([...now.ships, now.cruiser].filter(s => s.hits || s.nearMisses).map(s => [s.id, keepDamage(s)])),
    stocks: { fuelKg: Math.min(FULL_FUEL_KG, now.stocks.fuelStockKg + flown * FUEL_PER_SECOND),
      stores: Math.min(FULL_STORES, world.stocks.stores - used + flown * STORES_PER_SECOND) },
    theatre, ...now.radio, navigation: now.navigation, exercises: world.exercises,
    aircraft: Object.fromEntries(now.aircraft.filter(a => !missing(now.theatre.losses).has(a.id)).map(({ id, state: { route: _route, sortie, ...state } }) => {
      if (!sortie) return [id, state];
      const { plan: _plan, formation: _formation, partnerId: _partner, ...rest } = sortie;
      return [id, { ...state, sortie: rest }];
    })),
  });
}

type Fields = Record<string, unknown>;
const FAR = 1e6;
function fail(what: string): never { throw new Error("Unusable saved world: " + what); }
const fields = (value: unknown, what: string): Fields =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Fields : fail(what);
function num(from: Fields, key: string, low = -FAR, high = FAR): number {
  const value = from[key];
  return typeof value === "number" && value >= low && value <= high ? value : fail(key);
}
const whole = (from: Fields, key: string, high = FAR) => Number.isInteger(from[key]) ? num(from, key, 0, high) : fail(key);
const flag = (from: Fields, key: string) => typeof from[key] === "boolean" ? from[key] as boolean : fail(key);
const oneOf = <T>(from: Fields, key: string, choices: readonly T[]) => choices.includes(from[key] as T) ? from[key] as T : fail(key);
/** Reads a field only when it is there. */
const maybe = <T>(from: Fields, key: string, read: () => T): Record<string, T> => from[key] === undefined ? {} : { [key]: read() };

const LEGS = ["parked", "taxiOut", "air", "away", "taxiIn"] as const;
const PHASES: readonly AIFlightPhase[] = ["parked", "taxi", "takeoff", "climb", "patrol", "approach", "landing"];
const SIDES = [-1, 1] as const;

function readMission(m: Fields): NonNullable<Sortie["mission"]> {
  return {
    target: oneOf(m, "target", SOVIET_AIRCRAFT), north: num(m, "north"), east: num(m, "east"), altitude: num(m, "altitude", -100, 30_000),
    northMps: num(m, "northMps", -1000, 1000), eastMps: num(m, "eastMps", -1000, 1000), seen: num(m, "seen", 0),
    recall: flag(m, "recall"), inbound: flag(m, "inbound"),
    ...maybe(m, "side", () => oneOf(m, "side", SIDES)), ...maybe(m, "turning", () => oneOf(m, "turning", SIDES)),
    ...maybe(m, "escape", () => oneOf(m, "escape", SIDES)), ...maybe(m, "astern", () => flag(m, "astern")),
    ...maybe(m, "stack", () => num(m, "stack", -5000, 5000)), ...maybe(m, "sight", () => num(m, "sight", -100, 30_000)),
    ...maybe(m, "climb", () => num(m, "climb", -500, 500)), ...maybe(m, "avoiding", () => num(m, "avoiding", -100, 1000)),
  };
}

function readSortie(base: Sortie, s: Fields): Sortie {
  const { plan, formation, partnerId } = base, leg = oneOf(s, "leg", LEGS);
  const track = leg === "taxiOut" || leg === "taxiIn" ? plan[leg].track : plan.air.track;
  const offset = (value: unknown, what: string) => { const o = fields(value, what); return { right: num(o, "right", -5000, 5000), back: num(o, "back", -5000, 5000), down: num(o, "down", -5000, 5000) }; };
  if (plan.deck && leg === "away") fail("leg");
  return {
    plan, formation, partnerId, leg, along: num(s, "along", 0, leg === "parked" ? FAR : track.length), wait: num(s, "wait", -FAR, 3600),
    heightError: num(s, "heightError", -5000, 5000), joined: num(s, "joined", 0, 1), sorties: whole(s, "sorties"), goArounds: whole(s, "goArounds"),
    ...maybe(s, "hold", () => flag(s, "hold")), ...maybe(s, "mission", () => readMission(fields(s.mission, "mission"))),
    ...maybe(s, "beside", () => ({ ...offset(s.beside, "beside"), rate: offset(fields(s.beside, "beside").rate, "rate") })),
    ...maybe(s, "residual", () => { const r = fields(s.residual, "residual");
      return { north: num(r, "north", -FAR, FAR), east: num(r, "east", -FAR, FAR), altitude: num(r, "altitude", -5000, 5000) }; }),
  };
}

function readAircraft(base: AutonomousAircraft, s: Fields): AutonomousAircraft {
  return {
    ...base, north: num(s, "north"), east: num(s, "east"), altitude: num(s, "altitude", -100, 30_000), heading: num(s, "heading", -1000, 1000),
    speed: num(s, "speed", 0, 1000), waypoint: whole(s, "waypoint", Math.max(0, base.route.length - 1)),
    ...maybe(s, "phase", () => oneOf(s, "phase", PHASES)), ...maybe(s, "pitch", () => num(s, "pitch", -2, 2)),
    ...maybe(s, "bank", () => num(s, "bank", -4, 4)), ...maybe(s, "gear", () => num(s, "gear", 0, 1)),
    ...(base.sortie ? { sortie: readSortie(base.sortie, fields(s.sortie, "sortie")) } : {}),
  };
}

function readDamage(value: unknown, time: number): ShipDamage {
  if (value === undefined) return undamaged();
  const d = fields(value, "damage"), hits = whole(d, "hits");
  if (hits > 0 !== (d.hitAt !== undefined) || (d.disabledAt !== undefined && !hits) || (d.sunkAt !== undefined && d.disabledAt === undefined)) fail("damage");
  return { ...undamaged(), hits, nearMisses: whole(d, "nearMisses"),
    ...maybe(d, "way", () => num(d, "way", 0, 1)), ...maybe(d, "flood", () => num(d, "flood", 0, 1)), ...maybe(d, "fire", () => num(d, "fire", 0, 1)),
    ...maybe(d, "side", () => num(d, "side", -1, 1)), ...maybe(d, "trim", () => num(d, "trim", -1, 1)), ...maybe(d, "sunkAt", () => num(d, "sunkAt", 0, time)),
    ...maybe(d, "hitAt", () => num(d, "hitAt", 0, time)), ...maybe(d, "disabledAt", () => num(d, "disabledAt", 0, time)) };
}

const readRoute = (value: unknown) => {
  if (!Array.isArray(value) || value.length < 2 || value.length > 12) return fail("route");
  return value.map(item => { const w = fields(item, "waypoint");
    return { north: num(w, "north"), east: num(w, "east"), altitude: num(w, "altitude", 0, 20_000), speed: num(w, "speed", 50, 400) }; });
};
function readSoviet(s: Fields, time: number, seed: number): SovietState {
  const AGE = 1e9, age = num(s, "age", 0, AGE), b = fields(s.bear, "bear"), c = fields(s.ship, "ship");
  const venture = (v: Fields) => ({ nerve: num(v, "nerve", 0, 1), met: num(v, "met", 0, AGE), decided: flag(v, "decided"), player: flag(v, "player"), crowded: whole(v, "crowded"), here: num(v, "here", 0, AGE), waited: v.waited === undefined ? undefined : num(v, "waited", 0, AGE), reply: num(v, "reply", 0, AGE) });
  const flying = (v: Fields): SovietState["bear"] => {
    const route = readRoute(v.route), last = route.length - 1;
    return { ...venture(v), aim: oneOf(v, "aim", BEAR_AIMS), route, waypoint: whole(v, "waypoint", last), goal: whole(v, "goal", last),
      reached: flag(v, "reached"), judged: flag(v, "judged"), alone: num(v, "alone", 0, AGE), close: num(v, "close", 0, AGE), until: num(v, "until", 0, AGE) };
  };
  if (!Array.isArray(s.notes) || s.notes.length > 100) return fail("notes");
  return {
    seed: whole(s, "seed", 2 ** 32), choices: whole(s, "choices", AGE), at: num(s, "at", 0, time), age, 
    bear: flying(b),
    // Saves made before there were Badgers have none. The first comes as it would in a new world.
    badger: s.badger === undefined ? (first => ({ ...first, until: age + first.until }))(createSovietState(seed).badger) : flying(fields(s.badger, "badger")),
    ship: { ...venture(c), aim: oneOf(c, "aim", SHIP_AIMS), until: num(c, "until", 0, AGE), arrived: flag(c, "arrived"), clear: flag(c, "clear"), bombs: whole(c, "bombs"), lost: flag(c, "lost"),
      ...maybe(c, "visit", () => { const v = fields(c.visit, "visit"); return { waited: num(v, "waited", 0, AGE), met: num(v, "met", 0, AGE), passes: whole(v, "passes"), bombed: flag(v, "bombed"), gone: num(v, "gone", 0, AGE),
        ...maybe(v, "heeded", () => flag(v, "heeded")), ...maybe(v, "provoked", () => flag(v, "provoked")), ...maybe(v, "uncleared", () => flag(v, "uncleared")) }; }),
      ...maybe(c, "station", () => { const at = fields(c.station, "station"); return { north: num(at, "north", -200_000, 200_000), east: num(at, "east", -200_000, 200_000) }; }) },
    notes: s.notes.map(item => { const n = fields(item, "note"); return { at: num(n, "at", 0, AGE), note: oneOf(n, "note", NOTES), ...maybe(n, "after", () => oneOf(n, "after", VERDICTS)), ...maybe(n, "by", () => oneOf(n, "by", ["badger"] as const)) }; }),
    ...maybe(s, "caughtUp", () => num(s, "caughtUp", 0, time)), ...maybe(s, "leftAt", () => num(s, "leftAt", 0, age)),
  };
}

function readMeasuresFrom(m: Fields): Measures {
  if (!Array.isArray(m.encounters) || m.encounters.length > 100) return fail("encounters");
  return { confidence: num(m, "confidence", 0, 1), trust: num(m, "trust", 0, 1), encounters: m.encounters.map(item => { const e = fields(item, "encounter");
    return { who: oneOf(e, "who", [...SOVIET_AIRCRAFT, CRUISER_ID]), verdict: oneOf(e, "verdict", VERDICTS), player: flag(e, "player"), ...maybe(e, "waited", () => num(e, "waited", 0, 1e9)), at: num(e, "at", 0, 1e9) }; }) };
}

function readTheatre(t: Fields, time: number): TheatreState {
  const contact = (value: unknown): TheatreContact => {
    const c = fields(value, "contact");
    return { firstSeen: num(c, "firstSeen", 0, time), lastSeen: num(c, "lastSeen", 0, time), north: num(c, "north"), east: num(c, "east"),
      altitude: num(c, "altitude", -10_000, 50_000), northMps: num(c, "northMps", -5000, 5000), eastMps: num(c, "eastMps", -5000, 5000), identified: flag(c, "identified") };
  };
  const pair = (t: Fields) => ({
    readiness: oneOf(t, "readiness", ["ready", "scrambling", "out", "turnround"] as const), since: num(t, "since", 0, time),
    ...maybe(t, "target", () => oneOf(t, "target", SOVIET_AIRCRAFT)), vectored: flag(t, "vectored"), scrambles: whole(t, "scrambles"),
  });
  const held = fields(t.contacts, "contacts");
  return {
    // It thinks again at once, and counts from there.
    steppedAt: -Infinity,
    ...pair(t),
    ...maybe(t, "reserve", () => pair(fields(t.reserve, "reserve"))),
    // Saves made before tension was kept open in a calm theatre.
    tension: t.tension === undefined ? 0 : num(t, "tension", 0, 100), alert: t.alert === undefined ? "normal" : oneOf(t, "alert", ALERTS),
    answered: t.answered === undefined ? { hits: 0, nearMisses: 0 } : (a => ({ hits: whole(a, "hits"), nearMisses: whole(a, "nearMisses"), ...maybe(a, "sunk", () => whole(a, "sunk")) }))(fields(t.answered, "answered")),
    // An unfinished order is dropped, because the next flight may be another day: the controller asks again. Saves made before there were orders have no times.
    nextOrder: t.nextOrder === undefined ? 0 : num(t, "nextOrder", 0, time + 7200),
    ...maybe(t, "floor", () => num(t, "floor", 0, 100)), ...maybe(t, "peaceUntil", () => num(t, "peaceUntil", 0, time + 7200)),
    ...maybe(t, "lostUntil", () => num(t, "lostUntil", 0, time + 7200)),
    contacts: Object.fromEntries(SOVIET_AIRCRAFT.filter(id => held[id] !== undefined).map(id => [id, contact(held[id])])),
  };
}

function read(text: string): World {
  const save = fields(JSON.parse(text), "file");
  if (save.version !== WORLD_VERSION) fail("version");
  const seed = whole(save, "seed", 2 ** 32), time = num(save, "time", 0, 1e8), world = newWorld(seed);
  const ships = fields(save.ships, "ships"), stocks = fields(save.stocks, "stocks"), aircraft = fields(save.aircraft, "aircraft");
  world.time = time;
  // A damaged ship falls behind the clock but never runs ahead of it.
  for (const id of contactIds) world.ships[id] = num(ships, id, 0, time + 1);
  // Nothing was kept about hits before.
  const damage = fields(save.damage ?? {}, "damage");
  for (const id of contactIds) world.damage[id] = readDamage(damage[id], time);
  const cruiser = world.cruiser!;
  Object.assign(cruiser, readDamage(damage[CRUISER_TARGET], time));
  cruiser.trackTime = num(save, "cruiser", 0, time + 1);
  cruiser.motion = shipMotion(cruiser, cruiser.trackTime);
  if (save.cruiserAt !== undefined) {
    const at = fields(save.cruiserAt, "cruiserAt"), helm = fields(at.helm, "helm");
    cruiser.motion = { north: num(at, "north", -200_000, 200_000), east: num(at, "east", -200_000, 200_000), heading: num(at, "heading", -1e5, 1e5), northMps: num(at, "northMps", -30, 30), eastMps: num(at, "eastMps", -30, 30) };
    cruiser.helm = { heading: num(helm, "heading", -10, 10), speed: num(helm, "speed", 0, 30) };
  }
  world.stocks = { fuelKg: num(stocks, "fuelKg", 0, FULL_FUEL_KG), stores: num(stocks, "stores", 0, FULL_STORES) };
  const saved = fields(save.theatre, "theatre"), theatre = readTheatre(saved, time);
  const bear = world.aircraft.find(a => a.id === BEAR_ID)!.state;
  let soviet: SovietState;
  if (save.soviet !== undefined) soviet = readSoviet(fields(save.soviet, "soviet"), time, seed);
  else {
    // Worlds saved before the Soviets had plans of their own: finish the visit in hand.
    const t = fields(save.theatre, "theatre"), sought = t.sought === undefined ? undefined : fields(t.sought, "sought");
    soviet = createSovietState(seed, bearVisit(seed, t.visit === undefined ? 0 : whole(t, "visit"), sought && { north: num(sought, "north", -50_000, 100_000), east: num(sought, "east", -50_000, 100_000) }), t.waypoint === undefined ? 0 : whole(t, "waypoint", 5), cruiser.hits + cruiser.nearMisses, time);
  }
  bear.route = soviet.bear.route.map(w => ({ ...w }));
  world.aircraft.find(a => a.id === BADGER_ID)!.state.route = soviet.badger.route.map(w => ({ ...w }));
  // Losses were only counted at first. Those are taken as just suffered.
  const losses = saved.lost === undefined ? readLosses(saved.losses, soviet.age) : Array.from({ length: whole(saved, "lost", 20) }, () => ({ who: "buccaneer" as const, at: soviet.age }));
  if (losses.length) theatre.losses = losses;
  if (!Array.isArray(save.known)) fail("known");
  // Saves made before contact reports were kept have neither list.
  const heard = (key: string, high: number) => {
    const list = fields(save[key] ?? {}, key), ids = [...world.aircraft.map(a => a.id), CRUISER_ID];
    return Object.fromEntries(ids.filter(id => list[id] !== undefined).map(id => [id, num(list, id, 0, high)]));
  };
  world.saved = { theatre, soviet, measures: save.measures === undefined ? createMeasures() : readMeasuresFrom(fields(save.measures, "measures")), radio: { known: [...SOVIET_AIRCRAFT, CRUISER_ID].filter(id => (save.known as unknown[]).includes(id)),
    reported: heard("reported", time) } };
  world.exercises = readResults(save.exercises, time);
  if (save.navigation) world.navigation = readNavigation(save.navigation, time);
  for (const entry of world.aircraft) {
    // One that was lost or lent is not in the save, and starts its work afresh once it is back. So does Ark Royal's in worlds from before she had one.
    if ((entry.id === ARK_BUCCANEER_ID || isLightning(entry.id) || (entry.id === BADGER_ID && (save.soviet === undefined || fields(save.soviet, "soviet").badger === undefined)) || missing(theatre.losses).has(entry.id)) && aircraft[entry.id] === undefined) continue;
    entry.state = readAircraft(entry.state, fields(aircraft[entry.id], entry.id));
  }
  return world;
}

/** The same between-flights hours that a new flight would live through, lived as the start menu opens so that it can tell of them. Nothing if they have been. */
export function liveOn(text: string | undefined, luck: number): string | undefined {
  const world = restoreWorld(text);
  if (!world?.saved || !world.cruiser) return undefined;
  const before = world.saved.soviet.caughtUp;
  repairShips(world);
  liveBetweenFlights(world, luck);
  const { time, aircraft, cruiser, navigation, stocks, saved: { theatre, soviet, measures, radio } } = world;
  if (soviet.leftAt === undefined || soviet.caughtUp === before) return undefined;
  return saveWorld(world, { time, aircraft: aircraft.filter(a => !missing(theatre.losses).has(a.id)), cruiser, theatre, soviet, measures, radio, navigation,
    ships: contactIds.map(id => ({ id, trackTime: world.ships[id], ...world.damage[id] })), stocks: { fuelStockKg: stocks.fuelKg, storeStock: Math.floor(stocks.stores) } });
}

/** The saved world, or nothing if there is none or any part of it cannot be used. */
export function restoreWorld(text: string | undefined): World | undefined {
  if (!text) return undefined;
  try {
    // Fly a copy for a few seconds first, so a save that reads well but cannot run is turned down here.
    const trial = read(text), find = (id: string) => trial.aircraft.find(a => a.id === id)?.state;
    for (let i = 0; i < 90; i++) for (const { state } of trial.aircraft) {
      if (state.sortie) stepSortie(state, 1 / 30, undefined, find, trial.time + i / 30);
      else stepAutonomousAircraft(state, 1 / 30);
      if (![state.north, state.east, state.altitude, state.heading, state.speed].every(Number.isFinite)) fail("motion");
    }
    return read(text);
  } catch (error) {
    console.warn("Starting a new world.", error);
    return undefined;
  }
}
