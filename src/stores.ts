import { advancePatrol, contacts, createPatrol, shipMotion, speedFactor, type Contact } from "./fleet.ts";
import type { Objective } from "./missions.ts";
import { rotate, SIMULATION_STEP_SECONDS, type FlightState } from "./simulation.ts";
import {
  createStrikeMission,
  predictedBombImpact,
  releaseBomb,
  stepStrikeMission,
  hitRadius,
} from "./strikeMission.ts";

// Game fit to the existing wing mesh, in body coordinates (forward, right, down).
export const stations = [4.48, -4.48, 3.18, -3.18].map((y) => ({ x: Math.abs(y) > 4 ? -1.94 : -1.02, y, z: 0.89 }));
export const createStores = (objective: Objective = "target", selected: Contact = "alpha") => ({
  rounds: stations.map(createStrikeMission),
  remaining: stations.length,
  ripple: false,
  next: 0,
  ships: createPatrol(),
  selected,
  seconds: 0,
  bestMiss: Infinity,
  objective,
});
export type Stores = ReturnType<typeof createStores>;
export const selectedShip = (stores: Stores) => stores.ships.find((ship) => ship.id === stores.selected)!;
export const shipsHit = (stores: Stores) => stores.ships.filter((ship) => isFinite(ship.hitAt)).length;
type Ground = (north: number, east: number) => number;

function atStation(flight: FlightState, index: number) {
  const d = rotate(flight.orientation, stations[index]);
  const p = flight.positionNed;
  return { x: p.x + d.x, y: p.y + d.y, z: p.z + d.z };
}

export function canRelease(stores: Stores, flight: FlightState) {
  const phase = flight.carrier?.phase;
  return (
    !stores.next && stores.remaining > 0 && !flight.onGround && (!phase || phase === "flying" || phase === "bolter")
  );
}

export function releaseStores(stores: Stores, flight: FlightState, ground: Ground) {
  if (!canRelease(stores, flight)) return;
  const index = stations.length - stores.remaining;
  const shot = releaseBomb(stores.rounds[index], flight, ground, atStation(flight, index));
  if (!shot.bomb) return;
  stores.rounds[index] = shot;
  stores.remaining--;
  // Game timing. One press releases all remaining stations in ripple mode.
  if (stores.ripple && stores.remaining) stores.next = Math.round(0.2 / SIMULATION_STEP_SECONDS);
}

export function stepStores(stores: Stores, flight: FlightState, ground: Ground) {
  stores.seconds += SIMULATION_STEP_SECONDS;
  advancePatrol(stores.ships, SIMULATION_STEP_SECONDS);
  for (let i = 0; i < stations.length - stores.remaining; i++) {
    if (!stores.rounds[i].bomb) continue;
    const round = stepStrikeMission(stores.rounds[i], ground, SIMULATION_STEP_SECONDS, stores.ships);
    stores.rounds[i] = round;
    if (round.hitId) {
      const ship = stores.ships.find((s) => s.id === round.hitId)!;
      if (!isFinite(ship.hitAt)) ship.hitAt = stores.seconds;
      else if (!isFinite(ship.disabledAt)) ship.disabledAt = stores.seconds;
    }
    if (round.missDistanceMetres !== null) stores.bestMiss = Math.min(stores.bestMiss, round.missDistanceMetres);
  }
  if (flight.onGround) stores.next = 0;
  if (stores.next && --stores.next === 0) releaseStores(stores, flight, ground);
}

export function strikeGuide(stores: Stores, flight: FlightState, ground: Ground) {
  const falling = stores.rounds.filter((round) => round.bomb).length;
  const ship = selectedShip(stores);
  const impact =
    stores.objective === "target" && speedFactor(ship) > 0 && canRelease(stores, flight)
      ? predictedBombImpact(flight, ground, atStation(flight, stations.length - stores.remaining))
      : null;
  const aim = shipMotion(contacts[ship.id], ship.trackTime + (impact?.time ?? 0) * speedFactor(ship));
  const origin = impact ?? flight.positionNed;
  const north = aim.north - origin.x,
    east = aim.east - origin.y;
  const h = flight.headingRadians;
  const range = Math.hypot(flight.positionNed.x - ship.motion.north, flight.positionNed.y - ship.motion.east);
  return {
    falling,
    complete: !falling && (!stores.remaining || isFinite(ship.disabledAt) || shipsHit(stores) === stores.ships.length),
    impact,
    range,
    bearing: Math.atan2(ship.motion.east - flight.positionNed.y, ship.motion.north - flight.positionNed.x),
    along: north * Math.cos(h) + east * Math.sin(h),
    across: east * Math.cos(h) - north * Math.sin(h),
    onTarget: !!impact && Math.hypot(north, east) <= hitRadius,
  };
}
export type StrikeGuide = ReturnType<typeof strikeGuide>;
