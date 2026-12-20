import assert from "node:assert/strict";
import test from "node:test";
import { apronView, createChaseState, exteriorView, stepChaseCamera, type ChaseTarget } from "./chaseCamera.ts";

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

test("profile, plan and front keep their trim framing, lag load and acceleration, then settle", () => {
  const loaded = { ...level, loadFactor: 4 };
  const pull = run(loaded, .5).state;
  const thrust = stepChaseCamera(pull, { ...loaded, speedMps: 201 }, .1).state;
  const settled = run(level, 8, thrust).state;
  const mounts = [{ x: 25, y: 501, z: -2 }, { x: 0, y: 540, z: -12 }, { x: 0, y: 504, z: 34 }];
  for (const [i, mount] of mounts.entries()) {
    const view = (state: typeof pull) => exteriorView(i + 2, level, state, 0);
    assert.deepEqual(view(createChaseState(level)).position, mount);
    assert.ok(view(pull).position.y < mount.y);
    assert.ok(view(thrust).position.z < mount.z);
    assert.deepEqual(view(stepChaseCamera(thrust, level, 0).state), view(thrust));
    assert.ok(Math.abs(view(settled).position.y - mount.y) < .001);
    assert.ok(Math.abs(view(settled).position.z - mount.z) < .001);
  }
});

test("profile keeps its screen orientation through knife-edge and respects the ground", () => {
  let state = createChaseState(level);
  let last = level.up;
  for (let frame = 1; frame <= 240; frame++) {
    const roll = frame * Math.PI / 120;
    const target = { ...level, up: { x: Math.sin(roll), y: Math.cos(roll), z: 0 } };
    state = stepChaseCamera(state, target, 1 / 60).state;
    const { up, direction } = exteriorView(2, target, state, 0);
    assert.ok(Math.hypot(up.x - last.x, up.y - last.y, up.z - last.z) < .1);
    assert.ok(Math.abs(up.x * direction.x + up.y * direction.y + up.z * direction.z) < 1e-6);
    last = up;
    for (const mode of [2, 3, 4]) assert.ok(exteriorView(mode, target, state, 498).position.y >= 499.5);
  }
});

test("roll moves the lens laterally in plan and front, then the mount catches up", () => {
  const banked = { ...level, up: { x: .6, y: .8, z: 0 } };
  for (const mode of [3, 4]) {
    const x = (t: number) => exteriorView(mode, banked, run(banked, t).state, 0).position.x;
    const trim = exteriorView(mode, banked, createChaseState(banked), 0).position.x;
    assert.ok(Math.abs(x(.1) - trim) > .1);
    assert.ok(Math.abs(x(6) - trim) < .001);
  }
});

test("a Nimrod on the next stand reads larger without altering aircraft dimensions", () => {
  const target = { ...level, speedMps: 0 };
  const eye = { x: 24, y: 513, z: 0 };
  const next = 29;
  const view = apronView(target, eye, .88, 1, [[-next, 0]])!;
  // Broadside projection of two parallel fuselage centrelines. The aircraft
  // lengths are sourced in docs/airfields.md. Framing limits are characterisation.
  const ratio = (x: number, y: number) => 38.6 / 19.3 * (x*x + y*y) / (x*(x+next) + y*y);
  assert.ok(ratio(eye.x, eye.y - 500) < 1.1);
  assert.ok(ratio(view.position.x, view.position.y - 500) > 1.5);
  const width = (x: number, y: number, fov: number) => 19.3 / (Math.hypot(x, y) * Math.tan(fov / 2));
  const relative = width(view.position.x, view.position.y - 500, view.fov) / width(eye.x, eye.y - 500, .88);
  assert.ok(relative > .8 && relative < 1);
});

test("apron framing fades with distance and speed and leaves the straight chase alone", () => {
  const eye = { x: 25, y: 501, z: -2 };
  const lens = (speedMps: number, metres: number, side = 1) =>
    apronView({ ...level, speedMps }, eye, .7, side, [[metres, 0]]);
  assert.equal(lens(0, 0, 0), undefined);
  assert.equal(lens(0, 100), undefined);
  assert.equal(lens(16, 0), undefined);
  assert.equal(apronView({ ...level, speedMps: 0 }, eye, .7, 1, []), undefined);
  assert.ok(lens(0, 30)!.fov < lens(10, 30)!.fov);
  assert.ok(lens(0, 30)!.fov < lens(0, 75)!.fov);
  assert.ok(Math.abs(lens(0, 99.99)!.fov - .7) < .00001);
  assert.ok(Math.abs(lens(15.99, 0)!.fov - .7) < .00001);
});
