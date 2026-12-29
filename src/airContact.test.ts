import { test } from "node:test";
import assert from "node:assert/strict";
import { airContact } from "./airContact.ts";
test("east contact is 090 degrees and one nautical mile", () => {
  const c=airContact({north:0,east:0,altitude:0,heading:0},{aircraftId:"test",north:0,east:1852,altitude:304.8,heading:0,speed:100,route:[],waypoint:0});
  assert.equal(c.bearing,90); assert.equal(c.relative,90); assert.equal(c.rangeNm,1); assert.equal(c.altitudeFt,1000);
});
