import assert from "node:assert/strict";
import test from "node:test";
// Threshold labels: SOURCED comes from a cited figure; CHARACTERISATION records how the
// model currently behaves, so a sourced correction may change it.
import { REFERENCE_CASES, runCase } from "../scripts/reference-cases.mjs";
import {
  CRUISE_MASS_KG,
  TAKEOFF_MASS_KG,
  advanceFixedStep,
  groundEffectRelief,
  levelTrim,
  selectConfiguration,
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
  let state = createFlightState("airborne", 0, { speedMps: 118 });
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
  const seaLevel = stepFlight({ ...createFlightState("airborne", 0, { speedMps: 118 }), positionNed: { x: 0, y: 0, z: -2.48 } }, neutral);
  const highAltitude = stepFlight({ ...createFlightState("airborne", 0, { speedMps: 118 }), positionNed: { x: 0, y: 0, z: -6_000 } }, neutral);
  closeTo(seaLevel.indicatedAirspeedKnots, seaLevel.airspeedKnots, 0.1);
  assert.ok(highAltitude.indicatedAirspeedKnots < highAltitude.airspeedKnots * 0.75);
  assert.ok(highAltitude.indicatedAirspeedKnots > highAltitude.airspeedKnots * 0.55);
  assert.ok(Math.abs(highAltitude.airspeedKnots - seaLevel.airspeedKnots) < 0.1);
});

test("pitch input moves the tailplane and pitches the airframe, with no auto-levelling on release", () => {
  // CHARACTERISATION
  const initial = createFlightState("airborne", 0, { speedMps: 118 });
  const firstTick = stepFlight(initial, { ...neutral, pitch: 0.55 });
  assert.ok(firstTick.loadFactor < 1.15, "tailplane deflection must not create a lift jump before angle of attack changes");
  const held = tick(initial, { ...neutral, pitch: 0.55 }, 60);
  assert.ok(held.elevator > initial.elevator + 0.2, "stick aft should move the tailplane");
  assert.ok(held.angularVelocityBody.y > 0.05, "the tailplane should create a nose-up pitch rate");
  const released = tick(held, neutral, 120);
  assert.ok(Math.abs(released.elevator - released.pitchTrim) < 0.01, "releasing the stick returns the tailplane to trim");
  assert.ok(released.pitchRadians > initial.pitchRadians + 0.03, "release must not select an attitude target");
});

test("pitch trim persists after its keys are released", () => {
  const initial = createFlightState("airborne", 0, { speedMps: 118 });
  const trimmed = tick(initial, { ...neutral, pitchTrim: 1 }, 120);
  assert.ok(trimmed.pitchTrim > initial.pitchTrim + 0.05);
  const released = tick(trimmed, neutral, 120);
  closeTo(released.pitchTrim, trimmed.pitchTrim);
  assert.ok(released.pitchRadians > initial.pitchRadians, "trim must work through the airframe");
});

test("roll input produces a body roll and neutral controls retain the bank instead of injecting an auto-level command", () => {
  const held = tick(createFlightState("airborne", 0, { speedMps: 118 }), { ...neutral, roll: 1 }, 240);
  assert.ok(held.aileron > 0.98);
  assert.ok(held.rollRadians > 0.18, "right aileron should bank the aircraft right");

  const released = tick(held, neutral, 120);
  assert.ok(Math.abs(released.aileron) < 0.001, "neutral input centres the aileron");
  assert.ok(released.rollRadians > 0.18, "the FDM, not an attitude target, owns the resulting bank");
});

test("rudder generates yaw rate and sideslip through the aerodynamic model", () => {
  const state = tick(createFlightState("airborne", 0, { speedMps: 118 }), { ...neutral, yaw: 1 }, 120);
  assert.ok(state.rudder > 0.99);
  assert.ok(state.angularVelocityBody.z > 0.15, "right rudder should produce right yaw rate");
  assert.ok(state.headingRadians > 0.1, "yaw must change heading through rigid-body motion");
  assert.ok(state.sideslipRadians < -0.08, "the turn must create measurable aerodynamic sideslip");
});

