import { test } from "node:test";
import assert from "node:assert/strict";
import { configurationForPhase } from "./aiAircraftConfiguration.ts";
test("patrol and climb command clean configuration", () => {
  for (const phase of ["patrol", "climb"] as const) assert.deepEqual(configurationForPhase(phase), {gearDown:false,flapSetting:"clean"});
});
test("ground and recovery phases command gear down", () => {
  for (const phase of ["parked","taxi","takeoff","approach","landing"] as const) assert.equal(configurationForPhase(phase).gearDown,true);
  assert.equal(configurationForPhase("takeoff").flapSetting,"takeoff");
  assert.equal(configurationForPhase("approach").flapSetting,"landing");
});
