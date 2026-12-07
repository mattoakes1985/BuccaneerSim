import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_TUNING, createTracker, eulerYxz, poseFromMatrix, recentre, relativePose, relativeRotation, stepOneEuro, createOneEuro,
  updateWithPose, updateWithoutFace, createSmoother, stepSmoother, ZERO_POSE, type RawPose,
} from "./headTracking.ts";

// These are characterisation and synthetic-input tests: they show the maths is self-consistent.
// They cannot show that the signs match a real webcam.
const ry = (a: number): number[] => [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)];
const rx = (a: number): number[] => [1, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a)];
const mul = (a: number[], b: number[]): number[] => { const o = new Array(9).fill(0); for (let r = 0; r < 3; r += 1) for (let c = 0; c < 3; c += 1) for (let k = 0; k < 3; k += 1) o[r * 3 + c] += a[r * 3 + k] * b[k * 3 + c]; return o; };
const pose = (rotation: number[], x = 0, y = 0, z = -50, time = 0): RawPose => ({ rotation, x, y, z, time });
const I = ry(0);

test("a matrix is read column-major and a zero distance is rejected", () => {
  const m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 3, 4, -50, 1];
  const p = poseFromMatrix(m, 1)!;
  assert.deepEqual([p.x, p.y, p.z, p.time], [3, 4, -50, 1]);
  assert.equal(poseFromMatrix([...m.slice(0, 14), 0, 1], 0), null);
  assert.equal(poseFromMatrix(m.slice(0, 15), 0), null);
  assert.equal(poseFromMatrix([...m.slice(0, 12), Number.NaN, 4, -50, 1], 0), null);
});

test("euler extraction inverts the build order", () => {
  const e = eulerYxz(mul(ry(0.4), rx(-0.2)));
  assert.ok(Math.abs(e.yaw - 0.4) < 1e-9 && Math.abs(e.pitch + 0.2) < 1e-9 && Math.abs(e.roll) < 1e-9);
});

test("relative rotation is zero at neutral and recovers a turn made from a tilted start", () => {
  const start = mul(ry(0.3), rx(0.25));
  const none = eulerYxz(relativeRotation(start, start));
  assert.ok(Math.abs(none.yaw) + Math.abs(none.pitch) + Math.abs(none.roll) < 1e-9);
  // Turning 0.2 rad about the head's own vertical axis, starting from a tilted pose.
  const turned = mul(start, ry(0.2));
  assert.ok(Math.abs(eulerYxz(relativeRotation(start, turned)).yaw - 0.2) < 1e-9);
});

test("turning right in the image-left sense gives positive game yaw; looking up gives positive pitch", () => {
  const n = pose(I);
  assert.ok(relativePose(n, pose(ry(-0.3)), 0).yaw > 0.29);
  assert.ok(relativePose(n, pose(rx(-0.3)), 0).pitch > 0.29);
});

test("translation is a ratio of camera distance, so tracker units do not matter", () => {
  const a = relativePose(pose(I, 0, 0, -50), pose(I, -5, 0, -50), 0);
  const b = relativePose(pose(I, 0, 0, -500), pose(I, -50, 0, -500), 0);
  assert.ok(Math.abs(a.right - b.right) < 1e-12 && a.right > 0.09);
  assert.ok(relativePose(pose(I, 0, 0, -50), pose(I, 0, 0, -40), 0).forward > 0);
});

test("pivot compensation takes the swing of a head turn out of the sideways shift", () => {
  const n = pose(I, 0, 0, -50);
  const yaw = -0.4, swing = 0.17 * Math.sin(yaw);
  const swung = pose(ry(yaw), swing * 50, 0, -50);
  assert.ok(Math.abs(relativePose(n, swung, 0.17).right) < 1e-9);
  assert.ok(Math.abs(relativePose(n, swung, 0).right) > 0.05);
});

test("deadzone: small movements around neutral give exactly nothing", () => {
  const t = createTracker();
  updateWithPose(t, pose(I, 0, 0, -50, 0), DEFAULT_TUNING);
  const out = updateWithPose(t, pose(ry(0.01), 0.2, 0, -50, 0.05), DEFAULT_TUNING);
  assert.equal(out.yaw, 0);
  assert.equal(out.right, 0);
});

