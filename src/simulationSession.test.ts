import assert from "node:assert/strict";
import test from "node:test";
import { createSimulationSession } from "./simulationSession.ts";
import { createStores, stepStores } from "./stores.ts";
import { createFlightState, advanceFixedStep, neutralControls, flatFlightEnvironment } from "./simulation.ts";

test("headless session matches legacy flight and patrol stepping", () => {
  const initial = createFlightState();
  const stores = createStores(), legacyStores = createStores();
  const session = createSimulationSession(initial, stores, true);
  let legacy = initial, remainder = 0, ticks = 0;
  const ground = () => 0;
  for (const frame of [0.016, 0.033, 0, 0.25, 0.008, 0.5]) {
    const result = advanceFixedStep(legacy, neutralControls, remainder, frame, flatFlightEnvironment, state => stepStores(legacyStores, state, ground));
    legacy = result.state;
    remainder = result.remainingSeconds;
    ticks += result.steps;
    session.advance(neutralControls, frame, flatFlightEnvironment, ground);
  }
  assert.deepEqual(session.flight, legacy);
  assert.deepEqual(stores, legacyStores);
  assert.equal(session.clock.ticks, ticks);
});
test("benchmark excludes patrol updates and zero frame leaves clock unchanged", () => {
  const stores = createStores();
  const session = createSimulationSession(createFlightState(), stores, false);
  session.advance(neutralControls, 0.1, flatFlightEnvironment, () => 0);
  const ticks = session.clock.ticks;
  session.advance(neutralControls, 0, flatFlightEnvironment, () => 0);
  assert.equal(session.clock.ticks, ticks);
  assert.equal(stores.seconds, 0);
  assert.equal(session.registry.list("ship").length, 0);
});
