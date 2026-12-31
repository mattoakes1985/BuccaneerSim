import { bayStations, createBay, stepBay, travelTicks } from "./bombBay.ts";
import { advancePatrol, ARK_DRILL, contacts, createPatrol, CRUISER_TARGET, strikeName, shipMotion, type PatrolShip, type StrikeId } from "./fleet.ts";
import { strikeHit } from "./shipDamage.ts";
import type { SurfaceShip } from "./sovietCruiser.ts";
import type { Charge } from "./airPatrol.ts";
import type { LandingRunway } from "./landing.ts";
import { defaultLoadout, type Loadout, type Objective } from "./missions.ts";
import { rotate, SIMULATION_STEP_SECONDS, type FlightState, type Vec3 } from "./simulation.ts";
import {
  createStrikeMission,
  predictedBombImpact,
  releaseBomb,
  stepStrikeMission,
  fromShip,
  halfLength,
  hitRadius,
  missDistance,
} from "./strikeMission.ts";

// Game offsets on the existing model (forward, right, down).
const wing = [4.48, -4.48, 3.18, -3.18].map((y) => ({
  x: Math.abs(y) > 4 ? -1.94 : -1.02,
  y,
  z: 0.89,
  internal: false as const,
}));
export const stations = [...wing, ...bayStations];
/** Bearing in radians and distance, from where the navigator thinks the aircraft is to where a thing was last reported. */
export interface Mark { name: string; bearing: number; nm: number; /** Seconds since it was reported. Left out for places. */ age?: number }
export const createStores = (
  objective: Objective = "target",
  selected: StrikeId = "alpha",
  loadout: Loadout | 0 = defaultLoadout,
) => ({
  stations: loadout ? stations.slice(-loadout) : [],
  /** She can carry bombs and work from Ark Royal. Not so for the Phantom. */
  striker: loadout > 0,
  rounds: Array.from({ length: loadout }, createStrikeMission),
  remaining: loadout as number,
  bay: createBay(),
  ripple: false,
  next: 0,
  ships: createPatrol(),
  /** Ships outside the practice patrol that bombs can also hit. */
  others: [] as SurfaceShip[],
  selected,
  /** The practice ships are in play. Otherwise they are ordinary shipping, off the map and never suggested. */
  training: objective === "target" && selected !== CRUISER_TARGET,
  /** Whom the player is covering on a combat air patrol. It lasts through an interception met on the way. */
  patrol: undefined as Charge | undefined,
  /** The reported contact to go to, by its id on the plot. */
  contact: undefined as string | undefined,
  /** Where the navigator's plot has the contact, or whatever else is being steered for. Set from the map, and absent without a fresh report. */
  mark: undefined as Mark | undefined,
  seconds: 0,
  bestMiss: Infinity,
  /** Where bombs went off in the latest step. */
  impacts: [] as Vec3[],
  objective,
  /** Releases are only recorded and nothing leaves the aircraft. Set while an exercise is about friendly ships or aircraft. */
  simulated: false,
  /** An air raid exercise is being flown, or waits for the player to come back to it. */
  raid: false,
  /** Where a simulated bomb would have fallen, in the order they were released. */
  drops: [] as { impact: Vec3 & { time: number }; at: number }[],
  /** The runway to land on. Lossiemouth 05 when nobody has chosen. */
  landing: undefined as LandingRunway | undefined,
  /** The player asked for the radar controller to talk them down to it. */
  talkdown: false,
});
export type Stores = ReturnType<typeof createStores>;
/** A bomb this close to a ship outside the patrol is an attack on her, even if it misses. Provisional. */
const NEAR_MISS_METRES = 500;
export const strikeShips = (stores: Stores): (PatrolShip | SurfaceShip)[] => [...stores.ships, ...stores.others];
export const selectedShip = (stores: Stores) => strikeShips(stores).find((ship) => ship.id === stores.selected) ?? stores.ships[0];
/** The crew can make out a ship this close, so they no longer need the plot. Matches how near a ship must be to be identified. */
export const SIGHT_NM = 2;
/** Whether the target is known only from the plot, and not from the simulation or by eye. */
export function byPlot(stores: Stores, flight: FlightState): boolean {
  if (stores.objective === "contact") return true;
  if (stores.training && stores.selected !== CRUISER_TARGET) return false;
  if (stores.objective !== "target") return true;
  const { north, east } = selectedShip(stores).motion;
  return Math.hypot(north - flight.positionNed.x, east - flight.positionNed.y) > SIGHT_NM * 1852;
}
export const targetName = (stores: Stores, flight: FlightState) => byPlot(stores, flight) ? stores.mark?.name ?? "Contact" : strikeName(selectedShip(stores).id);
export const shipsHit = (stores: Stores) => stores.ships.filter((ship) => isFinite(ship.hitAt)).length;
type Ground = (north: number, east: number) => number;

function atStation(flight: FlightState, stores: Stores) {
  const d = rotate(flight.orientation, stores.stations[stores.rounds.length - stores.remaining]);
  const p = flight.positionNed;
  return { x: p.x + d.x, y: p.y + d.y, z: p.z + d.z };
}

function airborne(flight: FlightState) {
  const phase = flight.carrier?.phase;
  return !flight.onGround && (!phase || phase === "flying" || phase === "bolter");
}

export function canRelease(stores: Stores, flight: FlightState) {
  return !stores.next && !stores.bay.queued && stores.remaining > 0 && airborne(flight);
}

