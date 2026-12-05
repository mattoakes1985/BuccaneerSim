import assert from "node:assert/strict";
import test from "node:test";
import { keyboardAxisTargets } from "./controlMap.ts";

test("EF-style pitch and wheel brake keys map to FDM demands", () => {
  assert.equal(keyboardAxisTargets(new Set(["ArrowDown"])).pitch, 1);
  assert.equal(keyboardAxisTargets(new Set(["ArrowUp"])).pitch, -1);
  assert.equal(keyboardAxisTargets(new Set(["KeyW"])).brakes, 1);
  assert.equal(keyboardAxisTargets(new Set(["Space"])).brakes, 0);
  assert.equal(keyboardAxisTargets(new Set(["Equal"])).throttle, 1);
  assert.equal(keyboardAxisTargets(new Set(["Minus"])).throttle, -1);
  assert.equal(keyboardAxisTargets(new Set(["ArrowRight"])).roll, 1);
});
