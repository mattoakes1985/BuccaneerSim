import test from "node:test";
import assert from "node:assert/strict";
import { commandCodes, commandForCode, heldDemands, combineControls } from "./inputCommands.ts";
test("all discrete commands round trip independently of devices", () => {
  for (const [id, code] of Object.entries(commandCodes)) assert.equal(commandForCode(code), id);
  assert.equal(commandForCode("ArrowUp"), undefined);
});
test("held controls disappear when released and opposite trim cancels", () => {
  assert.deepEqual(heldDemands(false,false,false), {});
  assert.deepEqual(heldDemands(true,true,true), {brakes:1,pitchTrim:0});
  assert.deepEqual(heldDemands(false,true,false), {pitchTrim:-1});
});
test("analogue precedence preserves explicit zero and independent brakes", () => {
  const keyboard = {pitch:1,roll:0,yaw:0,throttle:0,brakes:1,pitchTrim:0};
  assert.equal(combineControls(keyboard,{pitch:.5},{pitch:0}).pitch,0);
  assert.equal(combineControls(keyboard,{}, {brakes:0}).brakes,1);
});
