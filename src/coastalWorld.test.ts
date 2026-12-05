import assert from "node:assert/strict";
import test from "node:test";
import { TERRAIN_TILE_METRES, terrainHeight, worldGroundHeight } from "./coastalWorld.ts";

test("a moving tile boundary samples the same continuous collision surface", () => {
  for (const north of [-8_000, -530, 0, 9_000, 85_000]) {
    const west = terrainHeight(TERRAIN_TILE_METRES - 0.001, north);
    const east = terrainHeight(TERRAIN_TILE_METRES + 0.001, north);
    assert.ok(Math.abs(west - east) < 0.01, `terrain seam at north=${north}: ${west}, ${east}`);
  }
});

test("runway and sea contact remain defined far beyond the original range", () => {
  assert.equal(worldGroundHeight(0, -500), 0.25);
  assert.equal(worldGroundHeight(100_000, 100_000), -11.8);
  assert.ok(Number.isFinite(worldGroundHeight(-100_000, -100_000)));
});
