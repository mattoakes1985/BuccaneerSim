import assert from "node:assert/strict";
import test from "node:test";
import { createHead, stepHead, type HeadInput, type HeadState } from "./headMotion.ts";

const level: HeadInput = { rollRate: 0, pitchRate: 0, yawRate: 0, rollRadians: 0, loadFactor: 1, speedMps: 200, angleOfAttackRadians: 0.05, onGround: false };
const run = (input: HeadInput, seconds: number, head: HeadState = createHead()): HeadState => {
  for (let t = 0; t < seconds; t += 1 / 60) head = stepHead(head, input, 1 / 60);
  return head;
};

test("the head is still in level flight", () => {
  const head = run(level, 2);
  for (const part of [head.right, head.up, head.forward, head.yaw, head.pitch, head.roll]) assert.ok(Math.abs(part.value) < 1e-9);
});

test("g pushes the head down and it recovers, and extremes stay within limits", () => {
  const pulling = run({ ...level, loadFactor: 4 }, 2);
  assert.ok(pulling.up.value < -0.01 && pulling.up.value > -0.025);
  assert.ok(Math.abs(run(level, 3, pulling).up.value) < 0.002);
  const wild = run({ ...level, loadFactor: 12, rollRate: 6, pitchRate: 4 }, 2);
  assert.ok(Math.abs(wild.up.value) <= 0.027 && Math.abs(wild.roll.value) <= 0.1 && Math.abs(wild.pitch.value) <= 0.032);
});

test("a long frame does not make the springs blow up", () => {
  const head = stepHead(createHead(), { ...level, loadFactor: 6 }, 5);
  assert.ok(Number.isFinite(head.up.value) && Math.abs(head.up.value) < 0.1);
});
