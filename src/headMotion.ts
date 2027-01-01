/**
 * The pilot's head: sprung to the airframe, so it sags under g, is left behind by rolls and
 * pitching, leans into turns and shakes on the ground and near the stall. Offsets are metres and
 * radians relative to the seated eye. All gains are tuned by feel, not measured.
 */
export interface Spring { value: number; rate: number }
export interface HeadState {
  right: Spring; up: Spring; forward: Spring; yaw: Spring; pitch: Spring; roll: Spring;
  speedMps: number; time: number;
}
export interface HeadInput {
  rollRate: number; pitchRate: number; yawRate: number; rollRadians: number;
  loadFactor: number; speedMps: number; angleOfAttackRadians: number; onGround: boolean;
  /** Shaken by a shell bursting close by, 0 to 1. */
  jolt?: number;
}

const still = (): Spring => ({ value: 0, rate: 0 });
const clamp = (v: number, limit: number): number => Math.max(-limit, Math.min(limit, v));

export function createHead(): HeadState {
  return { right: still(), up: still(), forward: still(), yaw: still(), pitch: still(), roll: still(), speedMps: Number.NaN, time: 0 };
}

/** Critically damped-ish spring towards a target, integrated in small steps. */
function spring(s: Spring, target: number, stiffness: number, seconds: number): Spring {
  let { value, rate } = s;
  const damping = 1.5 * Math.sqrt(stiffness);
  for (let left = seconds; left > 0; left -= 1 / 120) {
    const step = Math.min(left, 1 / 120);
    rate += ((target - value) * stiffness - rate * damping) * step;
    value += rate * step;
  }
  return { value, rate };
}

export function stepHead(head: HeadState, input: HeadInput, seconds: number): HeadState {
  const dt = Math.min(Math.max(seconds, 0), 0.1);
  if (dt === 0) return head;
  const time = head.time + dt;
  const acceleration = Number.isNaN(head.speedMps) ? 0 : clamp((input.speedMps - head.speedMps) / dt, 12);
  // On the ground the wings carry little, so load factor says nothing about the seat.
  const g = input.onGround ? 0 : input.loadFactor - 1;
  const rolling = input.onGround ? Math.min(1, input.speedMps / 60) : 0;
  const buffet = input.onGround ? 0 : Math.max(0, Math.min(1, (input.angleOfAttackRadians - 0.22) / 0.12));
  const shake = (frequency: number): number => Math.sin(time * frequency) * Math.sin(time * frequency * 0.37 + 1.3);
  const next = {
    right: spring(head.right, clamp(-input.rollRate * 0.03 - input.yawRate * 0.05, 0.05), 60, dt),
    up: spring(head.up, clamp(-g * 0.006, 0.025), 90, dt),
    forward: spring(head.forward, clamp(-acceleration * 0.004, 0.045), 50, dt),
    // The pilot looks into the turn and towards where the nose is going.
    yaw: spring(head.yaw, clamp(Math.sin(input.rollRadians) * 0.07 + input.yawRate * 0.12, 0.12), 14, dt),
    pitch: spring(head.pitch, clamp(input.pitchRate * 0.07 - g * 0.004, 0.03), 30, dt),
    roll: spring(head.roll, clamp(-input.rollRate * 0.05, 0.08), 40, dt),
    speedMps: input.speedMps,
    time,
  };
  const amount = rolling * 0.0022 + buffet * 0.004 + (input.jolt ?? 0) * 0.012;
  if (amount > 0) {
    next.up.value += shake(71) * amount;
    next.right.value += shake(53) * amount * 0.6;
    if (input.jolt) next.pitch.value += shake(61) * input.jolt * 0.012;
  }
  return next;
}
