import assert from "node:assert/strict";
import test from "node:test";
import { SUN_TOWARD, sunlight } from "./sun.ts";

test("sun is low in the south", () => {
  assert.ok(SUN_TOWARD[2] < -0.8 && SUN_TOWARD[1] > 0.2 && SUN_TOWARD[1] < 0.35);
});

test("a ridge to the south shades the ground behind it, open ground is lit", () => {
  const ridge = (_x: number, z: number): number => (z < -100 && z > -200 ? 300 : 0);
  assert.equal(sunlight(ridge, 0, 0, 0), 0);
  assert.equal(sunlight(() => 0, 0, 0, 0), 1);
  assert.equal(sunlight(ridge, 0, 2_000, 0), 1);
});
