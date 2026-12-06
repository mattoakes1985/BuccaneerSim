import assert from "node:assert/strict";
import test from "node:test";
import { createChaseState, stepChaseCamera, type ChaseTarget } from "./chaseCamera.ts";

const level: ChaseTarget = { position: { x: 0, y: 500, z: 0 }, forward: { x: 0, y: 0, z: 1 }, up: { x: 0, y: 1, z: 0 }, speedMps: 200, loadFactor: 1 };
const run = (target: ChaseTarget, seconds: number, from = createChaseState(level)) => {
  let state = from;
  let view = stepChaseCamera(state, target, 0).view;
  for (let t = 0; t < seconds; t += 1 / 60) ({ state, view } = stepChaseCamera(state, target, 1 / 60));
  return { state, view };
};

test("sits behind and above in steady flight", () => {
  const { view } = run(level, 2);
  assert.ok(Math.abs(view.position.z + 24) < 0.1 && Math.abs(view.position.y - 505) < 0.1);
});

test("lags a sudden roll, then catches up", () => {
  const banked = { ...level, up: { x: 1, y: 0, z: 0 } };
  const early = run(banked, 0.2).view;
  assert.ok(early.up.x > 0.1 && early.up.x < 0.7);
  assert.ok(run(banked, 5).view.up.x > 0.99);
});

test("never goes below the ground given to it", () => {
  const climbing = { ...level, position: { x: 0, y: 2, z: 0 }, forward: { x: 0, y: 1, z: 0 }, up: { x: 0, y: 0, z: -1 } };
  assert.ok(stepChaseCamera(createChaseState(climbing), climbing, 0.016, 0).view.position.y >= 1.5);
});
