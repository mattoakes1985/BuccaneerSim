import assert from "node:assert/strict";
import test from "node:test";
import { advanceFixedStep, createFlightState, type FlightControls, type FlightState } from "./simulation.ts";

const testControls: FlightControls = { pitch: 0.42, roll: -0.27, yaw: 0.15, throttle: 0.31 };

function simulateWithFrameCadence(frameSeconds: number, frameCount: number): FlightState {
  let state = createFlightState();
  let remainingSeconds = 0;
  for (let frame = 0; frame < frameCount; frame += 1) {
    const advanced = advanceFixedStep(state, testControls, remainingSeconds, frameSeconds);
    state = advanced.state;
    remainingSeconds = advanced.remainingSeconds;
  }
  return state;
}

function approximatelyEqual(actual: number, expected: number, tolerance = 1e-9): void {
  assert.ok(Math.abs(actual - expected) <= tolerance, `expected ${actual} to equal ${expected} within ${tolerance}`);
}

test("fixed-step state matches for 60 Hz and 120 Hz presentation", () => {
  const atSixtyHz = simulateWithFrameCadence(1 / 60, 480);
  const atOneTwentyHz = simulateWithFrameCadence(1 / 120, 960);

  approximatelyEqual(atSixtyHz.simulationTime, atOneTwentyHz.simulationTime);
  approximatelyEqual(atSixtyHz.position.x, atOneTwentyHz.position.x);
  approximatelyEqual(atSixtyHz.position.y, atOneTwentyHz.position.y);
  approximatelyEqual(atSixtyHz.position.z, atOneTwentyHz.position.z);
  approximatelyEqual(atSixtyHz.pitchRadians, atOneTwentyHz.pitchRadians);
  approximatelyEqual(atSixtyHz.rollRadians, atOneTwentyHz.rollRadians);
  approximatelyEqual(atSixtyHz.headingRadians, atOneTwentyHz.headingRadians);
  approximatelyEqual(atSixtyHz.airspeedKnots, atOneTwentyHz.airspeedKnots);
});

test("throttle input raises speed while neutral state remains bounded", () => {
  let state = createFlightState();
  for (let index = 0; index < 360; index += 1) state = advanceFixedStep(state, { ...testControls, throttle: 1 }, 0, 1 / 120).state;

  assert.ok(state.airspeedKnots > 238);
  assert.ok(state.throttle <= 1);
  assert.ok(state.position.y >= 4 && state.position.y <= 150);
});
