import { contacts, shipMotion } from "./fleet.ts";
// SOURCED checks compare against published places; the rest are CHARACTERISATION.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { offset } from "./airfieldGeometry.ts";
import { REGION_LIST } from "./regions.ts";
import test from "node:test";
import { createLossiemouthSortie } from "./lossiemouthSortie.ts";
import { createTerrainStore, type TerrainManifest } from "./terrain.ts";

const manifest = JSON.parse(readFileSync(new URL("./terrainManifest.json", import.meta.url), "utf8")) as TerrainManifest;
const load = (name: string): Int16Array => {
  const bytes = readFileSync(new URL(`../public/terrain/${name}`, import.meta.url));
  return new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2);
};
const withDetail = () => {
  const store = createTerrainStore(manifest, load("overview.bin"), undefined, REGION_LIST[0].airfields);
  for (const key of manifest.chunks) store.detail.set(key, load(`c_${key % 16}_${Math.floor(key / 16)}.bin`));
  return store;
};

test("runway 05/23 matches the published length and sits on level ground", () => {
  const field = REGION_LIST[0].airfields[0];
  const runway = field.runways[0];
  assert.equal(runway.length, 2771);
  const store = withDetail();
  for (let along = -1_200; along <= 1_200; along += 200) {
    const [x, z] = offset(runway.centre, runway.heading, along);
    assert.ok(Math.abs(store.groundHeight(x, z) - field.elevation) < 0.3, `runway uneven at ${along}`);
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

// Characterisation of the game routes, sampled at one-degree intervals.
test("all three patrols stay offshore and clear of the carrier circuit", () => {
  const store = withDetail();
  for (const ship of Object.values(contacts)) {
    for (let i=0;i<360;i++){
      const {east,north}=shipMotion(ship, i*Math.PI/180*ship.radiusMetres/ship.speedMps);
      assert.equal(store.groundHeight(east,north),0);
      assert.ok(Math.hypot(east,north)>20000);
      assert.ok(Math.abs(Math.hypot(east-13000,north-23000)-12000)>5000);
    }
  }
});

test("AI sortie departures, patrols and approaches clear the terrain", () => {
  const store = withDetail(), { air } = createLossiemouthSortie(1, 1100);
  for (let i = 0; i < air.heights.length; i += 4) {
    const s = i * air.track.spacing;
    const clearance = air.heights[i] - store.groundHeight(air.track.east[i], air.track.north[i]);
    const nearRunway = s < air.liftoff + 2000 || s > air.touchdown - 2500;
    assert.ok(clearance > (nearRunway ? -0.3 : 60), `${clearance.toFixed(0)} m clearance at ${s.toFixed(0)}`);
  }
});
