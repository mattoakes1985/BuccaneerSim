import assert from "node:assert/strict";
import test from "node:test";
import { aircraftRegistry, createAircraftRegistry, DEFAULT_AIRCRAFT_ID } from "./aircraftRegistry.ts";
import { buccaneerDefinition } from "./aircraftDefinitions/buccaneer.ts";
import { createFlightState, stepFlight, neutralControls } from "./simulation.ts";

test("default registry preserves existing Buccaneer flight behaviour", () => {
  assert.deepEqual(aircraftRegistry.list().map(a => a.definition.id), [DEFAULT_AIRCRAFT_ID, "phantom-fg1"]);
  assert.equal(createFlightState().aircraft, undefined, "saves and links from before there was a choice mean the Buccaneer");
  const model = aircraftRegistry.model(DEFAULT_AIRCRAFT_ID);
  assert.equal(model, aircraftRegistry.model(DEFAULT_AIRCRAFT_ID));
  const state = model.createFlightState();
  assert.deepEqual(state, createFlightState());
  assert.deepEqual(model.stepFlight(state, neutralControls), stepFlight(state, neutralControls));
});
test("registry rejects unknown and duplicate identifiers", () => {
  const entry = aircraftRegistry.get(DEFAULT_AIRCRAFT_ID);
  assert.throws(() => createAircraftRegistry([entry, entry]), /duplicate/);
  assert.throws(() => aircraftRegistry.model("missing"), /Unknown/);
});
test("additional definitions use independent cached models", () => {
  const registry = createAircraftRegistry([
    aircraftRegistry.get(DEFAULT_AIRCRAFT_ID),
    { definition: {...buccaneerDefinition, id: "test-only", CRUISE_MASS_KG: 16000}, displayName: "Test fixture" },
  ]);
  assert.equal(registry.list().length, 2);
  assert.equal(registry.model("test-only").createFlightState().massKg, 16000);
  assert.equal(registry.model(DEFAULT_AIRCRAFT_ID).createFlightState().massKg, 18000);
});
