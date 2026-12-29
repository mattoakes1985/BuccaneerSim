import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { REGION_LIST } from "./regions.ts";
import { shoreOrigin, shoreSide, shoreSwell } from "./shore.ts";
import { createTerrainStore, type TerrainManifest } from "./terrain.ts";

const manifest = JSON.parse(readFileSync(new URL("./terrainManifest.json", import.meta.url), "utf8")) as TerrainManifest;
const load = (name: string): Int16Array => {
  const bytes = readFileSync(new URL(`../public/terrain/${name}`, import.meta.url));
  return new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2);
};
const store = createTerrainStore(manifest, load("overview.bin"), undefined, REGION_LIST[0].airfields);
for (const key of manifest.chunks) store.detail.set(key, load(`c_${key % 16}_${Math.floor(key / 16)}.bin`));
const cell = manifest.cellMetres;

test("the sea stays level in every terrain cell that touches the Moray coast", () => {
  let edges = 0;
  for (const [x, z] of [[-2_100, 2_150], [2_300, 0], [-6_000, 1_500], [9_000, -1_500]]) {
    const origin = shoreOrigin(store, x, z), swell = shoreSwell(store, origin);
    for (let j = 0; j < shoreSide - 1; j++) for (let i = 0; i < shoreSide - 1; i++) {
      const corners = [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]];
      const land = corners.filter(([u, v]) => store.isLand(origin[0] + u * cell, origin[1] + v * cell)).length;
      if (land === 0) continue;
      if (land < 4) edges++;
      for (const [u, v] of corners) assert.equal(swell[v * shoreSide + u], 0);
    }
  }
  assert.ok(edges > 40, `only ${edges} coastal cells covered`);
});

test("open water keeps its full swell", () => {
  assert.ok(shoreSwell(store, shoreOrigin(store, -7_000, 16_000)).every(value => value === 255));
});

test("a post keeps its value as the window follows the aircraft", () => {
  const a = shoreOrigin(store, -2_100, 2_300), b = shoreOrigin(store, -1_900, 2_500);
  const first = shoreSwell(store, a), second = shoreSwell(store, b);
  const di = (b[0] - a[0]) / cell, dj = (b[1] - a[1]) / cell;
  assert.ok(di > 0 && dj > 0);
  for (let j = 0; j < shoreSide - dj; j++) for (let i = 0; i < shoreSide - di; i++) {
    assert.equal(second[j * shoreSide + i], first[(j + dj) * shoreSide + i + di]);
  }
});
