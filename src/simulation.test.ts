import assert from "node:assert/strict";
import test from "node:test";
import { advanceFixedStep, createFlightState, stepFlight, type FlightControls, type FlightState } from "./simulation.ts";

const controls: FlightControls = { pitch: 0.16, roll: -0.24, yaw: 0.08, throttle: 0.22 };

function simulateWithFrameCadence(frameSeconds: number, frameCount: number): FlightState {
  let state = createFlightState();
  let remainder = 0;
  for (let frame = 0; frame < frameCount; frame += 1) {
    const advanced = advanceFixedStep(state, controls, remainder, frameSeconds);
    state = advanced.state;
    remainder = advanced.remainingSeconds;
  }
  return state;
}

function closeTo(actual: number, expected: number, tolerance = 1e-8): void {
  assert.ok(Math.abs(actual - expected) <= tolerance, `expected ${actual} to equal ${expected} within ${tolerance}`);
}

test("force-driven state matches for 60 Hz and 120 Hz presentation", () => {
  const sixty = simulateWithFrameCadence(1 / 60, 480);
  const oneTwenty = simulateWithFrameCadence(1 / 120, 960);
  closeTo(sixty.position.x, oneTwenty.position.x);
  closeTo(sixty.position.y, oneTwenty.position.y);
  closeTo(sixty.position.z, oneTwenty.position.z);
  closeTo(sixty.airspeedKnots, oneTwenty.airspeedKnots);
  closeTo(sixty.headingRadians, oneTwenty.headingRadians);
});

test("power and pitch produce an observable climb response", () => {
  let state = createFlightState();
  const initialAltitude = state.position.y;
  for (let tick = 0; tick < 720; tick += 1) state = stepFlight(state, { pitch: 0.32, roll: 0, yaw: 0, throttle: 0.55 });
  assert.ok(state.position.y > initialAltitude + 8, "pitch and power should climb");
  assert.ok(state.loadFactor > 0.2 && state.loadFactor < 4);
});

test("high power adds speed in near-level flight", () => {
  let state = createFlightState();
  const initialSpeed = state.airspeedKnots;
  for (let tick = 0; tick < 720; tick += 1) state = stepFlight(state, { pitch: 0, roll: 0, yaw: 0, throttle: 0.7 });
  assert.ok(state.airspeedKnots > initialSpeed, "power should add energy when not converted into climb");
});

test("released keyboard pitch and roll return towards a flyable trim", () => {
  let state = createFlightState();
  for (let tick = 0; tick < 72; tick += 1) state = stepFlight(state, { pitch: 1, roll: 1, yaw: 0, throttle: 0 });
  const commandedPitch = Math.abs(state.pitchRadians);
  const commandedRoll = Math.abs(state.rollRadians);
  for (let tick = 0; tick < 480; tick += 1) state = stepFlight(state, { pitch: 0, roll: 0, yaw: 0, throttle: 0 });
  assert.ok(Math.abs(state.pitchRadians - 0.022) < commandedPitch, "released pitch should move back toward trim");
  assert.ok(Math.abs(state.rollRadians) < commandedRoll, "released roll should move back toward wings-level");
  assert.equal(state.onGround, false, "a short control tap should not force an immediate crash");
});

test("flat runway contact prevents ground penetration", () => {
  const state = { ...createFlightState(), position: { x: 0, y: 2.45, z: 0 }, velocity: { x: 45, y: -22, z: 0 } };
  const result = stepFlight(state, { pitch: 0, roll: 0, yaw: 0, throttle: -1 });
  assert.ok(result.position.y >= 2.5);
  assert.equal(result.onGround, true);
});