test("output is clamped to the limits however far the head goes, and sensitivity scales it", () => {
  const t = createTracker();
  updateWithPose(t, pose(I, 0, 0, -50, 0), DEFAULT_TUNING);
  let out = t.output;
  for (let i = 1; i <= 120; i += 1) out = updateWithPose(t, pose(ry(-1.5), -40, 30, -15, i / 30), DEFAULT_TUNING);
  assert.ok(out.yaw <= DEFAULT_TUNING.maxYaw + 1e-9 && out.yaw > DEFAULT_TUNING.maxYaw - 0.05);
  assert.ok(out.right <= DEFAULT_TUNING.maxRight + 1e-9);
  assert.ok(out.forward <= DEFAULT_TUNING.maxForward + 1e-9);
  const soft = createTracker(), hard = createTracker();
  for (const [tr, s] of [[soft, 0.5], [hard, 1]] as const) {
    updateWithPose(tr, pose(I, 0, 0, -50, 0), DEFAULT_TUNING, s);
    for (let i = 1; i <= 60; i += 1) updateWithPose(tr, pose(ry(-0.2), 0, 0, -50, i / 30), DEFAULT_TUNING, s);
  }
  assert.ok(soft.output.yaw < hard.output.yaw);
});

test("smoothing is time aware: the same motion sampled at 30 and 60 Hz ends in nearly the same place", () => {
  const run = (hz: number): number => {
    const f = createOneEuro(); let v = 0;
    for (let i = 0; i <= hz; i += 1) v = stepOneEuro(f, i / hz < 0.5 ? 0 : 1, i / hz, 1.2, 6);
    return v;
  };
  assert.ok(Math.abs(run(30) - run(60)) < 0.12);
});

test("smoothing steadies jitter at rest but still follows a real move", () => {
  const f = createOneEuro(); let worst = 0;
  for (let i = 0; i < 90; i += 1) { const v = stepOneEuro(f, (i % 2 ? 1 : -1) * 0.01, i / 30, 1.2, 6); if (i > 10) worst = Math.max(worst, Math.abs(v)); }
  assert.ok(worst < 0.006);
  let v = 0;
  for (let i = 0; i < 30; i += 1) v = stepOneEuro(f, 0.5, 3 + i / 30, 1.2, 6);
  assert.ok(v > 0.45);
});

test("face loss holds, then eases to neutral, and the next face does not jump", () => {
  const t = createTracker();
  updateWithPose(t, pose(I, 0, 0, -50, 0), DEFAULT_TUNING);
  for (let i = 1; i <= 30; i += 1) updateWithPose(t, pose(ry(-0.3), 0, 0, -50, i / 30), DEFAULT_TUNING);
  const held = t.output.yaw;
  assert.ok(held > 0.3);
  assert.equal(updateWithoutFace(t, 1.2, 1 / 60, DEFAULT_TUNING).yaw, held);
  let now = 1.0 + DEFAULT_TUNING.holdSeconds + 0.01;
  for (let i = 0; i < 180; i += 1) { now += 1 / 60; updateWithoutFace(t, now, 1 / 60, DEFAULT_TUNING); }
  assert.ok(Math.abs(t.output.yaw) < 0.01 && t.lost);
  const back = updateWithPose(t, pose(ry(-0.3), 0, 0, -50, now + 0.1), DEFAULT_TUNING);
  assert.ok(back.yaw < held * 0.5, "the view fades back in instead of snapping to the old pose");
});

test("recentre makes the present pose the new zero", () => {
  const t = createTracker();
  updateWithPose(t, pose(I, 0, 0, -50, 0), DEFAULT_TUNING);
  const turned = pose(ry(-0.5), 0, 0, -50, 1);
  recentre(t, turned);
  assert.equal(updateWithPose(t, { ...turned, time: 1.05 }, DEFAULT_TUNING).yaw, 0);
});

test("sensitivity does not change how much jitter gets through, only the scale", () => {
  const run = (sens: number): number => {
    const t = createTracker(); updateWithPose(t, pose(I, 0, 0, -50, 0), DEFAULT_TUNING, sens);
    let worst = 0;
    for (let i = 1; i <= 150; i += 1) {
      const out = updateWithPose(t, pose(ry(-0.3 + (i % 2 ? 0.02 : -0.02)), 0, 0, -50, i / 30), DEFAULT_TUNING, sens);
      if (i > 60) worst = Math.max(worst, Math.abs(out.yaw / (DEFAULT_TUNING.yawGain * sens) - 0.3));
    }
    return worst;
  };
  assert.ok(Math.abs(run(0.5) - run(2)) < 0.004, `${run(0.5)} vs ${run(2)}`);
});

test("the frame smoother turns 30 Hz steps into movement every frame, without overshoot, and settles on the target", () => {
  const m = createSmoother(); const target = { ...ZERO_POSE, yaw: 1 };
  let previous = 0, peak = 0, changes = 0;
  for (let i = 0; i < 120; i += 1) {
    const v = stepSmoother(m, target, 1 / 120, 16).yaw;
    if (v !== previous) changes += 1; peak = Math.max(peak, v); previous = v;
  }
  assert.ok(changes > 100 && peak <= 1.0001 && Math.abs(previous - 1) < 0.01);
});
