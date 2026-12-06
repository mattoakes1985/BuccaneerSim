import type { FlightState, Vec3 } from "./simulation";

/** Target vessel in the Moray Firth; coordinates are north/east in the flight-model frame. */
export const STRIKE_TARGET = Object.freeze({ northMetres: 4_500, eastMetres: 1_000, radiusMetres: 55 });
const gravity = 9.80665;
const bombReleaseOffsetDownMetres = 1.2;

export interface StrikeMissionState {
  phase: "ready" | "falling" | "hit" | "miss";
  bomb: { positionNed: Vec3; velocityNed: Vec3 } | null;
  impactNed: Vec3 | null;
  missDistanceMetres: number | null;
}

export const createStrikeMission = (): StrikeMissionState => ({ phase: "ready", bomb: null, impactNed: null, missDistanceMetres: null });

const horizontalDistance = (point: Vec3): number => Math.hypot(point.x - STRIKE_TARGET.northMetres, point.y - STRIKE_TARGET.eastMetres);

/** Predicts an unpowered, drag-free impact on the same heightfield used by flight collision. */
export function predictedBombImpact(flight: FlightState, groundHeight: (north: number, east: number) => number): Vec3 | null {
  const origin = { ...flight.positionNed, z: flight.positionNed.z + bombReleaseOffsetDownMetres };
  if (origin.z >= -groundHeight(origin.x, origin.y)) return null;
  let groundDown = -groundHeight(STRIKE_TARGET.northMetres, STRIKE_TARGET.eastMetres);
  let time = 0;
  for (let iteration = 0; iteration < 3; iteration += 1) {
    const discriminant = flight.velocityNed.z ** 2 + 2 * gravity * (groundDown - origin.z);
    if (discriminant < 0) return null;
    time = (-flight.velocityNed.z + Math.sqrt(discriminant)) / gravity;
    if (time <= 0 || time > 60) return null;
    groundDown = -groundHeight(origin.x + flight.velocityNed.x * time, origin.y + flight.velocityNed.y * time);
  }
  return { x: origin.x + flight.velocityNed.x * time, y: origin.y + flight.velocityNed.y * time, z: groundDown };
}

export function releaseCueMetres(flight: FlightState, groundHeight: (north: number, east: number) => number): number | null {
  const impact = predictedBombImpact(flight, groundHeight);
  return impact ? horizontalDistance(impact) : null;
}

export function releaseBomb(mission: StrikeMissionState, flight: FlightState, groundHeight: (north: number, east: number) => number): StrikeMissionState {
  if (mission.phase !== "ready" || flight.onGround || !predictedBombImpact(flight, groundHeight)) return mission;
  return {
    phase: "falling",
    bomb: {
      positionNed: { ...flight.positionNed, z: flight.positionNed.z + bombReleaseOffsetDownMetres },
      velocityNed: { ...flight.velocityNed },
    },
    impactNed: null,
    missDistanceMetres: null,
  };
}

export function stepStrikeMission(mission: StrikeMissionState, groundHeight: (north: number, east: number) => number, seconds: number): StrikeMissionState {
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
    const missDistanceMetres = horizontalDistance(impactNed);
    return { phase: missDistanceMetres <= STRIKE_TARGET.radiusMetres ? "hit" : "miss", bomb: null, impactNed, missDistanceMetres };
  }
  return { ...mission, bomb: { positionNed, velocityNed } };
}
