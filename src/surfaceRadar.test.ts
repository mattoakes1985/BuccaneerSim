import assert from "node:assert/strict";
import test from "node:test";
import { COLUMNS, createSurfaceRadar, echoAt, type RadarShip } from "./surfaceRadar.ts";

const NM = 1852, at = (id: string, north: number, east = 0, height = 20): RadarShip => ({ id, north: north * NM, east: east * NM, height });
const site = (altitude: number, heading = 0) => ({ north: 0, east: 0, altitude, heading });
const seen = (altitude: number, ships: RadarShip[], ground: (n: number, e: number) => number = () => 0, ranges = 1, heading = 0) => {
  const radar = createSurfaceRadar(ground);
  for (let i = 0; i < ranges; i++) radar.nextRange();
  for (let i = 0; i < 90; i++) radar.step(site(altitude, heading), ships, 0.1);
  return radar.view();
};

test("ships ahead are painted without a name on them, and those behind are not", () => {
  const { echoes } = seen(600, [at("a", 10, 3), at("b", -10)]);
  assert.deepEqual(echoes.map(e => e.id), ["a"]);
  assert.ok(Math.abs(echoes[0].rangeNm - Math.hypot(10, 3)) < 0.01);
  assert.ok(Math.abs(echoes[0].azimuth - Math.atan2(3, 10)) < 1e-6);
  assert.deepEqual(seen(600, [at("b", -10)], undefined, 1, Math.PI).echoes.map(e => e.id), ["b"]);
});

test("flying low brings the horizon in, and climbing takes it out again", () => {
  assert.equal(seen(90, [at("far", 38)]).echoes.length, 0);
  assert.equal(seen(1500, [at("far", 38)]).echoes.length, 1);
  assert.equal(seen(90, [at("near", 12)]).echoes.length, 1);
});

test("high ground shows, and hides what is behind it", () => {
  const ridge = (n: number) => n > 5 * NM && n < 7 * NM ? 400 : 0;
  const { land, echoes } = seen(150, [at("behind", 15), at("before", 3)], ridge);
  assert.ok(land[COLUMNS / 2].some(v => v));
  assert.deepEqual(echoes.map(e => e.id), ["before"]);
});

test("a ship that has gone leaves the screen, and nothing shows on the ground", () => {
  const radar = createSurfaceRadar(() => 0), ship = at("a", 8);
  for (let i = 0; i < 60; i++) radar.step(site(600), [ship], 0.1);
  assert.equal(radar.view().echoes.length, 1);
  for (let i = 0; i < 70; i++) radar.step(site(600), [], 0.1);
  assert.equal(radar.view().echoes.length, 0);
  radar.step(site(5), [ship], 3, true);
  assert.equal(radar.view().echoes.length, 0);
});

test("a tap takes the nearest echo within reach", () => {
  const echoes = seen(600, [at("a", 10), at("b", 10, 4)]).echoes, place = (e: { rangeNm: number; azimuth: number }) => ({ x: e.azimuth * 100, y: e.rangeNm });
  assert.equal(echoAt(echoes, place, 35, 10, 20)?.id, "b");
  assert.equal(echoAt(echoes, place, 200, 10, 20), undefined);
});
