import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { type Point, apronJoints, baseVector, distanceTo, holds, offset, rectangle, runwayStart, selectBase } from "./airfieldGeometry.ts";
import { airfieldPlan } from "./airfieldPlan.ts";
import { REGION_LIST } from "./regions.ts";
import { createTerrainStore } from "./terrain.ts";

const { manifest, airfields } = REGION_LIST.find(r => r.id === "moray")!;
const [lossie, kinloss, inverness] = airfields;
const tile = (name: string) => new URL("../public/terrain/" + name, import.meta.url);
const samples = (name: string) => {
  const b = readFileSync(tile(name));
  return new Int16Array(b.buffer, b.byteOffset, b.byteLength / 2);
};

test("user selection, default, no-airfield region and grid navigation", () => {
  assert.equal(selectBase(airfields, ""), lossie);
  assert.equal(selectBase(airfields, "?base=unknown"), lossie);
  assert.equal(selectBase(airfields, "?base=lossiemouth"), lossie);
  assert.equal(selectBase(airfields, "?region=moray&base=kinloss"), kinloss);
  assert.equal(selectBase([], "?base=kinloss"), undefined);
  for (const field of airfields) {
    const r = field.runways[0], start = runwayStart(r);
    const vector = baseVector(field, start.northMetres, start.eastMetres);
    assert.ok(Math.abs(vector.bearing - start.headingRadians) < 1e-10);
    assert.ok(Math.abs(vector.nauticalMiles * 1852 - (r.length / 2 - 80)) < 1e-8);
  }
});

// Sourced dimensions and elevations, see docs/airfields.md. Shape and placement checks are characterisation.
test("pre-rebuild UK MIL AIP runway set and mapped shelter groups", () => {
  assert.deepEqual(airfields.flatMap(f => f.runways.map(r => [r.numbers.join("/"), r.length, r.width])),
    [["05/23", 2771, 46], ["10/28", 1849, 46], ["08/26", 2311, 46], ["06/24", 1673, 46]]);
  // Both published ends of the later, longer runway lie on this one's line. The 05 end is shared.
  const [r] = inverness.runways, toward23 = offset(r.centre, r.heading, 1887 - r.length / 2);
  assert.ok(Math.hypot(toward23[0] + 42_102.7, toward23[1] + 16_624.4) < 5);
  assert.deepEqual(airfields.map(f => Math.round(f.elevation / 0.3048)), [42, 22, 31]);
  for (const side of [-1, 1]) assert.equal(lossie.hangars.filter(h => h.shelter && h.centre[1] * side > 0).length, 9);
  assert.equal(kinloss.hangars.filter(h => h.shelter).length, 0);
  assert.ok(Math.abs(kinloss.runways[0].centre[0] + 13424) < 50);
  assert.ok(Math.abs(kinloss.runways[0].centre[1] + 6098) < 50);
});

test("characterisation of segment holds, clipped panel joints and concave polygons", () => {
  const runway = { ...lossie.runways[0], heading: 0, centre: [0, 0] as Point };
  assert.deepEqual(holds([-110, 0], [110, 0], [runway]), [[-55, 0], [55, 0]]);
  assert.deepEqual(holds([-110, 3000], [110, 3000], [runway]), []);
  const u: Point[] = [[1, 1], [39, 1], [39, 39], [26, 39], [26, 10], [14, 10], [14, 39], [1, 39]];
  assert.equal(distanceTo(u, 20, 20), 6);
  assert.equal(distanceTo(u, 5, 20), 0);
  assert.equal(apronJoints(u).length, 3);
});

for (const field of airfields) {
  test(field.id + " has markings, lights and active apron stands", () => {
    const { layers, lights } = airfieldPlan(field);
    assert.equal(layers.asphalt.length, field.runways.length);
    assert.equal(lights.filter(l => l.kind === "vasi").length, field.runways.length * 24);
    assert.equal(lights.filter(l => l.kind === "green").length, field.runways.length * 18);
    for (const r of field.runways) for (const end of [0, 1]) {
      const threshold = offset(r.centre, r.heading + end * Math.PI, -r.length / 2 + r.displaced[end]);
      const bar = offset(threshold, r.heading + end * Math.PI, 22, 3.5);
      assert.ok(layers.paint.some(p => distanceTo(p, ...bar) === 0));
    }
    assert.ok(field.stands.length > 0);
    for (const { position, type } of field.stands) {
      assert.equal(type, "buccaneer");
      assert.ok(field.aprons.some(p => distanceTo(p, ...position) === 0));
    }
  });

  test(field.id + " pavement lies inside imaged tiles and is level with and without detail", () => {
    const store = createTerrainStore(manifest, samples("overview.bin"), undefined, airfields);
    const files = new Map<number, string>();
    const { cellMetres, chunkCells, chunksPerSide, westMetres, southMetres } = manifest;
    const size = cellMetres * chunkCells;
    const polygons = Object.values(airfieldPlan(field).layers).flat();
    const check = ([x, z]: Point) => {
      const cx = Math.floor((x - westMetres) / size), cz = Math.floor((z - southMetres) / size);
      const key = cz * chunksPerSide + cx;
      if (!files.has(key)) {
        assert.ok(store.land.has(key) && existsSync(tile(`i_${cx}_${cz}.jpg`)));
        files.set(key, cx + "_" + cz);
      }
      assert.ok(Math.abs(store.groundHeight(x, z) - field.elevation) < 1e-8, [x, z].join(","));
    };
    function checkAll() {
      for (const polygon of polygons) for (const p of polygon) check(p);
      for (const r of field.runways) for (let d = -r.length / 2; d <= r.length / 2; d += 10) {
        for (const a of [-r.width / 2, 0, r.width / 2]) check(offset(r.centre, r.heading, d, a));
      }
      for (const stand of field.stands) check(stand.position);
      for (const h of field.hangars) check(h.centre);
      check(field.tower);
    }
    checkAll();
    for (const [key, file] of files) store.detail.set(key, samples("c_" + file + ".bin"));
    checkAll();
    const buildings = new Float32Array([...field.tower, 12, 12, 0, ...field.aprons[0][0], 5, 5, 0,
      ...field.hangars[0].centre, 40, 30, 1, 4000, 3000, 15, 10, 0]);
    assert.deepEqual([...store.airfields.filterBuildings(buildings)], [4000, 3000, 15, 10, 0]);
  });
}

