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

const cross = (a: Vec, b: Vec): Vec => ({
  x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x,
});
const vertical = { x: 0, y: 1, z: 0 };

/** Use the same continuously stepped suspension in every exterior view.
 * Keep most of the original mount angle, so a fast roll cannot swing the
 * profile camera all the way behind the aircraft. Distances in metres. */
export function exteriorView(mode: number, target: ChaseTarget, chase: ChaseState, ground: number, profileSide = 1) {
  const forward = approach(target.forward, chase.forward, .6);
  const above = approach(target.up, chase.up, .4);
  const right = unit(cross(above, forward), cross(target.up, target.forward));
  const up = cross(forward, right);
  const plan = mode === 3;
  const mount = mode === 2 ? add(scale(right, 25 * profileSide), add(up, scale(forward, -2)))
    : plan ? add(scale(vertical, 40), scale(forward, -12))
      : add(scale(forward, 34), scale(up, 4));

  // Let some of the displacement appear in the frame. A permanent lock
  // on the centre would hide nearly all heave in a head-on view.
  // Roll lag also displaces the lens sideways, most visible in plan and front.
  const sway = 1.25 * dot(target.up, right);
  const drift = add(scale(right, sway), add(scale(forward, -.65 * chase.surge), scale(up, -.9 * chase.sag)));
  const position = add(target.position, add(mount, drift));
  position.y = Math.max(position.y, ground + 1.5);
  const focus = add(target.position, scale(drift, .4));
  const direction = unit(add(focus, scale(position, -1)), scale(forward, -1));
  // Keep the nose pointing across the screen through a profile roll,
  // while still showing the flight path's pitch relative to the horizon.
  const profileUp = add(scale(up, Math.hypot(forward.x, forward.z)), scale(forward, forward.y));
  const level = plan ? forward : mode === 2 ? profileUp : vertical;
  const projected = add(level, scale(direction, -dot(level, direction)));
  // Look straight down a vertical flight path using the aircraft's lateral axis.
  const fallback = plan ? cross(direction, right) : up;
  return { position, direction, up: unit(projected, fallback) };
}

/** At the close chase distance a visitor one stand away can look toy-sized.
 * Back the lens away along the sightline and narrow its angle together.
 * Leave some extra room above the Buccaneer for a neighbouring fin. */
export function apronView(target: ChaseTarget, eye: Vec, fov: number, side: number, stands: readonly (readonly [number, number])[]) {
  if (!side || target.speedMps >= 16) return;
  const origin = target.position;
  let distance = Infinity;
  for (const [x, z] of stands) distance = Math.min(distance, Math.hypot(origin.x - x, origin.z - z));
  if (distance >= 100) return;
  const smooth = (x: number) => {
    const t = clamp(x, 0, 1);
    return t * t * (3 - 2 * t);
  };
  // Tuning values, in metres and m/s. Fade out before the takeoff roll.
  const weight = side * side * smooth((100 - distance) / 50) * smooth((16 - target.speedMps) / 12);
  const pull = 1 + 2.6 * weight;
  const offset = add(eye, scale(origin, -1));
  // See over the aircraft on the camera side of a narrow gap between stands.
  offset.y += Math.max(0, .32 * Math.hypot(offset.x, offset.z) - offset.y) * weight;
  const position = add(origin, scale(offset, pull));
  const focus = add(origin, scale(vertical, 2.7 * weight));
  return {
    position,
    direction: unit(add(focus, scale(position, -1)), target.forward),
    fov: 2 * Math.atan(Math.tan(fov / 2) * (1 + .22 * weight) / pull),
  };
}
