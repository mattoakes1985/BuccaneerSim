import type { AIFlightPhase } from "./aiAircraftConfiguration.ts";
import type { Sortie } from "./aiSortie.ts";
/** Simplified airborne AI, not a player flight model. Metres, seconds, radians; heading clockwise from north. */
export interface AirWaypoint { north: number; east: number; altitude: number; speed: number; }
export interface AutonomousAircraft {
  aircraftId: string;
  /** Existing airborne routes default to patrol until lifecycle scheduling is implemented. */
  phase?: AIFlightPhase;
  north: number; east: number; altitude: number; heading: number; speed: number;
  route: readonly AirWaypoint[];
  waypoint: number;
  /** Nose-up and right-wing-down attitude. Absent on simple waypoint aircraft. */
  pitch?: number; bank?: number;
  /** Undercarriage position: 0 stowed, 1 down. */
  gear?: number;
  /** Present on aircraft that fly complete sorties; stepped by aiSortie.ts instead of the waypoint route. */
  sortie?: Sortie;
}
const clamp = (x: number, limit: number) => Math.max(-limit, Math.min(limit, x));
const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));

export function stepAutonomousAircraft(state: AutonomousAircraft, dt: number): void {
  if (!Number.isFinite(dt) || dt <= 0 || !state.route.length) return;
  let target = state.route[state.waypoint];
  if (Math.hypot(target.north - state.north, target.east - state.east) < 1500) {
    state.waypoint = (state.waypoint + 1) % state.route.length;
    target = state.route[state.waypoint];
  }
  const desired = Math.atan2(target.east - state.east, target.north - state.north);
  state.heading = wrap(state.heading + clamp(wrap(desired - state.heading), 0.06 * dt));
  state.speed += clamp(target.speed - state.speed, 3 * dt);
  state.altitude += clamp(target.altitude - state.altitude, 12 * dt);
  state.north += Math.cos(state.heading) * state.speed * dt;
  state.east += Math.sin(state.heading) * state.speed * dt;
}