test("the air start is trimmed for hands-off level flight", () => {
  // CHARACTERISATION: trim solver and integrator agree.
  const initial = createFlightState("airborne", 0, { speedMps: 118 });
  assert.equal(initial.massKg, CRUISE_MASS_KG);
  const later = tick(initial, neutral, 3_600);
  closeTo(later.altitudeMeters, initial.altitudeMeters, 3);
  closeTo(later.indicatedAirspeedKnots, initial.indicatedAirspeedKnots, 3);
  closeTo(later.rollRadians, 0, 0.02);
});

test("throttle is a latched command with engine spool before speed changes", () => {
  // Start from a low lever so the spool lag is visible (the trimmed setting is higher since thrust became non-linear).
  const initial = { ...createFlightState("airborne", 0, { speedMps: 118 }), throttle: 0.15, engineSpool: 0.15 };
  const commanded = tick(initial, { ...neutral, throttle: 1 }, 240);
  assert.ok(commanded.throttle > Math.min(0.95, initial.throttle + 0.65), "the lever should retain an increased setting");
  assert.ok(commanded.engineSpool < commanded.throttle, "engine response must lag the lever");

  const accelerated = tick(commanded, neutral, 960);
  assert.ok(accelerated.engineSpool > commanded.engineSpool + 0.1, "the engine should continue spooling after the key is released");
  closeTo(accelerated.engineSpool, commanded.throttle, 0.002);
  assert.ok(accelerated.airspeedKnots > initial.airspeedKnots + 35, "power should add kinetic energy without an airspeed target");
});

test("the lift curve falls beyond its peak rather than allowing unbounded high-alpha lift", () => {
  const nearPeak = stepFlight({ ...createFlightState("airborne", 0, { speedMps: 118 }), velocityNed: { x: 90, y: 0, z: 28 } }, neutral);
  const stalled = stepFlight({ ...createFlightState("airborne", 0, { speedMps: 118 }), velocityNed: { x: 80, y: 0, z: 46 } }, neutral);
  assert.ok(nearPeak.angleOfAttackRadians > 0.28 && nearPeak.angleOfAttackRadians < 0.34);
  assert.ok(stalled.angleOfAttackRadians > 0.48);
  assert.ok(stalled.loadFactor < nearPeak.loadFactor * 0.65, "post-peak lift should reduce at high angle of attack");
});

test("the aircraft rests on its gear and a firm touchdown is absorbed", () => {
  const parked = tick(createFlightState("runway"), neutral, 600);
  assert.equal(parked.onGround, true);
  closeTo(parked.heightAboveGroundMeters, 2.48, 0.03);
  closeTo(parked.pitchRadians, 0, 0.01);

  let state = createFlightState("airborne", 0, { gearDown: true, flapSetting: 2, blow: true, massKg: 15_000, speedMps: 70, altitudeMetres: 2.6 });
  state = { ...state, velocityNed: { ...state.velocityNed, z: 3 } };
  for (let index = 0; index < 600; index += 1) {
    state = stepFlight(state, { ...neutral, throttle: -1, brakes: 1 });
    assert.ok(state.heightAboveGroundMeters > 1.9, "gear travel must keep the fuselage off the runway");
  }
  assert.equal(state.onGround, true);
});

test("brakes stop a rolling aircraft", () => {
  let state = createFlightState("runway");
  state = { ...state, velocityNed: { x: 60, y: 0, z: 0 } };
  state = tick(state, { ...neutral, brakes: 1 }, 3_000);
  assert.ok(state.airspeedKnots < 2);
});

