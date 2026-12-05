import assert from "node:assert/strict";
import test from "node:test";
import {
  advanceFixedStep,
  createFlightState,
  flightPresentation,
  stepFlight,
  type FlightControls,
  type FlightState,
} from "./simulation.ts";

const manoeuvreControls: FlightControls = { pitch: 0.16, roll: -0.24, yaw: 0.08, throttle: 0.22 };
const neutral: FlightControls = { pitch: 0, roll: 0, yaw: 0, throttle: 0 };

function closeTo(actual: number, expected: number, tolerance = 1e-8): void {
  assert.ok(Math.abs(actual - expected) <= tolerance, `expected ${actual} to equal ${expected} within ${tolerance}`);
}

function simulateWithFrameCadence(frameSeconds: number, frameCount: number): FlightState {
  let state = createFlightState();
  let remainder = 0;
  for (let frame = 0; frame < frameCount; frame += 1) {
    const advanced = advanceFixedStep(state, manoeuvreControls, remainder, frameSeconds);
    state = advanced.state;
    remainder = advanced.remainingSeconds;
  }
  return state;
}

function tick(state: FlightState, controls: FlightControls, count: number): FlightState {
  let next = state;
  for (let index = 0; index < count; index += 1) next = stepFlight(next, controls);
  return next;
}

test("six-degree-of-freedom state is deterministic across 60 and 120 Hz presentation", () => {
  const sixty = simulateWithFrameCadence(1 / 60, 480);
  const oneTwenty = simulateWithFrameCadence(1 / 120, 960);
  closeTo(sixty.positionNed.x, oneTwenty.positionNed.x);
  closeTo(sixty.positionNed.y, oneTwenty.positionNed.y);
  closeTo(sixty.positionNed.z, oneTwenty.positionNed.z);
  closeTo(sixty.airspeedKnots, oneTwenty.airspeedKnots);
  closeTo(sixty.indicatedAirspeedKnots, oneTwenty.indicatedAirspeedKnots);
  closeTo(sixty.headingRadians, oneTwenty.headingRadians);
  closeTo(sixty.orientation.w, oneTwenty.orientation.w);
});

test("ideal indicated airspeed equals true speed near sea level and falls with air density", () => {
  const seaLevel = stepFlight({ ...createFlightState(), positionNed: { x: 0, y: 0, z: -2.48 } }, neutral);
  const highAltitude = stepFlight({ ...createFlightState(), positionNed: { x: 0, y: 0, z: -6_000 } }, neutral);
  closeTo(seaLevel.indicatedAirspeedKnots, seaLevel.airspeedKnots, 0.1);
  assert.ok(highAltitude.indicatedAirspeedKnots < highAltitude.airspeedKnots * 0.75);
  assert.ok(highAltitude.indicatedAirspeedKnots > highAltitude.airspeedKnots * 0.55);
  assert.ok(Math.abs(highAltitude.airspeedKnots - seaLevel.airspeedKnots) < 0.1);
});

test("pitch input commands an elevator and pitch moment, then the released surface centres without auto-levelling", () => {
  const initial = createFlightState();
  const firstTick = stepFlight(initial, { ...neutral, pitch: 0.55 });
  assert.ok(firstTick.loadFactor < 1.15, "elevator deflection must not create a full-wing lift jump before angle of attack changes");
  const held = tick(initial, { ...neutral, pitch: 0.55 }, 60);
  assert.ok(held.elevator > 0.5, "stick aft should move the elevator");
  assert.ok(held.angularVelocityBody.y > 0.12, "elevator should create a nose-up pitch rate");
  assert.ok(held.pitchRadians > 0.035, "the airframe should actually pitch up");

  const released = tick(held, neutral, 120);
  assert.ok(Math.abs(released.elevator) < 0.01, "releasing a key should centre the surface");
  assert.ok(released.pitchRadians > 0.07, "releasing a key must not select a wings-level/pitch-trim target");
});

test("pitch trim persists an elevator-neutral offset after its keys are released", () => {
  const trimmed = tick(createFlightState(), { ...neutral, pitchTrim: 1 }, 120);
  assert.ok(trimmed.pitchTrim > 0.17, "nose-up trim should accumulate as a persistent control setting");

  const released = tick(trimmed, neutral, 120);
  closeTo(released.pitchTrim, trimmed.pitchTrim, 1e-8);
  assert.ok(released.elevator > 0.16, "centred stick should retain the selected trim offset");
  assert.ok(released.pitchRadians > trimmed.pitchRadians, "trim must work through the airframe, not a displayed attitude target");
});

test("roll input produces a body roll and neutral controls retain the bank instead of injecting an auto-level command", () => {
  const held = tick(createFlightState(), { ...neutral, roll: 1 }, 240);
  assert.ok(held.aileron > 0.98);
  assert.ok(held.rollRadians > 0.18, "right aileron should bank the aircraft right");

  const released = tick(held, neutral, 120);
  assert.ok(Math.abs(released.aileron) < 0.001, "neutral input centres the aileron");
  assert.ok(released.rollRadians > 0.18, "the FDM, not an attitude target, owns the resulting bank");
});

test("rudder generates yaw rate and sideslip through the aerodynamic model", () => {
  const state = tick(createFlightState(), { ...neutral, yaw: 1 }, 120);
  assert.ok(state.rudder > 0.99);
  assert.ok(state.angularVelocityBody.z > 0.15, "right rudder should produce right yaw rate");
  assert.ok(state.headingRadians > 0.1, "yaw must change heading through rigid-body motion");
  assert.ok(state.sideslipRadians < -0.08, "the turn must create measurable aerodynamic sideslip");
});

