import assert from "node:assert/strict";
import test from "node:test";
import { stepAutonomousAircraft, type AutonomousAircraft } from "./autonomousAircraft.ts";
const fixture = (): AutonomousAircraft => ({ aircraftId:"phantom-fgr2", north:0,east:0,altitude:3000,heading:0,speed:200,waypoint:0,route:[{north:10000,east:0,altitude:3000,speed:200},{north:10000,east:10000,altitude:3500,speed:220}] });
test("aircraft progresses independently and advances waypoint", () => {
  const a = fixture();
  for(let i=0;i<6000;i++) stepAutonomousAircraft(a,1/120);
  assert.equal(a.waypoint,1);
  assert.ok(a.east>0 && a.altitude>3000 && a.speed>200);
});
test("zero elapsed time leaves state unchanged", () => {
  const a=fixture(); stepAutonomousAircraft(a,0); assert.deepEqual(a,fixture());
});
test("heading, climb and acceleration are bounded", () => {
  const a=fixture(); a.waypoint=1; stepAutonomousAircraft(a,1);
  assert.ok(Math.abs(a.heading)<=0.06000001);
  assert.equal(a.altitude,3012); assert.equal(a.speed,203);
});
