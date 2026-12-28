import assert from "node:assert/strict";
import test from "node:test";
import { canUseCruisePilot, createCruisePilot, hasPilotInput } from "./aiPilot.ts";
import { advanceFixedStep, createCarrierFlight, createFlightState } from "./simulation.ts";

test("AI cruise control recovers from a simulated heading, altitude and speed disturbance across north", () => {
  const initial = createFlightState("airborne", 0, { altitudeMetres: 1200, headingRadians: 6.25, speedMps: 137 });
  const disturbed = createFlightState("airborne", 0, { altitudeMetres: 1175, headingRadians: 0.13, speedMps: 127 });
  const pilot = createCruisePilot(initial);
  const simulate = (fps: number) => {
    let result = { state: disturbed, remainingSeconds: 0, steps: 0 };
    for (let i = 0; i < fps * 60; i++) {
      result = advanceFixedStep(result.state, pilot, result.remainingSeconds, 1 / fps);
    }
    return result.state;
  };
  const at30 = simulate(30);
  assert.deepEqual(at30, simulate(60));
  const error = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  // Characterisation for this scenario, using the simulator's current model.
  assert.ok(Math.abs(at30.altitudeMeters - initial.altitudeMeters) < 3);
  assert.ok(Math.abs(at30.airspeedKnots - initial.airspeedKnots) < 1);
  assert.ok(error(at30.headingRadians, initial.headingRadians) < 0.002);
});

test("AI engagement requires clean airborne cruise and substantial pilot inputs request control", () => {
  const free = createFlightState("airborne", 0, { altitudeMetres: 400, speedMps: 137 });
  assert.equal(canUseCruisePilot(free), true);
  assert.equal(canUseCruisePilot({ ...free, heightAboveGroundMeters: 50 }), false);
  assert.equal(canUseCruisePilot(createCarrierFlight("deck")), false);
  assert.equal(canUseCruisePilot({ ...free, carrier: { phase: "flying", hook: false, hookPosition: 0, elapsed: 0 } }), true);
  assert.equal(canUseCruisePilot({ ...free, gearPosition: 1 }), false);
  const neutral = { pitch: 0, roll: 0, yaw: 0, throttle: 0 };
  assert.equal(hasPilotInput({ ...neutral, roll: 0.025 }), false);
  assert.equal(hasPilotInput({ ...neutral, pitch: -0.25 }), true);
  assert.equal(hasPilotInput({ ...neutral, throttle: 0.2 }), true);
  assert.equal(hasPilotInput({ ...neutral, pitchTrim: -0.5 }), true);
});