export function releaseStores(stores: Stores, flight: FlightState, ground: Ground) {
  if (stores.simulated) {
    if (!airborne(flight) || stores.seconds - (stores.drops.at(-1)?.at ?? -Infinity) < 0.5) return;
    const impact = predictedBombImpact(flight, ground);
    if (impact) stores.drops.push({ impact, at: stores.seconds });
    return;
  }
  if (!canRelease(stores, flight)) return;
  const index = stores.rounds.length - stores.remaining;
  const internal = stores.stations[index].internal;
  if (internal && stores.bay.ticks < travelTicks) {
    stores.bay.queued = true;
    stores.bay.manual = null;
    return;
  }
  const shot = releaseBomb(stores.rounds[index], flight, ground, atStation(flight, stores));
  if (!shot.bomb) return;
  stores.rounds[index] = shot;
  stores.remaining--;
  if (internal) {
    if (!stores.remaining) stores.bay.manual = null;
    stores.bay.clearAt = stores.seconds + 1;
    stores.bay.holdUntil = stores.seconds + (stores.remaining ? 4 : 1);
  }
  // Game timing. One press releases all remaining stations in ripple mode.
  if (stores.ripple && stores.remaining) stores.next = Math.round(0.2 / SIMULATION_STEP_SECONDS);
}

/** Hang one more store, rebuilding the load to the given size. Loaded stations are always the last ones. */
export function mountStore(stores: Stores, loadout: Loadout) {
  if (stores.remaining >= loadout) return;
  const loaded = stores.rounds.slice(stores.rounds.length - stores.remaining);
  const spent = stores.rounds.slice(0, stores.rounds.length - stores.remaining);
  stores.remaining++;
  const empty = loadout - stores.remaining;
  stores.rounds = [
    ...Array.from({ length: empty }, (_, i) => spent[i] ?? { ...createStrikeMission(), phase: "miss" as const }),
    createStrikeMission(),
    ...loaded,
  ];
  stores.stations = stations.slice(-loadout);
}

export function stepStores(stores: Stores, flight: FlightState, ground: Ground) {
  stores.seconds += SIMULATION_STEP_SECONDS;
  if (stores.impacts.length) stores.impacts = [];
  advancePatrol(stores.ships, SIMULATION_STEP_SECONDS, stores.seconds);
  const afloat = strikeShips(stores).filter((ship) => !isFinite(ship.sunkAt) && ship.id !== ARK_DRILL);
  for (let i = 0; i < stores.rounds.length - stores.remaining; i++) {
    if (!stores.rounds[i].bomb) continue;
    const round = stepStrikeMission(stores.rounds[i], ground, SIMULATION_STEP_SECONDS, afloat);
    stores.rounds[i] = round;
    if (round.impactNed) stores.impacts.push(round.impactNed);
    if (round.hitId) {
      const ship = afloat.find((s) => s.id === round.hitId)!,
        { ahead, right } = fromShip(ship, round.impactNed!.x, round.impactNed!.y);
      strikeHit(ship, stores.seconds, ahead / halfLength(ship.id), right);
    } else if (round.impactNed)
      for (const ship of stores.others)
        if (ship.id !== ARK_DRILL && !isFinite(ship.sunkAt) && missDistance(ship, round.impactNed.x, round.impactNed.y) < NEAR_MISS_METRES) ship.nearMisses++;
    if (round.missDistanceMetres !== null) stores.bestMiss = Math.min(stores.bestMiss, round.missDistanceMetres);
  }
  const bay = stores.bay;
  const flying = airborne(flight);
  if (!flying) {
    stores.next = 0;
    bay.queued = false;
    bay.manual = null;
    bay.clearAt = bay.holdUntil = 0;
  }
  const ship = selectedShip(stores);
  const nearTarget =
    flying &&
    stores.objective === "target" &&
    stores.remaining > 0 &&
    !isFinite(ship.disabledAt) &&
    Math.hypot(ship.motion.north - flight.positionNed.x, ship.motion.east - flight.positionNed.y) < 5000;
  stepBay(bay, stores.seconds, nearTarget, bay.queued || !!stores.next);
  if (bay.queued && bay.ticks === travelTicks) {
    bay.queued = false;
    releaseStores(stores, flight, ground);
  } else if (stores.next && --stores.next === 0) releaseStores(stores, flight, ground);
}

export function strikeGuide(stores: Stores, flight: FlightState, ground: Ground) {
  const falling = stores.rounds.filter((round) => round.bomb).length;
  const ship = selectedShip(stores);
  const impact =
    stores.objective === "target" && !isFinite(ship.disabledAt) && canRelease(stores, flight)
      ? predictedBombImpact(flight, ground, atStation(flight, stores))
      : null;
  const after = impact?.time ?? 0;
  const aim = "helm" in ship && ship.helm ? { ...ship.motion, north: ship.motion.north + ship.motion.northMps * after, east: ship.motion.east + ship.motion.eastMps * after }
    : shipMotion("kind" in ship ? ship : contacts[ship.id], ship.trackTime + after * ship.way);
  const origin = impact ?? flight.positionNed;
  const north = aim.north - origin.x,
    east = aim.east - origin.y;
  const h = flight.headingRadians;
  const range = Math.hypot(flight.positionNed.x - ship.motion.north, flight.positionNed.y - ship.motion.east);
  return {
    falling,
    complete: !falling && (!stores.remaining || isFinite(ship.disabledAt)),
    impact,
    range,
    bearing: Math.atan2(ship.motion.east - flight.positionNed.y, ship.motion.north - flight.positionNed.x),
    along: north * Math.cos(h) + east * Math.sin(h),
    across: east * Math.cos(h) - north * Math.sin(h),
    onTarget: !!impact && missDistance({ id: ship.id, motion: aim }, impact.x, impact.y) <= hitRadius,
  };
}
export type StrikeGuide = ReturnType<typeof strikeGuide>;
