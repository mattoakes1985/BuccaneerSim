import assert from "node:assert/strict";
import test from "node:test";
import { defaultSea, readPlan, seaStates, setPlan } from "./missions.ts";
import { bowHeight, oceanGrid, seas, seaSize, waves } from "./sea.ts";
import { SEABED_METRES } from "./terrain.ts";

test("sea choice round trips without changing the rest of the sortie", () => {
  const url = new URL("https://example.test/?region=moray&carrier=deck");
  const plan = { start: "approach", objective: "ark", loadout: 6 } as const;
  for (const sea of seaStates) {
    setPlan(url, { ...plan, sea });
    assert.deepEqual(readPlan(url.searchParams), { ...plan, sea });
  }
  setPlan(url, plan);
  assert.equal(url.searchParams.has("sea"), false);
  url.searchParams.set("sea", "invalid");
  assert.equal(readPlan(url.searchParams).sea ?? defaultSea, "breeze");
});

test("the offshore grid has continuous coverage, consistent winding and valid 16-bit indices", () => {
  const { positions, normals, indices, uvs } = oceanGrid();
  const vertices = positions.length / 3;
  assert.ok(vertices <= 65536);
  assert.equal(normals.length, positions.length);
  assert.equal(uvs.length, vertices * 2);
  let area = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const a = 3 * indices[i], b = 3 * indices[i+1], c = 3 * indices[i+2];
    const cross = (positions[b] - positions[a]) * (positions[c+2] - positions[a+2])
      - (positions[c] - positions[a]) * (positions[b+2] - positions[a+2]);
    assert.ok(cross > 0);
    area += .5 * cross;
  }
  assert.ok(Math.abs(area - seaSize ** 2) < 1);
  const centre = (vertices - 1) / 2;
  assert.equal(positions[centre * 3], 0);
  assert.ok(positions[(centre + 1) * 3] < waves.at(-1)!.length / 4);
});

test("even aligned rough-sea components stay above the seabed and below overturning steepness", () => {
  const height = seas.rough.height;
  assert.ok(waves.reduce((a,w) => a + w.amplitude, 0) * height < -SEABED_METRES);
  assert.ok(waves.reduce((a,w) => a + w.amplitude * w.k, 0) * height < 1);
});

test("bow sampling uses simulation time and retains phase when changing preset", () => {
  const at = (t: number) => bowHeight(-13000, 21043, t, "breeze");
  const initial = at(0);
  assert.notEqual(at(1), initial);
  for (const sea of seaStates) {
    assert.equal(bowHeight(-13000, 21043, 0, sea), initial * seas[sea].height);
  }
  assert.equal(at(0), initial);
});
