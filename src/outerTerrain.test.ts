import test from "node:test";
import assert from "node:assert/strict";
import { outerGrid, outerHeight, OUTER_STYLES } from "./outerTerrain.ts";

const box = { west: 0, south: 0, east: 1000, north: 1000 };
const edge = (x: number): number => (x > 500 ? 300 : 0);

test("outer ground meets the mapped edge without a step (characterisation)", () => {
  assert.ok(Math.abs(outerHeight(1000.5, 500, box, OUTER_STYLES.glens, edge) - 300) < 2);
});

test("land carries on as land and sea stays sea far from the edge", () => {
  assert.ok(outerHeight(60_000, 500, box, OUTER_STYLES.glens, edge) > 0);
  assert.ok(outerHeight(-60_000, 500, box, OUTER_STYLES.glens, edge) <= 0);
});

test("open sea past the mapped edge has no ground under it to flicker through", () => {
  const wide = { west: 0, south: 0, east: 10_000, north: 10_000 };
  const shore = (x: number): number => (x > 5_000 ? 100 : 0);
  const height = (x: number, z: number): number =>
    x < 0 || z < 0 || x >= 10_000 || z >= 10_000 ? outerHeight(x, z, wide, OUTER_STYLES.moray, shore) : shore(x);
  const { cell, west, south, side, heights, indices } = outerGrid(wide, height);
  const covered = new Set<number>();
  for (let n = 0; n < indices.length; n += 3) {
    const triangle = indices.slice(n, n + 3);
    assert.ok(triangle.some(post => heights[post] > 0), "a triangle lies wholly under the sea");
    // A shore slopes steeply through the surface instead of grazing it.
    for (const post of triangle) assert.ok(heights[post] > 0 || heights[post] <= -4);
    triangle.forEach(post => covered.add(post));
  }
  // Every land post outside the mapped area is still drawn.
  heights.forEach((h, post) => {
    const x = west + (post % side) * cell, z = south + Math.floor(post / side) * cell;
    if (h > 0 && (x <= 0 || z <= 0 || x >= 10_000 || z >= 10_000)) assert.ok(covered.has(post));
  });
  assert.ok(covered.size > 0 && covered.size < heights.length);
});
