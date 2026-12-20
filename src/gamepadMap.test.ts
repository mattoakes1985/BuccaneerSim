import assert from "node:assert/strict";
import test from "node:test";
import { bindButton, emptyProfile, movedAxis, padDemands, parseProfile, pressedEdges, standardProfile, PAD_ACTIONS } from "./gamepadMap.ts";

const pad = (axes: number[], pressed: Record<number, number> = {}) => ({
  axes,
  buttons: Array.from({ length: 18 }, (_, i) => ({ pressed: (pressed[i] ?? 0) > 0.5, value: pressed[i] ?? 0 })),
});
const std = standardProfile();

test("cross and circle move the throttle, L2/R2 are rudder, the right stick looks (up looks up)", () => {
  assert.equal(padDemands(pad([0, 0, 0, 0], { 0: 1 }), std).throttleRate, 1);
  assert.equal(padDemands(pad([0, 0, 0, 0], { 1: 1 }), std).throttleRate, -1);
  assert.equal(padDemands(pad([0, 0, 0, 0], { 7: 1 }), std).yaw, 1);
  assert.equal(padDemands(pad([0, 0, 0, 0], { 6: 0.5 }), std).yaw, -0.5);
  assert.equal(padDemands(pad([0, 0, 0, 0], { 6: 1, 7: 1 }), std).yaw, 0);
  const look = padDemands(pad([0, 0, 1, -1]), std);
  assert.deepEqual([look.lookYaw, look.lookPitch], [1, 1]);
  assert.equal(padDemands(pad([0, 0, 1, 0]), std).roll, 0);
});

test("stick back raises the nose, right banks right; invert flips pitch only", () => {
  const d = padDemands(pad([0, 1, 0, 0]), std);
  assert.equal(d.pitch, 1);
  assert.equal(d.roll, 0);
  assert.equal(padDemands(pad([1, 0, 0, 0]), std).roll, 1);
  assert.equal(padDemands(pad([0, 1, 0, 0]), std, true).pitch, -1);
});

test("a resting or slightly worn stick does nothing; half travel is gentle", () => {
  const d = padDemands(pad([0.05, -0.06, 0.04, 0]), std);
  assert.deepEqual([d.pitch, d.roll, d.yaw], [0, 0, 0]);
  const half = padDemands(pad([0.5, 0, 0, 0]), std).roll;
  assert.ok(half > 0.15 && half < 0.4);
});

test("an absolute throttle axis maps its travel to 0..1, and invert swaps the ends", () => {
  const hotas = { ...emptyProfile(), throttle: { kind: "axis" as const, index: 3, invert: false } };
  assert.equal(padDemands(pad([0, 0, 0, -1]), hotas).throttleTarget, 0);
  assert.equal(padDemands(pad([0, 0, 0, 1]), hotas).throttleTarget, 1);
  assert.equal(padDemands(pad([0, 0, 0, 0]), hotas).throttleTarget, 0.5);
  const flipped = { ...emptyProfile(), throttle: { kind: "axis" as const, index: 3, invert: true } };
  assert.equal(padDemands(pad([0, 0, 0, -1]), flipped).throttleTarget, 1);
});

test("axes missing from the device or unbound read as neutral, never NaN", () => {
  const p = { ...emptyProfile(), roll: { index: 9, invert: false }, throttle: { kind: "axis" as const, index: 9, invert: false } };
  const d = padDemands(pad([0, 0]), p);
  assert.equal(d.roll, 0);
  assert.equal(d.throttleTarget, undefined);
  assert.equal(d.pitch, 0);
});

test("binding picks the axis that moved most, ignoring jitter and the resting offset", () => {
  assert.equal(movedAxis([0, 0, -1, 0], [0.1, 0, 0.6, 0.05]), 2);
  assert.equal(movedAxis([0, 0], [0.2, 0.1]), undefined);
});

test("only new presses count as edges", () => {
  assert.deepEqual(pressedEdges([false, true, false], [true, true, false]), [0]);
});

test("binding a button steals it from its previous action", () => {
  const next = bindButton(std, "view", 3);
  assert.equal(next.buttons.view, 3);
  assert.equal(next.buttons.gear, null);
});

test("the default profile binds no button twice and covers every action", () => {
  const used = Object.values(std.buttons).filter(v => v !== null);
  assert.equal(new Set(used).size, used.length);
  for (const a of PAD_ACTIONS) assert.ok(a.id in std.buttons, a.id);
});

test("corrupt saved profiles are rejected, good ones round-trip", () => {
  assert.equal(parseProfile("{nope"), undefined);
  assert.equal(parseProfile('{"pitch":5,"roll":null,"yaw":null,"throttle":null,"buttons":{}}'), undefined);
  assert.deepEqual(parseProfile(JSON.stringify(std)), std);
});
