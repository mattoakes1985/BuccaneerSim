/**
 * Pure mapping for game controllers, kept free of the DOM so it can be tested. A profile says which axis or
 * button does what. Pads with the browser's "standard" layout (PS5 DualSense, Xbox) get a ready-made profile;
 * anything else (HOTAS, flight sticks, rudder pedals) is bound by the pilot and saved per device.
 */
import { shapeAxis } from "./touchMap.ts";

export interface PadSnapshot {
  axes: ReadonlyArray<number>;
  buttons: ReadonlyArray<{ pressed: boolean; value: number }>;
}

export interface AxisBinding { index: number; invert: boolean }
/** Throttle is either the R2/L2 triggers (a rate, so the lever stays put) or an absolute lever such as a HOTAS throttle. */
export type ThrottleBinding = { kind: "triggers"; up: number; down: number } | ({ kind: "axis" } & AxisBinding);

export interface PadProfile {
  pitch: AxisBinding | null;
  roll: AxisBinding | null;
  yaw: AxisBinding | null;
  throttle: ThrottleBinding | null;
  /** action id to button index */
  buttons: Record<string, number | null>;
}

export interface PadAction { id: string; label: string; code: string; mode: "tap" | "hold" | "long" }

export const PAD_ACTIONS: ReadonlyArray<PadAction> = [
  { id: "release", label: "Release bomb", code: "Space", mode: "tap" },
  { id: "airbrake", label: "Airbrake", code: "KeyX", mode: "tap" },
  { id: "gear", label: "Gear", code: "KeyG", mode: "tap" },
  { id: "blow", label: "Blow", code: "KeyB", mode: "tap" },
  { id: "view", label: "Change view", code: "KeyC", mode: "tap" },
  { id: "pause", label: "Pause", code: "KeyP", mode: "tap" },
  { id: "flapDown", label: "Flaps down", code: "KeyF", mode: "tap" },
  { id: "flapUp", label: "Flaps up", code: "KeyV", mode: "tap" },
  { id: "brake", label: "Wheel brake (hold)", code: "KeyW", mode: "hold" },
  { id: "trimDown", label: "Trim nose down (hold)", code: "BracketLeft", mode: "hold" },
  { id: "trimUp", label: "Trim nose up (hold)", code: "BracketRight", mode: "hold" },
  { id: "restartAir", label: "Restart airborne (hold 1 s)", code: "KeyR", mode: "long" },
  { id: "restartRunway", label: "Restart on runway (hold 1 s)", code: "KeyT", mode: "long" },
];
export const LONG_PRESS_SECONDS = 1;

/** DualSense / Xbox layout: axes 0/1 left stick, 2 right stick X; buttons 0 Cross 1 Circle 2 Square 3 Triangle 4 L1 5 R1 6 L2 7 R2 8 Create 9 Options 12-15 d-pad. */
export function standardProfile(): PadProfile {
  return {
    pitch: { index: 1, invert: false },
    roll: { index: 0, invert: false },
    yaw: { index: 2, invert: false },
    throttle: { kind: "triggers", up: 7, down: 6 },
    buttons: {
      release: 0, airbrake: 1, brake: 2, gear: 3, blow: 4, view: 5, pause: 9,
      flapDown: 12, flapUp: 13, trimDown: 14, trimUp: 15, restartAir: 8, restartRunway: 17,
    },
  };
}

export function emptyProfile(): PadProfile {
  return { pitch: null, roll: null, yaw: null, throttle: null, buttons: {} };
}

export const PAD_LEGEND = [
  "LEFT STICK  pitch / roll      RIGHT STICK  rudder",
  "R2 / L2  throttle   TRIANGLE  gear   CIRCLE  airbrake",
  "D-PAD ↑↓  flaps   ←→  trim   L1  blow   R1  view   SQUARE  brake",
  "CROSS  release   OPTIONS  pause   hold CREATE  restart   hold TOUCHPAD  runway   J  controller setup",
].join("\n");

const button = (pad: PadSnapshot, index: number): number => pad.buttons[index]?.value ?? 0;

/** One axis through the same dead zone and fine-centre curve as the phone stick. Unplugged or unbound axes read 0. */
export function axisDemand(pad: PadSnapshot, binding: AxisBinding | null): number {
  if (!binding) return 0;
  const raw = pad.axes[binding.index] ?? 0;
  return shapeAxis(binding.invert ? -raw : raw);
}

export interface PadDemands { pitch: number; roll: number; yaw: number; throttleRate: number; throttleTarget?: number }

/**
 * Flight demands. Pulling back raises the nose, like a flight stick. Triggers give a throttle rate; an absolute
 * throttle axis gives a target lever position (fully back = idle) for the caller to chase.
 */
export function padDemands(pad: PadSnapshot, profile: PadProfile, invertPitch = false): PadDemands {
  const pitch = axisDemand(pad, profile.pitch);
  const out: PadDemands = { pitch: invertPitch ? -pitch : pitch, roll: axisDemand(pad, profile.roll), yaw: axisDemand(pad, profile.yaw), throttleRate: 0 };
  const t = profile.throttle;
  if (t?.kind === "triggers") out.throttleRate = button(pad, t.up) - button(pad, t.down);
  else if (t) {
    const raw = pad.axes[t.index];
    if (raw !== undefined) out.throttleTarget = Math.min(1, Math.max(0, ((t.invert ? -raw : raw) + 1) / 2));
  }
  return out;
}

/** Indices that went from up to down between two samples. */
export function pressedEdges(previous: ReadonlyArray<boolean>, now: ReadonlyArray<boolean>): number[] {
  const edges: number[] = [];
  now.forEach((down, index) => { if (down && !previous[index]) edges.push(index); });
  return edges;
}

/** The axis that has moved furthest from where it rested when binding started, if any moved enough to mean it. */
export function movedAxis(baseline: ReadonlyArray<number>, now: ReadonlyArray<number>, threshold = 0.5): number | undefined {
  let best: number | undefined;
  let bestDelta = threshold;
  now.forEach((value, index) => {
    const delta = Math.abs(value - (baseline[index] ?? 0));
    if (delta > bestDelta) { best = index; bestDelta = delta; }
  });
  return best;
}

/** Binding a button takes it away from any other action, so one press never does two things. */
export function bindButton(profile: PadProfile, action: string, index: number): PadProfile {
  const buttons: Record<string, number | null> = {};
  for (const [id, bound] of Object.entries(profile.buttons)) buttons[id] = bound === index ? null : bound;
  buttons[action] = index;
  return { ...profile, buttons };
}

/** Saved profiles come from localStorage, so anything malformed falls back rather than breaking flight. */
export function parseProfile(text: string | null): PadProfile | undefined {
  if (!text) return undefined;
  try {
    const v = JSON.parse(text) as Partial<PadProfile>;
    const axisOk = (a: unknown): boolean => a === null || (typeof a === "object" && a !== null && Number.isInteger((a as AxisBinding).index) && typeof (a as AxisBinding).invert === "boolean");
    if (!v || typeof v !== "object" || !axisOk(v.pitch) || !axisOk(v.roll) || !axisOk(v.yaw) || typeof v.buttons !== "object" || v.buttons === null) return undefined;
    const t = v.throttle;
    if (t !== null && !(t && (t.kind === "triggers" ? Number.isInteger(t.up) && Number.isInteger(t.down) : t.kind === "axis" && axisOk(t)))) return undefined;
    return v as PadProfile;
  } catch { return undefined; }
}