test("roll keys steer on the ground without tipping the aircraft over, even while braking", () => {
  for (const speed of [8, 30, 68]) {
    let state = createFlightState("runway");
    state = { ...state, velocityNed: { x: Math.cos(state.headingRadians) * speed, y: Math.sin(state.headingRadians) * speed, z: 0 } };
    const start = state.headingRadians;
    for (let index = 0; index < 600; index += 1) {
      state = stepFlight(state, { ...neutral, roll: 1, yaw: 1, brakes: index > 300 ? 1 : 0 });
      assert.ok(Math.abs(state.rollRadians) < 0.15, `rolled ${state.rollRadians} at ${speed} m/s`);
    }
    assert.ok(Math.sin(state.headingRadians - start) > 0.05, "should turn right");
  }
});

test("the four manual take-off and approach cases are within 8 knots", () => {
  // SOURCED speeds (AP.4744B-AN, S.2); the 8 kt tolerance is this project's choice.
  for (const reference of REFERENCE_CASES) {
    const knots = runCase(reference);
    assert.ok(Math.abs(knots - reference.referenceKnots) <= 8, `${reference.id}: ${knots} against ${reference.referenceKnots}`);
  }
});

test("blow and flap lower the angle of attack needed at approach speed", () => {
  const speed = 140 * 0.514444;
  const alpha = (flapSetting: number, blow: boolean) => levelTrim(speed, 5, 14_969, { flapSetting, blow, gearDown: true }).angleOfAttackRadians;
  assert.ok(alpha(2, true) < alpha(2, false));
  assert.ok(alpha(2, false) < alpha(0, false));
});

test("configuration moves over time, and the gear cannot be raised on the ground", () => {
  const runway = createFlightState("runway");
  assert.equal(runway.massKg, TAKEOFF_MASS_KG);
  assert.equal(selectConfiguration(runway, { gearDown: false }).gearDown, true);
  const selected = selectConfiguration(createFlightState("airborne", 0, { speedMps: 118 }), { gearDown: true, flapSetting: 9, airbrake: true });
  assert.equal(selected.flapSetting, 4);
  const moving = tick(selected, neutral, 120);
  assert.ok(moving.gearPosition > 0 && moving.gearPosition < 1);
  assert.ok(moving.flapPosition > 0 && moving.flapPosition < 1);
  const clean = tick(createFlightState("airborne", 0, { speedMps: 118 }), neutral, 600);
  assert.ok(tick(selected, neutral, 600).airspeedKnots < clean.airspeedKnots - 10, "gear, flap and airbrake add drag");
});

test("runway start lifts off with full power and held back stick", () => {
  let state = createFlightState("runway");
  closeTo(state.heightAboveGroundMeters, 2.48);
  closeTo(createFlightState("runway", -4.75).heightAboveGroundMeters, 2.48);
  let liftoffKnots = 0;
  for (let index = 0; index < 3_600; index += 1) {
    state = stepFlight(state, { ...neutral, throttle: 1, pitch: state.indicatedAirspeedKnots > 140 ? 0.5 : 0 });
    if (!liftoffKnots && !state.onGround) liftoffKnots = state.indicatedAirspeedKnots;
  }
  assert.ok(liftoffKnots > 140 && liftoffKnots < 175, `lift-off at ${liftoffKnots}`);
  assert.ok(state.heightAboveGroundMeters > 20);
});

test("presentation derives its transform from the same authoritative orientation and NED position", () => {
  const state = tick(createFlightState("airborne", 0, { speedMps: 118 }), { ...neutral, roll: 0.6, pitch: 0.2 }, 90);
  const presentation = flightPresentation(state);
  closeTo(presentation.position.x, state.positionNed.y);
  closeTo(presentation.position.y, -state.positionNed.z);
  closeTo(presentation.position.z, state.positionNed.x);
  closeTo(Math.hypot(presentation.forward.x, presentation.forward.y, presentation.forward.z), 1, 1e-6);
  closeTo(Math.hypot(presentation.up.x, presentation.up.y, presentation.up.z), 1, 1e-6);
});

test("power mostly becomes speed, not climb (characterisation, PR handling)", () => {
  const initial = createFlightState();
  const after = tick(tick(initial, { ...neutral, throttle: 1 }, 120), neutral, 1800);
  assert.ok(after.airspeedKnots > initial.airspeedKnots + 30, "full power should add speed");
  assert.ok(-after.velocityNed.z * 196.85 < 2000, "a power step should not become a steep climb");
});

