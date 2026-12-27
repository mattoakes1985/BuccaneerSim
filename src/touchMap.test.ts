import assert from "node:assert/strict";
import test from "node:test";
import { stickDemand, throttleRate, trimSwitch, STICK_RADIUS } from "./touchMap.ts";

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

test("a brief trim tap between renders gives a consistent pulse, and cancellation clears it", () => {
  for (const fps of [15, 30, 60, 120]) {
    const button = trimSwitch();
    button.press();
    button.release();
    let seconds = 0;
    for (let i = 0; i < fps; i++) seconds += button.read(1 / fps) / fps;
    assert.ok(Math.abs(seconds - .06) < 1e-8);
    button.press();
    for (let i = 0; i < fps; i++) assert.equal(button.read(1 / fps), 1);
    button.release();
    assert.equal(button.read(1 / fps), 0);
    button.press();
    button.cancel();
    assert.equal(button.read(1 / fps), 0);
  }
});
