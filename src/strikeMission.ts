import type { FlightState, Vec3 } from "./simulation";

import type { ShipMotion, StrikeId } from "./fleet.ts";

export const hitRadius = 55;
/** How far a long hull reaches ahead and astern of the hit circle, metres. The cruiser is 210 m long, and Ark Royal about 290 m here. */
const reach = (id: StrikeId) => id === "sverdlov-1" ? 50 : id === "ark-drill" ? 90 : 0;
type Target = { id: StrikeId; motion: ShipMotion };
/** Where a point is from the ship's middle, in metres ahead and to the right. */
export function fromShip({ motion }: Target, north: number, east: number) {
  const n = north - motion.north, e = east - motion.east, s = Math.sin(motion.heading), c = Math.cos(motion.heading);
  return { ahead: n * c + e * s, right: e * c - n * s };
}
/** Distance from the ship, measured along her length for a long hull. */
export function missDistance(ship: Target, north: number, east: number): number {
  const { ahead, right } = fromShip(ship, north, east);
  return Math.hypot(Math.max(0, Math.abs(ahead) - reach(ship.id)), right);
}
/** Half her length as far as hits go, metres. */
export const halfLength = (id: StrikeId) => reach(id) + hitRadius;
const gravity = 9.80665;
const bombReleaseOffsetDownMetres = 1.2;

export interface StrikeMissionState {
  hitId?: StrikeId;
  phase: "ready" | "falling" | "hit" | "miss";
  bomb: { positionNed: Vec3; velocityNed: Vec3 } | null;
  impactNed: Vec3 | null;
  missDistanceMetres: number | null;
}

export const createStrikeMission = (): StrikeMissionState => ({ phase: "ready", bomb: null, impactNed: null, missDistanceMetres: null });

/** Predicts an unpowered, drag-free impact on the same heightfield used by flight collision. */
export function predictedBombImpact(flight: FlightState, groundHeight: (north: number, east: number) => number, origin: Vec3 = { ...flight.positionNed, z: flight.positionNed.z + bombReleaseOffsetDownMetres }): (Vec3 & { time: number }) | null {
  if (origin.z >= -groundHeight(origin.x, origin.y)) return null;
  let groundDown = 0;
  let time = 0;
  for (let iteration = 0; iteration < 3; iteration += 1) {
    const discriminant = flight.velocityNed.z ** 2 + 2 * gravity * (groundDown - origin.z);
    if (discriminant < 0) return null;
    time = (-flight.velocityNed.z + Math.sqrt(discriminant)) / gravity;
    if (time <= 0 || time > 60) return null;
    groundDown = -groundHeight(origin.x + flight.velocityNed.x * time, origin.y + flight.velocityNed.y * time);
  }
  return { x: origin.x + flight.velocityNed.x * time, y: origin.y + flight.velocityNed.y * time, z: groundDown, time };
}

export function releaseBomb(mission: StrikeMissionState, flight: FlightState, groundHeight: (north: number, east: number) => number, origin?: Vec3): StrikeMissionState {
  if (mission.phase !== "ready" || flight.onGround || !predictedBombImpact(flight, groundHeight, origin)) return mission;
  return {
    phase: "falling",
    bomb: {
      positionNed: origin ?? { ...flight.positionNed, z: flight.positionNed.z + bombReleaseOffsetDownMetres },
      velocityNed: { ...flight.velocityNed },
    },
    impactNed: null,
    missDistanceMetres: null,
  };
}

export function stepStrikeMission(mission: StrikeMissionState, groundHeight: (north: number, east: number) => number, seconds: number, targets: readonly Target[]): StrikeMissionState {
  if (!mission.bomb || mission.phase !== "falling") return mission;
  const velocityNed = { ...mission.bomb.velocityNed, z: mission.bomb.velocityNed.z + gravity * seconds };
  const positionNed = {
    x: mission.bomb.positionNed.x + velocityNed.x * seconds,
    y: mission.bomb.positionNed.y + velocityNed.y * seconds,
    z: mission.bomb.positionNed.z + velocityNed.z * seconds,
  };
  const groundDown = -groundHeight(positionNed.x, positionNed.y);
  if (positionNed.z >= groundDown) {
    const impactNed = { ...positionNed, z: groundDown };
    // Resolve against the actual fleet at impact, independent of the current NAV selection.
    let missDistanceMetres = Infinity;
    let hitId: StrikeId | undefined;
    for (const target of targets) {
      const distance = missDistance(target, impactNed.x, impactNed.y);
      if (distance >= missDistanceMetres) continue;
      missDistanceMetres = distance;
      if (distance <= hitRadius) hitId = target.id;
    }
    return { phase: hitId ? "hit" : "miss", hitId, bomb: null, impactNed, missDistanceMetres };
  }
  return { ...mission, bomb: { positionNed, velocityNed } };
}
