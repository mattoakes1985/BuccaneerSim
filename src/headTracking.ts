/**
 * Head tracking maths: turns raw face poses from a webcam into a calibrated, smoothed head pose
 * that the pilot camera can add to its mouse look and head springs. No camera or browser code here.
 *
 * Conventions. Raw poses are MediaPipe facial transformation matrices (4x4, column-major, camera
 * space: x right in the image, y up, z towards the viewer, face looking at the camera is roughly
 * the identity). Output angles are radians, positive yaw looks right, positive pitch looks up,
 * positive roll tips the head to the right shoulder. Output offsets are cockpit metres, positive
 * right, up and forward. The sign mapping from camera space is derived on paper and has not been
 * checked against a real camera: the SIGNS constants are the one place to correct it.
 */
export type Matrix4 = ArrayLike<number>;

export interface RawPose {
  /** Row-major 3x3 rotation of the face in camera space. */
  rotation: number[];
  /** Translation in whatever units the tracker uses: only ratios are used. */
  x: number; y: number; z: number;
  /** Seconds, from a monotonic clock. */
  time: number;
}

export interface TrackedPose { yaw: number; pitch: number; roll: number; right: number; up: number; forward: number }

export const ZERO_POSE: TrackedPose = { yaw: 0, pitch: 0, roll: 0, right: 0, up: 0, forward: 0 };

/** How the camera axes map onto the game's. Flip a sign here if a real camera shows an axis reversed. */
export const SIGNS = { yaw: -1, pitch: -1, roll: 1, right: -1, up: 1, forward: 1 } as const;

export interface TrackingTuning {
  /** Look gain: the view turns this many times as far as the head, so the head can stay roughly facing the screen. */
  yawGain: number; pitchGain: number; rollGain: number;
  /** Cockpit metres of eye movement for a head shift equal to the face's distance from the camera. */
  lateralGain: number; verticalGain: number; depthGain: number;
  /** Rotation (radians) and translation (ratio) ignored around the neutral pose. */
  rotationDeadzone: number; translationDeadzone: number;
  /** Distance from the face to the neck pivot as a fraction of camera distance, used to take rotation out of translation. */
  pivot: number;
  /** Output limits. */
  maxYaw: number; maxPitchUp: number; maxPitchDown: number; maxRoll: number;
  maxRight: number; maxUp: number; maxDown: number; maxForward: number; maxBack: number;
  /** One-euro filter settings: lower cutoff steadies the head at rest, higher beta cuts lag in fast moves. */
  minCutoffHz: number; beta: number;
  /** Seconds to hold the last pose when the face is lost, then the time constant of the ease back to neutral. */
  holdSeconds: number; easeSeconds: number;
  /** Seconds over which the view fades from neutral to the real head pose when a lost face returns. */
  easeInSeconds: number;
}

/** Gains are tuned by feel, not measured. `sensitivity` scales all of them together. */
export const DEFAULT_TUNING: TrackingTuning = {
  yawGain: 2.0, pitchGain: 1.6, rollGain: 0,
  lateralGain: 0.35, verticalGain: 0.3, depthGain: 0.3,
  rotationDeadzone: 0.025, translationDeadzone: 0.012,
  pivot: 0.17,
  maxYaw: 2.4, maxPitchUp: 0.9, maxPitchDown: 0.6, maxRoll: 0.3,
  maxRight: 0.11, maxUp: 0.07, maxDown: 0.05, maxForward: 0.1, maxBack: 0.06,
  minCutoffHz: 0.9, beta: 2.5,
  holdSeconds: 0.4, easeSeconds: 0.5, easeInSeconds: 0.5,
};

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** Reads the rotation and translation out of a column-major 4x4 matrix. */
export function poseFromMatrix(m: Matrix4, time: number): RawPose | null {
  if (m.length < 16) return null;
  for (let i = 0; i < 16; i += 1) if (!Number.isFinite(m[i])) return null;
  const rotation = [m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10]];
  // Remove any scale in the matrix so that only the turn remains.
  for (let c = 0; c < 3; c += 1) {
    const l = Math.hypot(rotation[c], rotation[3 + c], rotation[6 + c]) || 1;
    rotation[c] /= l; rotation[3 + c] /= l; rotation[6 + c] /= l;
  }
  if (Math.abs(m[14]) < 1e-6) return null;
  return { rotation, x: m[12], y: m[13], z: m[14], time };
}

