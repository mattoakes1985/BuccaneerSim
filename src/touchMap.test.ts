import assert from "node:assert/strict";
import test from "node:test";
import { stickDemand, throttleRate, STICK_RADIUS } from "./touchMap.ts";

test("thumb down pulls the nose up and thumb right banks right, up to full travel", () => {
  assert.deepEqual(stickDemand(0, STICK_RADIUS), { pitch: 1, roll: 0 });
  assert.deepEqual(stickDemand(STICK_RADIUS * 3, 0), { pitch: 0, roll: 1 });
  assert.ok(stickDemand(0, -STICK_RADIUS).pitch === -1);
});

test("a resting thumb does nothing and half travel is gentle", () => {
  assert.deepEqual(stickDemand(3, -3), { pitch: 0, roll: 0 });
  const half = stickDemand(STICK_RADIUS / 2, 0).roll;
  assert.ok(half > 0.2 && half < 0.4);
});

test("throttle drives towards the lever and stops there", () => {
  assert.equal(throttleRate(1, 0.2), 1);
  assert.equal(throttleRate(0, 0.9), -1);
  assert.equal(throttleRate(0.5, 0.5), 0);
});
