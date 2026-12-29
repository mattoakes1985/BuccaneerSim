import assert from "node:assert/strict";
import test from "node:test";
import { buccaneerDefinition } from "./aircraftDefinitions/buccaneer.ts";
import { createFlightModel, createFlightState, stepFlight, neutralControls } from "./simulation.ts";
test("explicit Buccaneer model matches legacy entry points across flight steps", () => {
  const model = createFlightModel(buccaneerDefinition);
  for (const start of ["airborne", "runway"] as const) {
    let a = createFlightState(start), b = model.createFlightState(start);
    assert.deepEqual(a,b);
    for (let i=0;i<120;i++) {
      a = stepFlight(a,neutralControls);
      b = model.stepFlight(b,neutralControls);
    }
    assert.deepEqual(a,b);
  }
});
test("independent model instances consume their own mass and thrust parameters", () => {
  const alternate = createFlightModel({...buccaneerDefinition,id:"test-only",CRUISE_MASS_KG:16000,maxThrustNewtons:80000});
  const standard = createFlightModel(buccaneerDefinition);
  assert.equal(alternate.createFlightState().massKg,16000);
  assert.equal(standard.createFlightState().massKg,18000);
  const state = standard.createFlightState();
  assert.notDeepEqual(alternate.stepFlight(state,neutralControls).velocityNed,standard.stepFlight(state,neutralControls).velocityNed);
});