test("characterisation against the shipped OS OpenMap Local boxes, including tile boundaries", () => {
  const buildings: number[][] = [];
  for (const key of ["5_8", "8_9", "9_9", "10_9", "9_10", "10_10"]) {
    const b = readFileSync(tile("b_" + key + ".bin"));
    const values = new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
    for (let i = 0; i < values.length; i += 5) buildings.push([...values.subarray(i, i + 5)]);
  }
  const store = createTerrainStore(manifest, samples("overview.bin"), undefined, airfields);
  const filtered = store.airfields.filterBuildings(new Float32Array(buildings.flat()));
  const kept = new Set<string>();
  for (let i = 0; i < filtered.length; i += 5) kept.add(filtered[i] + "," + filtered[i + 1]);
  for (const field of airfields) {
    for (const h of field.hangars) {
      const match = buildings.find(([x, z, depth, width, heading]) =>
        Math.hypot(x - h.centre[0], z - h.centre[1]) <= Math.hypot(width, depth) / 2
        && distanceTo(rectangle([x, z], heading, width, depth), ...h.centre) === 0);
      assert.ok(match, field.id + " " + h.centre);
      assert.ok(!kept.has(match[0] + "," + match[1]));
    }
  }
});

import { standType, VISITOR_MODELS } from "./visitorTypes.ts";
test("visitor aircraft replace some stands; others keep the manifest type", () => {
  assert.equal(standType("kinloss", 0, "buccaneer"), "nimrod");
  assert.equal(standType("kinloss", 5, "buccaneer"), "buccaneer");
  assert.equal(standType("lossiemouth", 6, "buccaneer"), "sea-king");
  assert.equal(standType("elsewhere", 0, "buccaneer"), "buccaneer");
});

test("every visiting aircraft has a shadow for its actual apron heading", () => {
  for (const field of airfields) {
    field.stands.forEach((stand, index) => {
      const type = standType(field.id, index, stand.type);
      if (!(type in VISITOR_MODELS)) return;
      const mask = new URL(`../public/models/${field.id}-${type}-shadow.png`, import.meta.url);
      assert.ok(existsSync(mask), mask.href);
      // The masks are projected in world space for these orientations.
      assert.equal(stand.heading, field.id === "kinloss" ? 3.07 : 1.45);
    });
  }
});

test("Lossiemouth visitors preserve source model dimensions and stand on their wheels", () => {
  assert.deepEqual(lossie.stands.map((stand, i) => standType(lossie.id, i, stand.type)),
    ["hercules", "jaguar", "jaguar", "buccaneer", "shackleton", "buccaneer", "sea-king"]);
  // Characterisation of the downloaded meshes in metres, before the apron heading rotation.
  for (const [type, span, length] of [["hercules", 40.48, 34.41], ["jaguar", 8.73, 16.84]] as const) {
    const bytes = readFileSync(new URL("../public" + VISITOR_MODELS[type].url, import.meta.url));
    const gltf = JSON.parse(bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12)));
    const bounds = gltf.meshes[0].primitives.map((p: { attributes: { POSITION: number } }) => gltf.accessors[p.attributes.POSITION]);
    const low = (axis: number) => Math.min(...bounds.map((b: {min: number[]}) => b.min[axis]));
    const extent = (axis: number) => Math.max(...bounds.map((b: {max: number[]}) => b.max[axis])) - low(axis);
    assert.ok(Math.abs(extent(0) - span) < 0.01);
    assert.ok(Math.abs(extent(2) - length) < 0.01);
    assert.equal(low(1), 0);
    assert.deepEqual(gltf.nodes[0].translation, [0, 0, 0]);
  }
});