/** Relative turn from `neutral` to `now`, as a rotation in the neutral head's own frame (not a subtraction of angles). */
export function relativeRotation(neutral: number[], now: number[]): number[] {
  const out: number[] = new Array(9).fill(0);
  for (let r = 0; r < 3; r += 1) for (let c = 0; c < 3; c += 1) {
    let sum = 0;
    for (let k = 0; k < 3; k += 1) sum += neutral[k * 3 + r] * now[k * 3 + c];
    out[r * 3 + c] = sum;
  }
  return out;
}

/** Yaw, pitch and roll of a rotation built as Ry(yaw) * Rx(pitch) * Rz(roll). */
export function eulerYxz(r: number[]): { yaw: number; pitch: number; roll: number } {
  return { yaw: Math.atan2(r[2], r[8]), pitch: Math.asin(clamp(-r[5], -1, 1)), roll: Math.atan2(r[3], r[4]) };
}

const deadzone = (v: number, zone: number): number => { const m = Math.abs(v) - zone; return m > 0 ? Math.sign(v) * m : 0; };

/** One-euro filter: steady at rest, quick to follow, and correct at any frame rate because it uses real time. */
export interface OneEuro { value: number; slope: number; time: number; ready: boolean }
export const createOneEuro = (): OneEuro => ({ value: 0, slope: 0, time: 0, ready: false });
const alpha = (cutoff: number, dt: number): number => { const tau = 1 / (2 * Math.PI * cutoff); return 1 / (1 + tau / dt); };
export function stepOneEuro(f: OneEuro, input: number, time: number, minCutoff: number, beta: number): number {
  if (!f.ready) { f.value = input; f.slope = 0; f.time = time; f.ready = true; return input; }
  const dt = Math.max(time - f.time, 1e-3);
  f.time = time;
  const slope = (input - f.value) / dt;
  f.slope += alpha(1, dt) * (slope - f.slope);
  const cutoff = minCutoff + beta * Math.abs(f.slope);
  f.value += alpha(cutoff, dt) * (input - f.value);
  return f.value;
}

export interface Tracker {
  neutral: RawPose | null;
  filters: Record<keyof TrackedPose, OneEuro>;
  output: TrackedPose;
  /** Time of the last face seen, or NaN before the first. */
  lastSeen: number;
  lost: boolean;
  /** When the face came back after being lost; output fades in from neutral over `easeInSeconds`. */
  returnedAt: number;
}

export function createTracker(): Tracker {
  return {
    neutral: null, output: { ...ZERO_POSE }, lastSeen: Number.NaN, lost: false, returnedAt: Number.NaN,
    filters: { yaw: createOneEuro(), pitch: createOneEuro(), roll: createOneEuro(), right: createOneEuro(), up: createOneEuro(), forward: createOneEuro() },
  };
}

/** Makes the present pose the neutral one. Filters restart so there is no jump. */
export function recentre(t: Tracker, pose: RawPose | null): void {
  t.neutral = pose;
  for (const key of Object.keys(t.filters) as Array<keyof TrackedPose>) t.filters[key] = createOneEuro();
  t.output = { ...ZERO_POSE };
  t.returnedAt = Number.NaN;
}

/** The unfiltered, ungained head pose relative to neutral, in game axes (radians, and camera-distance ratios). */
export function relativePose(neutral: RawPose, now: RawPose, pivot: number): TrackedPose {
  const e = eulerYxz(relativeRotation(neutral.rotation, now.rotation));
  const distance = Math.abs(neutral.z);
  // Turning the head swings the face about the neck, which looks like a shift; take that part out.
  const swingX = pivot * Math.sin(e.yaw), swingY = pivot * Math.sin(e.pitch);
  return {
    yaw: SIGNS.yaw * e.yaw, pitch: SIGNS.pitch * e.pitch, roll: SIGNS.roll * e.roll,
    right: SIGNS.right * ((now.x - neutral.x) / distance - swingX),
    up: SIGNS.up * ((now.y - neutral.y) / distance - swingY),
    forward: SIGNS.forward * Math.log(Math.abs(neutral.z) / Math.max(Math.abs(now.z), 1e-6)),
  };
}

