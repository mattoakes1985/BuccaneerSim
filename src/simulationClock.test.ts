import assert from "node:assert/strict";
import test from "node:test";
import { createSimulationClock } from "./simulationClock.ts";
import { advanceFixedStep, createFlightState, neutralControls, SIMULATION_STEP_SECONDS } from "./simulation.ts";

test("clock advances only on completed ticks and resets explicitly", () => {
  const clock = createSimulationClock();
  for (let i = 0; i < 120; i++) clock.advance();
  assert.equal(clock.ticks, 120);
  assert.equal(clock.seconds, 120 * SIMULATION_STEP_SECONDS);
  clock.reset();
  assert.equal(clock.seconds, 0);
});
test("clock follows scheduler ticks across frame sizes and pause", () => {
  const clock = createSimulationClock();
  let state = createFlightState(), remainder = 0, steps = 0;
  for (const frame of [0.016, 0.033, 0, 0.25, 0.008, 0.5, 0]) {
    const before = clock.ticks;
    const result = advanceFixedStep(state, neutralControls, remainder, frame, undefined, () => clock.advance());
    state = result.state;
    remainder = result.remainingSeconds;
    steps += result.steps;
    assert.equal(clock.ticks, steps);
    if (frame === 0) assert.equal(clock.ticks, before);
  }
  assert.equal(clock.seconds, steps * SIMULATION_STEP_SECONDS);
});