test("the lever's top end adds the most thrust: 60% is well short of full speed", () => {
  const sixty = levelTrim(0.5144 * 400, 150, 18_000, { flapSetting: 0, blow: false, gearDown: false }).throttle;
  assert.ok(sixty > 0.55, "400 kt should need more than 55% lever");
});

test("a small pitch correction still works after accelerating or slowing down", () => {
  // CHARACTERISATION of low-level handling, with no target pitch or altitude.
  const start = createFlightState("airborne", 0, { altitudeMetres: 300 });
  for (const power of [-1, 1]) {
    const changed = tick(start, { ...neutral, throttle: power }, 15 * 120);
    assert.ok((changed.airspeedKnots - start.airspeedKnots) * power > 30);
    assert.ok(Math.abs(changed.verticalSpeedMps) < 1);
    const push = tick(changed, { ...neutral, pitch: -.06 }, 60);
    const pull = tick(changed, { ...neutral, pitch: .06 }, 60);
    assert.ok(push.loadFactor < 1 && pull.loadFactor > 1);
    const correction = tick(changed, { ...neutral, pitch: -power * .06 }, 30);
    const after = tick(correction, neutral, 570);
    closeTo(after.trimReferenceMps, start.trimReferenceMps);
    closeTo(after.pitchTrim, start.pitchTrim);
    assert.ok(Math.abs(after.verticalSpeedMps) < 2);
    const trimmed = tick(changed, { ...neutral, pitchTrim: -power }, 12);
    closeTo(trimmed.trimReferenceMps, start.trimReferenceMps);
    assert.ok((trimmed.elevator - changed.elevator) * power < 0);
  }
});

test("throttle cannot change the stick command at a given speed", () => {
  const start = createFlightState();
  for (const pitch of [-1, -.06, 0, .06, 1]) {
    const low = stepFlight({ ...start, throttle: 0, engineSpool: 0 }, { ...neutral, pitch });
    const high = stepFlight({ ...start, throttle: 1, engineSpool: 1 }, { ...neutral, pitch });
    closeTo(low.elevator, high.elevator);
    closeTo(low.angularVelocityBody.y, high.angularVelocityBody.y);
  }
});

test("induced drag relief tapers to zero over one span", () => {
  // SOURCED generic reference points, FAA Airplane Flying Handbook chapter 6.
  const span = 13.41;
  closeTo(groundEffectRelief(.1 * span), .5);
  closeTo(groundEffectRelief(.25 * span), .25);
  closeTo(groundEffectRelief(span), 0);
  closeTo(groundEffectRelief(2 * span), 0);
  for (let i = 1; i <= 100; i++) {
    assert.ok(groundEffectRelief(i * span / 100) < groundEffectRelief((i-1) * span / 100));
  }
});

test("nearby terrain reduces drag and increases lift without stopping a descent", () => {
  // CHARACTERISATION. Same air density and initial state, different underlying terrain.
  const initial = createFlightState("airborne", 0, { altitudeMetres: 500, speedMps: 90 });
  const pass = (height: number) => stepFlight(initial, neutral, { groundHeightMetres: () => 500 - height });
  const near = pass(3), higher = pass(8), free = pass(14);
  assert.deepEqual(free, { ...pass(100), heightAboveGroundMeters: free.heightAboveGroundMeters });
  assert.ok(near.loadFactor > higher.loadFactor && higher.loadFactor > free.loadFactor);
  assert.ok(near.airspeedKnots > higher.airspeedKnots && higher.airspeedKnots > free.airspeedKnots);
  closeTo(near.elevator, free.elevator);
  const descending = { ...initial, velocityNed: { ...initial.velocityNed, z: 5 } };
  assert.ok(stepFlight(descending, neutral, { groundHeightMetres: () => 497 }).verticalSpeedMps < 0);
});