/** Feeds one face pose. The first one after a recentre becomes the neutral pose. */
export function updateWithPose(t: Tracker, pose: RawPose, tuning: TrackingTuning, sensitivity = 1): TrackedPose {
  if (t.lost) t.returnedAt = pose.time;
  t.lastSeen = pose.time; t.lost = false;
  if (!t.neutral) recentre(t, pose);
  const raw = relativePose(t.neutral!, pose, tuning.pivot);
  // Smooth the head's own movement first, in radians and distance ratios, so the filter behaves the same at any sensitivity.
  // (Filtering after the gain made fast moves look faster to the filter, which opened it up and let more jitter through.)
  const f = t.filters, c = tuning.minCutoffHz, b = tuning.beta;
  const rel: TrackedPose = {
    yaw: stepOneEuro(f.yaw, raw.yaw, pose.time, c, b), pitch: stepOneEuro(f.pitch, raw.pitch, pose.time, c, b),
    roll: stepOneEuro(f.roll, raw.roll, pose.time, c, b), right: stepOneEuro(f.right, raw.right, pose.time, c, b),
    up: stepOneEuro(f.up, raw.up, pose.time, c, b), forward: stepOneEuro(f.forward, raw.forward, pose.time, c, b),
  };
  const s = clamp(sensitivity, 0.2, 2.5);
  const rz = tuning.rotationDeadzone, tz = tuning.translationDeadzone;
  const filtered: TrackedPose = {
    yaw: clamp(deadzone(rel.yaw, rz) * tuning.yawGain * s, -tuning.maxYaw, tuning.maxYaw),
    pitch: clamp(deadzone(rel.pitch, rz) * tuning.pitchGain * s, -tuning.maxPitchDown, tuning.maxPitchUp),
    roll: clamp(deadzone(rel.roll, rz) * tuning.rollGain * s, -tuning.maxRoll, tuning.maxRoll),
    right: clamp(deadzone(rel.right, tz) * tuning.lateralGain * s, -tuning.maxRight, tuning.maxRight),
    up: clamp(deadzone(rel.up, tz) * tuning.verticalGain * s, -tuning.maxDown, tuning.maxUp),
    forward: clamp(deadzone(rel.forward, tz) * tuning.depthGain * s, -tuning.maxBack, tuning.maxForward),
  };
  const fade = Number.isNaN(t.returnedAt) ? 1 : clamp((pose.time - t.returnedAt) / tuning.easeInSeconds, 0, 1);
  const m = fade * fade * (3 - 2 * fade);
  t.output = { yaw: filtered.yaw * m, pitch: filtered.pitch * m, roll: filtered.roll * m, right: filtered.right * m, up: filtered.up * m, forward: filtered.forward * m };
  return t.output;
}

/** Called every rendered frame with no new face: holds, then eases the output back to neutral. */
export function updateWithoutFace(t: Tracker, now: number, seconds: number, tuning: TrackingTuning): TrackedPose {
  if (Number.isNaN(t.lastSeen)) return t.output;
  const missing = now - t.lastSeen;
  if (missing < tuning.holdSeconds) return t.output;
  t.lost = true;
  const keep = Math.exp(-Math.max(seconds, 0) / tuning.easeSeconds);
  const o = t.output;
  t.output = { yaw: o.yaw * keep, pitch: o.pitch * keep, roll: o.roll * keep, right: o.right * keep, up: o.up * keep, forward: o.forward * keep };
  return t.output;
}

/** Critically damped follower, stepped every rendered frame: turns the tracker's 20-30 Hz updates into smooth motion at any frame rate. */
export interface Smoother { value: TrackedPose; velocity: TrackedPose }
export const createSmoother = (): Smoother => ({ value: { ...ZERO_POSE }, velocity: { ...ZERO_POSE } });
export function stepSmoother(m: Smoother, target: TrackedPose, seconds: number, omega: number): TrackedPose {
  const dt = clamp(seconds, 0, 0.1);
  const x = omega * dt, decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  for (const key of Object.keys(ZERO_POSE) as Array<keyof TrackedPose>) {
    const change = m.value[key] - target[key];
    const temp = (m.velocity[key] + omega * change) * dt;
    m.velocity[key] = (m.velocity[key] - omega * temp) * decay;
    m.value[key] = target[key] + (change + temp) * decay;
  }
  return m.value;
}
