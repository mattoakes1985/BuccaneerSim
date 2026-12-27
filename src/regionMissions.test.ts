import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { offset } from "./airfieldGeometry.ts";
import { carrierPose, finalApproach } from "./carrier.ts";
import { FLEET, shipMotion } from "./fleet.ts";
import { OUTER_STYLES } from "./outerTerrain.ts";
import { regionFor } from "./regions.ts";
import { startMoray } from "./sortie.ts";
import { createTerrainStore } from "./terrain.ts";

test("Glens training airfields, carrier approaches and ship routes have usable ground and water", () => {
  const region = regionFor("glens");
  const bytes = readFileSync(new URL("../public/terrain-glens/overview.bin", import.meta.url));
  const samples = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2);
  const terrain = createTerrainStore(region.manifest, samples, OUTER_STYLES.glens, region.airfields);

  for (const field of region.airfields) {
    for (const runway of field.runways) {
      for (const along of [-runway.length / 2, 0, runway.length / 2]) {
        const [east, north] = offset(runway.centre, runway.heading, along);
        assert.ok(Math.abs(terrain.groundHeight(east, north) - field.elevation) < 0.01);
      }
    }
    const flight = startMoray("runway", field, region.airStart);
    assert.ok(flight.onGround);
    assert.ok(Math.abs(terrain.groundHeight(flight.positionNed.y, flight.positionNed.x) - field.elevation) < 0.01);
  }

  for (let seconds = 0; seconds <= 8000; seconds += 25) {
    for (const ship of [carrierPose(seconds), ...FLEET.map(ship => shipMotion(ship, seconds))]) {
      assert.equal(terrain.groundHeight(ship.east, ship.north), 0);
    }
  }
  const approach = finalApproach();
  assert.equal(terrain.groundHeight(approach.eastMetres, approach.northMetres), 0);
  const highlands = region.airStart;
  const mountainFloor = terrain.groundHeight(highlands.eastMetres, highlands.northMetres);
  assert.ok(mountainFloor > 200 && mountainFloor < highlands.altitudeMetres);
});
