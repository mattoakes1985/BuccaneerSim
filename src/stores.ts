import { rotate, SIMULATION_STEP_SECONDS, type FlightState } from "./simulation.ts";
import {
  createStrikeMission,
  predictedBombImpact,
  releaseBomb,
  stepStrikeMission,
  STRIKE_TARGET,
  targetAfter,
} from "./strikeMission.ts";

// Game fit to the existing wing mesh, in body coordinates (forward, right, down).
export const stations = [4.48, -4.48, 3.18, -3.18].map((y) => ({ x: Math.abs(y) > 4 ? -1.94 : -1.02, y, z: 0.89 }));
export const createStores = () => ({
  rounds: stations.map(createStrikeMission),
  remaining: stations.length,
  ripple: false,
  next: 0,
  hit: false,
  bestMiss: Infinity,
  home: false,
});
export type Stores = ReturnType<typeof createStores>;
type Ground = (north: number, east: number) => number;

function atStation(flight: FlightState, index: number) {
  const d = rotate(flight.orientation, stations[index]);
  const p = flight.positionNed;
  return { x: p.x + d.x, y: p.y + d.y, z: p.z + d.z };
}

export function releaseStores(stores: Stores, flight: FlightState, ground: Ground) {
  if (stores.next || !stores.remaining || stores.hit || stores.home || flight.carrier || flight.onGround) return;
  const index = stations.length - stores.remaining;
  const shot = releaseBomb(stores.rounds[index], flight, ground, atStation(flight, index));
  if (!shot.bomb) return;
  stores.rounds[index] = shot;
  stores.remaining--;
  // Game timing. One press releases all remaining stations in ripple mode.
  if (stores.ripple && stores.remaining) stores.next = Math.round(0.2 / SIMULATION_STEP_SECONDS);
}

export function stepStores(stores: Stores, flight: FlightState, ground: Ground) {
  for (let i = 0; i < stations.length - stores.remaining; i++) {
    if (!stores.rounds[i].bomb) continue;
    const round = stepStrikeMission(stores.rounds[i], ground, SIMULATION_STEP_SECONDS);
    stores.rounds[i] = round;
    if (round.phase === "hit") stores.hit = true;
    if (round.missDistanceMetres !== null) stores.bestMiss = Math.min(stores.bestMiss, round.missDistanceMetres);
  }
  if (flight.onGround || stores.hit || stores.home) stores.next = 0;
  if (stores.next && --stores.next === 0) releaseStores(stores, flight, ground);
  if (stores.hit || (!stores.remaining && !stores.rounds.some((round) => round.bomb))) stores.home = true;
}

export function strikeGuide(stores: Stores, flight: FlightState, ground: Ground) {
  const falling = stores.rounds.filter((round) => round.bomb).length;
  const impact =
    stores.remaining && !stores.home && !stores.next && !flight.onGround
      ? predictedBombImpact(flight, ground, atStation(flight, stations.length - stores.remaining))
      : null;
  const aim = targetAfter(impact?.time ?? 0);
  const origin = impact ?? flight.positionNed;
  const north = aim.north - origin.x,
    east = aim.east - origin.y;
  const h = flight.headingRadians;
  const range = Math.hypot(
    flight.positionNed.x - STRIKE_TARGET.northMetres,
    flight.positionNed.y - STRIKE_TARGET.eastMetres,
  );
  return {
    falling,
    impact,
    range,
    along: north * Math.cos(h) + east * Math.sin(h),
    across: east * Math.cos(h) - north * Math.sin(h),
    onTarget: !!impact && Math.hypot(north, east) <= STRIKE_TARGET.radiusMetres,
  };
}
export type StrikeGuide = ReturnType<typeof strikeGuide>;
