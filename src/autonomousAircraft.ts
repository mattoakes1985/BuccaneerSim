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
  /** Radians. When set, the aircraft rolls into turns and its turning rate follows from bank and speed. */
  maxBank?: number;
  /** Undercarriage position: 0 stowed, 1 down. */
  gear?: number;
  /** Shot down and gliding into the sea. */
  down?: boolean;
  /** Present on aircraft that fly complete sorties; stepped by aiSortie.ts instead of the waypoint route. */
  sortie?: Sortie;
}
/** Handling of banking waypoint aircraft: provisional, chosen for a large, slow-rolling type. */
const GRAVITY = 9.81, BANK_PER_TURN = 2, ROLL_RATE = 0.06, PITCH_RATE = 0.01;
const clamp = (x: number, limit: number) => Math.max(-limit, Math.min(limit, x));
const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));

/** Close enough, or beside a banking aircraft and inside its turning circle, where it would circle for ever. */
function reached(state: AutonomousAircraft, target: AirWaypoint): boolean {
  const n = target.north - state.north, e = target.east - state.east, distance = Math.hypot(n, e);
  if (distance < 1500 || state.maxBank === undefined) return distance < 1500;
  const radius = state.speed ** 2 / (GRAVITY * Math.tan(state.maxBank));
  return distance < 1.3 * radius && Math.abs(wrap(Math.atan2(e, n) - state.heading)) > 75 * Math.PI / 180;
}

/** Under some control to the last: a long, shallow glide with a slight turn. Provisional. */
const DITCH_SINK = 14, DITCH_SPEED = 80, DITCH_BANK = 0.12;
function ditch(state: AutonomousAircraft, dt: number): void {
  state.speed += clamp(DITCH_SPEED - state.speed, dt);
  state.altitude -= DITCH_SINK * dt;
  state.bank = Math.min(DITCH_BANK, (state.bank ?? 0) + 0.02 * dt);
  state.pitch = Math.max(-0.08, (state.pitch ?? 0) - PITCH_RATE * dt);
  state.heading = wrap(state.heading + GRAVITY * Math.tan(state.bank) / state.speed * dt);
  state.north += Math.cos(state.heading) * state.speed * dt;
  state.east += Math.sin(state.heading) * state.speed * dt;
}

export function stepAutonomousAircraft(state: AutonomousAircraft, dt: number): void {
  if (!Number.isFinite(dt) || dt <= 0) return;
  if (state.down) { ditch(state, dt); return; }
  if (!state.route.length) return;
  let target = state.route[state.waypoint];
  if (reached(state, target)) {
    state.waypoint = (state.waypoint + 1) % state.route.length;
    target = state.route[state.waypoint];
  }
  const desired = Math.atan2(target.east - state.east, target.north - state.north);
  const turn = wrap(desired - state.heading);
  if (state.maxBank === undefined) state.heading = wrap(state.heading + clamp(turn, 0.06 * dt));
  else {
    const bank = state.bank ?? 0, wanted = clamp(turn * BANK_PER_TURN, state.maxBank);
    state.bank = bank + clamp(wanted - bank, ROLL_RATE * dt);
    state.heading = wrap(state.heading + GRAVITY * Math.tan(state.bank) / state.speed * dt);
    const climb = clamp((target.altitude - state.altitude) / 10, 12) / state.speed, pitch = state.pitch ?? 0;
    state.pitch = pitch + clamp(climb - pitch, PITCH_RATE * dt);
  }
  state.speed += clamp(target.speed - state.speed, (state.maxBank === undefined ? 3 : 0.5) * dt);
  // A banking aircraft climbs and descends the way its nose points, so height never jerks.
  state.altitude += state.maxBank === undefined ? clamp(target.altitude - state.altitude, 12 * dt) : (state.pitch ?? 0) * state.speed * dt;
  state.north += Math.cos(state.heading) * state.speed * dt;
  state.east += Math.sin(state.heading) * state.speed * dt;
}
