// Range, ceiling and sweep time are SOURCED (see morayRadio.ts). Low cover and accuracy are CHARACTERISATION.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { morayRadarSpec as spec } from "./morayRadio.ts";
import { createRadarSensor, DROP_MISSES, radarSees, type RadarTarget } from "./radarSensor.ts";
import { REGION_LIST } from "./regions.ts";
import { createTerrainStore } from "./terrain.ts";

const NM = 1852, FEET = 0.3048, sea = () => 0;
const load = (name: string) => { const b = readFileSync(new URL(`../public/terrain/${name}`, import.meta.url)); return new Int16Array(b.buffer, b.byteOffset, b.byteLength / 2); };
const moray = REGION_LIST[0];
const terrain = createTerrainStore(moray.manifest, load("overview.bin"), undefined, moray.airfields);
const ground = (north: number, east: number) => terrain.coarseHeight(east, north);
const at = (north: number, east: number, feet: number) => ({ north, east, altitude: feet * FEET });
const lowest = (north: number, east: number, over = ground) => { let ft = 0; while (!radarSees(spec, at(north, east, ft), over) && ft < 60_000) ft += 10; return ft; };

test("low cover rises with distance over the sea, out to the instrumented range and ceiling", () => {
  const cover = [5, 10, 20, 40].map(nm => lowest(nm * NM, 0, sea));
  if (process.env.SHOW) console.log("lowest height seen at 5, 10, 20, 40 NM:", cover);
  for (let i = 1; i < cover.length; i++) assert.ok(cover[i] > cover[i - 1]);
  assert.ok(cover[1] > 250 && cover[1] < 1000, `${cover[1]} ft at 10 NM`);
  assert.equal(radarSees(spec, at(69 * NM, 0, 30_000), sea), true);
  assert.equal(radarSees(spec, at(71 * NM, 0, 30_000), sea), false);
  assert.equal(radarSees(spec, at(30 * NM, 0, 41_000), sea), false);
});

test("hills south of Lossiemouth hide aircraft that would be seen at the same range over the sea", () => {
  const south = lowest(-20 * NM, 0), open = lowest(20 * NM, 0);
  if (process.env.SHOW) console.log("20 NM south, north:", south, open);
  assert.ok(south > open + 500, `${south} against ${open}`);
  assert.equal(radarSees(spec, at(-20 * NM, 0, south + 500), ground), true);
});

test("the answer does not change when detailed terrain loads", () => {
  const detailed = createTerrainStore(moray.manifest, load("overview.bin"), undefined, moray.airfields);
  for (const key of moray.manifest.chunks.slice(0, 60)) detailed.detail.set(key, load(`c_${key % 16}_${Math.floor(key / 16)}.bin`));
  for (let i = 0; i < 400; i++) { const x = -39_000 + i * 190, z = -60_000 + i * 97; assert.equal(detailed.coarseHeight(x, z), terrain.coarseHeight(x, z)); }
});

function fly(seconds: number, targets: (t: number) => RadarTarget[], each: (t: number, tracks: ReturnType<ReturnType<typeof createRadarSensor>["tracks"]>) => void) {
  const radar = createRadarSensor(spec, sea);
  for (let t = 0; t <= seconds; t++) { radar.observe(t, () => targets(t)); each(t, radar.tracks(t)); }
}

test("a track needs several sweeps, follows with some error, goes stale and then drops", () => {
  const position = (t: number) => ({ id: "a", north: 15_000 + 150 * t, east: 4_000, altitude: t < 100 ? 900 : 20 });
  let confirmed = -1, stale = -1, dropped = -1, worst = 0, moved = 0;
  fly(200, t => [position(t)], (t, [a]) => {
    if (a && confirmed < 0) confirmed = t;
    if (a && !a.live && stale < 0) stale = t;
    if (!a && confirmed >= 0 && dropped < 0) dropped = t;
    if (!a?.live) return;
    const error = Math.hypot(a.north - position(t).north, a.east - position(t).east);
    if (t > 30) worst = Math.max(worst, error);
    if (error > 1) moved++;
  });
  assert.equal(confirmed, 8);
  assert.ok(stale > 105 && stale < 115 && dropped === 96 + DROP_MISSES * spec.sweepSeconds, `${stale} ${dropped}`);
  assert.ok(moved > 50 && worst < 700, `worst error ${worst}`);
});

test("a hard turn is followed, and the same flight gives the same tracks", () => {
  const turn = (t: number) => ({ id: "a", north: 25_000 + 1500 * Math.sin(t / 10), east: 1500 * Math.cos(t / 10), altitude: 1500 });
  const runs = [0, 1].map(() => { const seen: unknown[] = []; fly(120, t => [turn(t)], (t, tracks) => {
    seen.push(tracks);
    if (t > 20) assert.ok(tracks[0].live && Math.hypot(tracks[0].north - turn(t).north, tracks[0].east - turn(t).east) < 1500);
  }); return seen; });
  assert.deepEqual(runs[0], runs[1]);
});

test("aircraft in close formation appear as one, and separate when they open out", () => {
  const pair = (t: number) => [{ id: "lead", north: 20_000, east: 0, altitude: 900 }, { id: "wing", north: 20_000, east: t < 60 ? 5_000 : t < 120 ? 60 : 5_000, altitude: 900 }];
  const ids: Record<number, string[]> = {};
  fly(160, pair, (t, tracks) => { ids[t] = tracks.map(x => x.id); });
  assert.deepEqual([ids[50], ids[100], ids[150]], [["lead", "wing"], ["lead"], ["lead", "wing"]]);
});
