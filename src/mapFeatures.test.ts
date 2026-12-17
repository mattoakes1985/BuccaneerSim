import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createRoadIndex, MAIN, MINOR, PRIMARY, RAIL, WOOD } from "./mapFeatures.ts";

// Characterisation of the rendered widths. Keep the crown off the tarmac,
// but retain trees immediately outside the road.
test("road clearance follows surface width and tree crown size", () => {
  for (const [kind, halfWidth] of [[MINOR, 3.5], [MAIN, 5], [PRIMARY, 7.5]]) {
    const roads = createRoadIndex();
    roads.addTile(new Int16Array([kind, 1, 2, 0, 0, 400, 0]), 0, 0);
    assert.equal(roads.overlaps(180, 0, 1), true);
    assert.equal(roads.overlaps(180, halfWidth + 3, 4), true);
    assert.equal(roads.overlaps(180, halfWidth + 3, 2), false);
  }
});

test("diagonal roads, end caps and separate rings across tile and grid edges", () => {
  const roads = createRoadIndex();
  roads.addTile(new Int16Array([
    WOOD, 1, 3, 0, 0, 100, 0, 0, 100,
    MAIN, 2, 2, 6, 6, 206, 206, 2, 406, 206, 406, 206,
    RAIL, 1, 2, 0, 206, 400, 206,
  ]), -10000, -200);
  assert.equal(roads.overlaps(-10001, -194, 3), true); // crown from adjacent tile
  assert.equal(roads.overlaps(-9894, -94, 2), true);
  assert.equal(roads.overlaps(-9794, 15, 3), false);
  assert.equal(roads.overlaps(-9694, 6, 3), false); // no link between rings or rail exclusion
  assert.equal(roads.overlaps(-9594, 6, 3), true); // repeated vertex
  assert.equal(roads.overlaps(-9920, -200, 3), false); // wood boundary
});

test("a tree observed on a Moray primary road is excluded using the shipped map", () => {
  const bytes = readFileSync(new URL("../public/terrain/v_9_9.bin", import.meta.url));
  const roads = createRoadIndex();
  roads.addTile(new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2), -10350.8, -9302.6);
  assert.equal(roads.overlaps(-3431.7, -6277.5, 1.7), true);
});
