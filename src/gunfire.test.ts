import assert from "node:assert/strict";
import test from "node:test";
import { createGunfire, roundAt } from "./gunfire.ts";
import { createShipGuns } from "./shipGuns.ts";
import { createFlightState } from "./simulation.ts";
import { createCruiser } from "./sovietCruiser.ts";

const random = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** Flies past her at 200 m/s and 300 m up, starting `from` metres short, and counts what the crew would notice. */
function fly(attacked: boolean, from = 5000, seconds = 45, apart = 600) {
  const ship = createCruiser(), guns = createShipGuns(ship, 3), gunfire = createGunfire(random(5)), base = createFlightState("airborne", 0, { altitudeMetres: 300 });
  let frames = 0, seen = 0, heard = 0, felt = 0, damaged = base.airframe, most = 0;
  for (let i = 1; i <= seconds * 60; i++) {
    const t = i / 60;
    if (attacked && i === 60) ship.nearMisses++;
    const flight = { ...base, airframe: damaged, simulationTime: t, headingRadians: 0,
      positionNed: { x: ship.motion.north - from + t * 200, y: ship.motion.east + apart, z: -300 }, velocityNed: { x: 200, y: 0, z: 0 } };
    guns.step(flight);
    damaged = flight.airframe;
    const { rounds, jolt, heard: bangs } = gunfire.step([guns], flight, t);
    most = Math.max(most, rounds.length);
    if (!guns.engaging(t) || t < 8) continue;
    frames++;
    // Tracer passing abeam as she goes by is not in view, so this is not all the time.
    // Within about 40 degrees either side and 20 up or down of straight ahead, and near enough to make out.
    if (rounds.some(r => { const p = roundAt(r, t), n = p.north - flight.positionNed.x, e = p.east - flight.positionNed.y, u = p.altitude - 300;
      return n > 10 && n < 2500 && Math.abs(e) < 0.8 * n && Math.abs(u) < 0.36 * n; })) seen++;
    heard += bangs.filter(b => b.loudness > 0.15).length;
    if (jolt > 0.1) felt++;
  }
  return { seen: seen / frames, bangsPerSecond: heard / (frames / 60), felt: felt / frames, most };
}

test("under fire there is usually something in view ahead, coming at her or passing her, and it is heard and felt", () => {
  for (const from of [5000, -500]) {
    const { seen, bangsPerSecond, felt, most } = fly(true, from, from < 0 ? 30 : 45);
    assert.ok(seen > 0.7, `in view ${seen}`);
    assert.ok(bangsPerSecond > 1, `${bangsPerSecond} bangs a second`);
    assert.ok(felt > 0.1, `shaken ${felt} of the time`);
    assert.ok(most < 150, `${most} rounds at once`);
  }
});

test("there is no tracer, noise or shaking while she holds her fire", () => {
  const ship = createCruiser(), gunfire = createGunfire(random(1)), flight = createFlightState("airborne", 0, { altitudeMetres: 300 });
  for (let t = 0; t < 60; t += 0.1) {
    const { rounds, jolt, heard } = gunfire.step([createShipGuns(ship)], { ...flight, positionNed: { x: ship.motion.north, y: ship.motion.east + 800, z: -300 } }, t);
    assert.ok(!rounds.length && !jolt && !heard.length);
  }
});
