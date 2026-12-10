import test from "node:test";
import assert from "node:assert/strict";
import { outerHeight, OUTER_STYLES } from "./outerTerrain.ts";

const box = { west: 0, south: 0, east: 1000, north: 1000 };
const edge = (x: number): number => (x > 500 ? 300 : 0);

test("outer ground meets the mapped edge without a step (characterisation)", () => {
  assert.ok(Math.abs(outerHeight(1000.5, 500, box, OUTER_STYLES.glens, edge) - 300) < 2);
});

test("land carries on as land and sea stays sea far from the edge", () => {
  assert.ok(outerHeight(60_000, 500, box, OUTER_STYLES.glens, edge) > 0);
  assert.ok(outerHeight(-60_000, 500, box, OUTER_STYLES.glens, edge) <= 0);
});
