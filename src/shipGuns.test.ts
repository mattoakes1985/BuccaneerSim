import assert from "node:assert/strict";
import test from "node:test";
import { createShipGuns, followRange } from "./shipGuns.ts";
import { strikeHit } from "./shipDamage.ts";
import { createFlightState, type FlightState } from "./simulation.ts";
import { createCruiser, stepSurfaceShip } from "./sovietCruiser.ts";

/** Flies past her `apart` metres away, back and forth, with the attack given at `attackAt`. */
function pass(seed: number, { attackAt = 0, seconds = 40, apart = 1500, mode = "attacked", weave = false, hits = 0 }: { attackAt?: number; seconds?: number; apart?: number; mode?: "attacked" | "off"; weave?: boolean; hits?: number } = {}) {
  const ship = createCruiser();
  for (let i = 0; i < hits; i++) strikeHit(ship, 0);
  const guns = createShipGuns(ship, seed, mode), base = createFlightState("airborne", 0, { altitudeMetres: 300 });
  let flight: FlightState = base, first = Infinity, shells = 0, last = 0, held = 0;
  for (let i = 1; i <= seconds * 30; i++) {
    const t = i / 30, sideways = weave ? 300 * Math.sin(t * 0.8) : 0;
    stepSurfaceShip(ship, 1 / 30, t);
    if (attackAt && i === attackAt * 30) ship.nearMisses++;
    flight = { ...base, airframe: flight.airframe, simulationTime: t, headingRadians: 0,
      positionNed: { x: ship.motion.north - 4000 + (t * 200) % 8000, y: ship.motion.east + apart + sideways, z: -300 }, velocityNed: { x: 200, y: weave ? 240 * Math.cos(t * 0.8) : 0, z: 0 } };
    guns.step(flight);
    if (guns.bursts.length && first === Infinity) first = t;
    if (guns.bursts.length > held) { shells += guns.bursts.length - held; last = t; }
    held = guns.bursts.length;
  }
  return { flight, first, shells, last };
}

test("watching her is safe however long and close, even if she was hit on an earlier flight", () => {
  for (const hits of [0, 2]) {
    const { shells, flight } = pass(1, { seconds: 600, apart: 300, hits });
    assert.ok(!shells && !flight.airframe);
  }
});

test("once attacked she opens fire after a few seconds and stops five minutes after the last attack", () => {
  const { first, last, shells } = pass(1, { attackAt: 10, seconds: 400 });
  assert.ok(first >= 15 && first < 16 && shells > 100, `${first} s`);
  assert.ok(last > 300 && last < 311, `${last} s`);
});

test("one setting switches her off, and a stopped ship or a distant target gets no fire", () => {
  assert.equal(pass(1, { attackAt: 5, mode: "off" }).shells, 0);
  assert.equal(pass(1, { attackAt: 5, hits: 3 }).shells, 0);
  assert.equal(pass(1, { attackAt: 5, apart: 9000 }).shells, 0);
});

test("her fire is a risk, not a certainty, and weaving helps", () => {
  const hurt = (weave: boolean) => Array.from({ length: 60 }, (_, i) => pass(i + 1, { attackAt: 1, weave })).filter(p => p.flight.airframe).length;
  const steady = hurt(false), weaving = hurt(true);
  if (process.env.SHOW) console.log({ steady, weaving });
  assert.ok(steady > 15 && steady < 55 && weaving < steady * 0.7, `${steady} steady, ${weaving} weaving, of 60`);
});

/** Attacks her overhead, then runs straight out at the given height for 50 seconds. */
function escape(seed: number, height: (t: number) => number) {
  const ship = createCruiser(), guns = createShipGuns(ship, seed * 7919), base = createFlightState("airborne", 0, { altitudeMetres: 300 }), tracked: boolean[] = [];
  let hit = false, splashes = 0;
  for (let i = 1; i <= 50 * 30; i++) {
    const t = i / 30;
    stepSurfaceShip(ship, 1 / 30, t);
    if (i === 1) ship.nearMisses++;
    const flight: FlightState = { ...base, simulationTime: t, headingRadians: 0, positionNed: { x: ship.motion.north + t * 200, y: ship.motion.east, z: -height(t) }, velocityNed: { x: 200, y: 0, z: 0 } };
    guns.step(flight);
    hit ||= !!flight.airframe;
    splashes += guns.bursts.filter(b => b.at > t - 1 / 30 && b.at <= t && b.splash).length;
    tracked.push(guns.tracking(t));
  }
  return { hit, splashes, tracked };
}
const hits = (metres: number, runs = 100) => Array.from({ length: runs }, (_, i) => escape(i + 1, () => metres)).filter(r => r.hit).length;

test("getting away low is much safer than getting away high, all the way down to the sea", () => {
  const low = [15, 30, 60].map(m => hits(m)), high = hits(300);
  if (process.env.SHOW) console.log({ low, high });
  assert.ok(low.every(n => n <= 10) && high >= 15, `${low} low, ${high} high, of 100`);
});

test("going low breaks her radar's hold, coming back up lets her find you again after a few seconds, and wild shells splash", () => {
  const { tracked, splashes } = escape(1, t => t < 25 ? 30 : 400), at = (t: number) => tracked[t * 30];
  assert.ok(at(8) && !at(20) && !at(26) && at(29), `${at(8)} ${at(20)} ${at(26)} ${at(29)}`);
  assert.ok(splashes > 0);
  assert.ok(followRange(15) < 3000 && followRange(150) === 7000 && followRange(75) > followRange(30));
});

test("a bomb hit silences her long enough to get clear, and then she fires again", () => {
  const ship = createCruiser(), guns = createShipGuns(ship, 1), base = createFlightState("airborne", 0, { altitudeMetres: 600 });
  const salvos: number[] = [];
  for (let i = 1, held = 0; i <= 70 * 30; i++) {
    const t = i / 30;
    if (i === 1 || i === 20 * 30) strikeHit(ship, t);
    guns.step({ ...base, simulationTime: t, positionNed: { x: ship.motion.north, y: ship.motion.east - 2000, z: -600 }, velocityNed: { x: 0, y: 0, z: 0 } });
    if (guns.bursts.length > held) salvos.push(t);
    held = guns.bursts.length;
  }
  assert.ok(salvos[0] >= 20 && salvos.every(t => t <= 20 || t >= 40) && salvos.some(t => t > 40), `${salvos[0]}`);
});
