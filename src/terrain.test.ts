// SOURCED checks compare against published places; the rest are CHARACTERISATION.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createTerrainStore, type TerrainManifest } from "./terrain.ts";

const manifest = JSON.parse(readFileSync(new URL("./terrainManifest.json", import.meta.url), "utf8")) as TerrainManifest;
const load = (name: string): Int16Array => {
  const bytes = readFileSync(new URL(`../public/terrain/${name}`, import.meta.url));
  return new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2);
};
const withDetail = () => {
  const store = createTerrainStore(manifest, load("overview.bin"));
  for (const key of manifest.chunks) store.detail.set(key, load(`c_${key % 16}_${Math.floor(key / 16)}.bin`));
  return store;
};

test("runway 05/23 matches the published length and sits on level ground", () => {
  assert.ok(Math.abs(manifest.runway.lengthMetres - 2_764) < 120);
  const store = withDetail();
  for (let along = -1_200; along <= 1_200; along += 200) {
    const x = Math.sin(manifest.runway.headingRadians) * along;
    const z = Math.cos(manifest.runway.headingRadians) * along;
    assert.ok(Math.abs(store.groundHeight(x, z) - store.runwaySurfaceMetres) < 0.3, `runway uneven at ${along}`);
  }
});

test("sea lies north of Lossiemouth and the Cairngorms rise to the south", () => {
  const store = withDetail();
  assert.equal(store.groundHeight(1_000, 4_500), 0);
  let highest = 0;
  for (let x = -40_000; x <= 10_000; x += 250) for (let z = -75_000; z <= -55_000; z += 250) highest = Math.max(highest, store.terrainHeight(x, z));
  assert.ok(highest > 1_200, `highest ground found ${highest}`);
});

test("detail chunks join without steps", () => {
  const store = withDetail();
  const edge = manifest.westMetres + 8 * manifest.chunkCells * manifest.cellMetres;
  for (let z = -60_000; z <= 40_000; z += 1_700) {
    assert.ok(Math.abs(store.terrainHeight(edge - 0.01, z) - store.terrainHeight(edge + 0.01, z)) < 0.1);
  }
});
