import assert from "node:assert/strict";
import test from "node:test";
import { runJsbsimProbe } from "./jsbsimProbe.ts";

test("JSBSim WASM probe loads, initialises and advances an original test vehicle", async () => {
  const result = await runJsbsimProbe();
  assert.equal(result.loaded, true);
  assert.equal(result.initialized, true);
  assert.equal(result.completedSteps, 120);
  assert.ok(result.simulationSeconds > 0.9 && result.simulationSeconds < 1.1);
  assert.ok(result.altitudeFeet > 4, "probe thrust should lift the test vehicle above its stand");
});
