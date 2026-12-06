/**
 * A follow camera that flies behind the aircraft instead of being bolted to it: it takes a moment
 * to swing round and roll with a manoeuvre, drops back under acceleration and sags under g.
 * Pure geometry in render coordinates (x east, y up, z north).
 */
export interface Vec { x: number; y: number; z: number; }
export interface ChaseTarget { position: Vec; forward: Vec; up: Vec; speedMps: number; loadFactor: number; }
export interface ChaseState { forward: Vec; up: Vec; speed: number; surge: number; sag: number; }
export interface ChaseView { position: Vec; target: Vec; forward: Vec; up: Vec; }

/** Seconds to close about two thirds of a gap. */
export const SWING_SECONDS = 0.3;
export const ROLL_SECONDS = 0.55;
const DISTANCE = 24;
const HEIGHT = 5;

const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const scale = (a: Vec, k: number): Vec => ({ x: a.x * k, y: a.y * k, z: a.z * k });
const dot = (a: Vec, b: Vec): number => a.x * b.x + a.y * b.y + a.z * b.z;
const unit = (a: Vec, fallback: Vec): Vec => {
  const length = Math.hypot(a.x, a.y, a.z);
  return length > 1e-6 ? scale(a, 1 / length) : fallback;
};
const approach = (from: Vec, to: Vec, k: number): Vec => unit(add(scale(from, 1 - k), scale(to, k)), to);
const share = (seconds: number, constant: number): number => 1 - Math.exp(-seconds / constant);
const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(high, value));

export const createChaseState = (target: ChaseTarget): ChaseState =>
  ({ forward: target.forward, up: target.up, speed: target.speedMps, surge: 0, sag: 0 });

export function stepChaseCamera(state: ChaseState, target: ChaseTarget, seconds: number, ground = 0): { state: ChaseState; view: ChaseView } {
  const dt = clamp(seconds, 0, 0.1);
  const forward = approach(state.forward, target.forward, share(dt, SWING_SECONDS));
  const rolled = approach(state.up, target.up, share(dt, ROLL_SECONDS));
  const up = unit(add(rolled, scale(forward, -dot(rolled, forward))), target.up);
  const acceleration = dt > 0 ? (target.speedMps - state.speed) / dt : 0;
  const surge = state.surge + (clamp(acceleration * 0.45, -4, 4) - state.surge) * share(dt, 0.8);
  const sag = state.sag + (clamp((target.loadFactor - 1) * 0.55, -1.5, 3) - state.sag) * share(dt, 0.35);
  const position = add(add(target.position, scale(forward, -(DISTANCE + surge))), scale(up, HEIGHT - sag));
  position.y = Math.max(position.y, ground + 1.5);
  return {
    state: { forward, up, speed: target.speedMps, surge, sag },
    view: { position, target: add(add(target.position, scale(forward, 14)), scale(up, 1.2)), forward, up },
  };
}
