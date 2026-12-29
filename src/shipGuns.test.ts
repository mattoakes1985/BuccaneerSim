import assert from "node:assert/strict";
import test from "node:test";
import { createShipGuns } from "./shipGuns.ts";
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
  assert.equal(pass(1, { attackAt: 5, hits: 4 }).shells, 0);
  assert.equal(pass(1, { attackAt: 5, apart: 9000 }).shells, 0);
});

test("her fire is a risk, not a certainty, and weaving helps", () => {
  const hurt = (weave: boolean) => Array.from({ length: 60 }, (_, i) => pass(i + 1, { attackAt: 1, weave })).filter(p => p.flight.airframe).length;
  const steady = hurt(false), weaving = hurt(true);
  if (process.env.SHOW) console.log({ steady, weaving });
  assert.ok(steady > 15 && steady < 55 && weaving < steady * 0.7, `${steady} steady, ${weaving} weaving, of 60`);
});