test("digital pitch, roll and yaw holds retain a recoverable relative authority", () => {
  const baseline = tick(createFlightState(), neutral, 1_200);
  assert.ok(Math.abs(baseline.rollRadians) < 0.02, "hands-off flight must not develop a surprise bank");
  assert.ok(baseline.airspeedKnots > 210, "hands-off flight must retain usable energy over ten seconds");

  const pitchHeld = tick(createFlightState(), { ...neutral, pitch: 1 }, 60);
  const pitchReleased = tick(pitchHeld, neutral, 240);
  assert.ok(pitchReleased.pitchRadians > 0.08 && pitchReleased.pitchRadians < 0.18, "a half-second pitch pulse should be visible but recoverable");
  assert.ok(pitchReleased.altitudeMeters > 160, "a pitch pulse should have a readable vertical consequence");
  assert.ok(Math.abs(pitchReleased.elevator) < 0.01, "the pitch surface should centre after the pulse");

  const rollHeld = tick(createFlightState(), { ...neutral, roll: 1 }, 120);
  const rollReleased = tick(rollHeld, neutral, 240);
  assert.ok(rollReleased.rollRadians > 0.25, "aileron should establish a useful keyboard bank");
  assert.ok(rollReleased.headingRadians > 0.035, "bank should produce an observable turn consequence");

  const yawHeld = tick(createFlightState(), { ...neutral, yaw: 1 }, 120);
  assert.ok(yawHeld.headingRadians > 0.08, "rudder should provide an alignment/yaw response");
  assert.ok(Math.abs(yawHeld.sideslipRadians) > 0.06 && Math.abs(yawHeld.sideslipRadians) < 0.14, "rudder sideslip should be visible without being excessive");
  assert.ok(Math.abs(yawHeld.rollRadians) < rollHeld.rollRadians * 0.35, "rudder must not replace aileron as the main bank command");
});

test("throttle is a latched command with engine spool before speed changes", () => {
  const initial = createFlightState();
  const commanded = tick(initial, { ...neutral, throttle: 1 }, 240);
  assert.ok(commanded.throttle > initial.throttle + 0.65, "the lever should retain an increased setting");
  assert.ok(commanded.engineSpool < commanded.throttle, "engine response must lag the lever");

  const accelerated = tick(commanded, neutral, 960);
  assert.ok(accelerated.engineSpool > commanded.engineSpool + 0.1, "the engine should continue spooling after the key is released");
  closeTo(accelerated.engineSpool, commanded.throttle, 0.002);
  assert.ok(accelerated.airspeedKnots > initial.airspeedKnots + 35, "power should add kinetic energy without an airspeed target");
});

test("the lift curve falls beyond its peak rather than allowing unbounded high-alpha lift", () => {
  const nearPeak = stepFlight({ ...createFlightState(), velocityNed: { x: 90, y: 0, z: 28 } }, neutral);
  const stalled = stepFlight({ ...createFlightState(), velocityNed: { x: 80, y: 0, z: 46 } }, neutral);
  assert.ok(nearPeak.angleOfAttackRadians > 0.28 && nearPeak.angleOfAttackRadians < 0.34);
  assert.ok(stalled.angleOfAttackRadians > 0.48);
  assert.ok(stalled.loadFactor < nearPeak.loadFactor * 0.65, "post-peak lift should reduce at high angle of attack");
});

test("three-point gear contact prevents runway penetration", () => {
  const touchdown = stepFlight({
    ...createFlightState(),
    positionNed: { x: 0, y: 0, z: -2.45 },
    velocityNed: { x: 45, y: 0, z: 12 },
  }, { ...neutral, throttle: -1 });
  assert.equal(touchdown.onGround, true);
  assert.ok(touchdown.positionNed.z <= -2.35, "gear contact should keep the aircraft CG above the runway plane");
  assert.ok(touchdown.velocityNed.z <= 0, "ground correction must remove downward penetration velocity");
});

test("runway start can accelerate and lift off through power and elevator", () => {
  let state = createFlightState("runway");
  assert.equal(state.onGround, true);
  assert.equal(state.throttle, 0);
  closeTo(state.heightAboveGroundMeters, 2.48);
  closeTo(createFlightState("runway", -4.75).heightAboveGroundMeters, 2.48);
  for (let index = 0; index < 1_680; index += 1) {
    state = stepFlight(state, {
      ...neutral,
      throttle: 1,
      pitch: state.airspeedKnots > 135 ? 0.28 : 0,
    });
  }
  assert.equal(state.onGround, false, "lift must remove the aircraft from its wheel contacts");
  assert.ok(state.heightAboveGroundMeters > 5, "a power-on rotation should clear the runway plane with a positive climb");
  assert.ok(state.airspeedKnots > 145, "take-off energy must come from thrust rather than a target-speed animation");
});

test("presentation derives its transform from the same authoritative orientation and NED position", () => {
  const state = tick(createFlightState(), { ...neutral, roll: 0.6, pitch: 0.2 }, 90);
  const presentation = flightPresentation(state);
  closeTo(presentation.position.x, state.positionNed.y);
  closeTo(presentation.position.y, -state.positionNed.z);
  closeTo(presentation.position.z, state.positionNed.x);
  closeTo(Math.hypot(presentation.forward.x, presentation.forward.y, presentation.forward.z), 1, 1e-6);
  closeTo(Math.hypot(presentation.up.x, presentation.up.y, presentation.up.z), 1, 1e-6);
});
