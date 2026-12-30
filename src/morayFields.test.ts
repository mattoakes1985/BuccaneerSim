import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { offset } from "./airfieldGeometry.ts";
import { landingRunways } from "./landing.ts";
import { OUTER_STYLES } from "./outerTerrain.ts";
import { AIR_START, region } from "./scenario.ts";
import { neutralControls, stepFlight } from "./simulation.ts";
import { runwayApproach, startMoray } from "./sortie.ts";
import { createTerrainStore } from "./terrain.ts";

const data = (name: string) => new Int16Array(readFileSync(new URL("../public/terrain/" + name + ".bin", import.meta.url)).buffer);
const store = createTerrainStore(region.manifest, data("overview"), OUTER_STYLES.moray, region.airfields);
for (const x of [5, 8]) for (const z of [8, 9]) store.detail.set(x + 16 * z, data(`c_${x}_${z}`));
const env = { groundHeightMetres: (n: number, e: number) => store.groundHeight(e, n) };
const fields = region.airfields.filter(f => f.id !== "lossiemouth");
/** How far the aircraft is from the end of the runway it is heading for, metres. */
const left = (f: ReturnType<typeof startMoray>, r: ReturnType<typeof landingRunways>[number]["runway"]) =>
  r.length / 2 - ((f.positionNed.y - r.centre[0]) * Math.sin(r.heading) + (f.positionNed.x - r.centre[1]) * Math.cos(r.heading));

for (const field of fields) {
  test(`${field.id}: a loaded Buccaneer takes off with runway to spare, and climbs clear of the ground`, () => {
    let f = startMoray(field.id as "kinloss" | "inverness", field, AIR_START), airborneWith: number | undefined, lowest = Infinity;
    assert.ok(f.onGround && Math.abs(f.altitudeMeters - field.elevation) < 4);
    for (let i = 0; i < 60 * 90; i++) {
      const pitch = f.onGround ? (f.airspeedKnots > 140 ? 0.6 : 0) : f.pitchRadians < 0.12 ? 0.25 : 0;
      f = stepFlight(f, { ...neutralControls, throttle: 1, pitch }, env);
      if (!f.onGround) { airborneWith ??= left(f, field.runways[0]); if (left(f, field.runways[0]) < 0) lowest = Math.min(lowest, f.altitudeMeters - env.groundHeightMetres(f.positionNed.x, f.positionNed.y)); }
    }
    if (process.env.SHOW) console.log(field.id, "airborne with", airborneWith, "lowest past the end", lowest);
    assert.ok(airborneWith !== undefined && airborneWith > 200, `${airborneWith} m left`);
    assert.ok(lowest > 8 && isFinite(lowest), `${lowest} m up past the end`);
  });

  for (const l of landingRunways(field)) test(`${l.id}: a hands-off final touches down on the runway and stops on it`, () => {
    let f = startMoray("lossie-final", field, AIR_START, undefined, 0, l.runway);
    for (let i = 0; i < 7200 && !f.onGround; i++) f = stepFlight(f, neutralControls, env);
    assert.ok(runwayApproach(f, field, l.runway).onRunway);
    const touchdown = left(f, l.runway);
    for (let i = 0; i < 3600 && f.airspeedKnots > 2; i++) f = stepFlight(f, { ...neutralControls, throttle: -1, brakes: 1 }, env);
    if (process.env.SHOW) console.log(l.id, "down with", touchdown, "stopped with", left(f, l.runway));
    assert.ok(f.airspeedKnots <= 2 && runwayApproach(f, field, l.runway).onRunway && left(f, l.runway) > 150, `${left(f, l.runway)} m left`);
  });

  test(`${field.id}: nothing stands in the way of the last ten kilometres to either end`, () => {
    for (const { id, runway: r } of landingRunways(field)) for (let range = 400; range <= 10_000; range += 50) {
      const [east, north] = offset(r.centre, r.heading, -r.length / 2 + r.displaced[0] + 300 - range);
      const clear = field.elevation + range * Math.tan(Math.PI / 60) - store.groundHeight(east, north);
      assert.ok(clear > Math.min(60, range * 0.03), `${id} at ${range} m: ${clear.toFixed(0)} m`);
    }
  });
}
