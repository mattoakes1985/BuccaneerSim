import assert from "node:assert/strict";
import test from "node:test";
import { attackCourse, createOrderedPilot, HEIGHTS_FT, ordersFrom, safeHeight, stepOf, turnTo, type PilotOrders } from "./orderedPilot.ts";
import { CRUISER_TARGET } from "./fleet.ts";
import { advanceFixedStep, createFlightState, type FlightState } from "./simulation.ts";
import { createStores, releaseStores, selectedShip, stepStores, strikeGuide } from "./stores.ts";

const FT = 0.3048, DEG = Math.PI / 180;
const sea = () => 0;
const cruise = (altitudeMetres = 610) => createFlightState("airborne", 0, { altitudeMetres, headingRadians: 0, speedMps: 200 });
function fly(start: FlightState, orders: PilotOrders, seconds: number, ground: (n: number, e: number) => number = sea, each?: (s: FlightState) => void) {
  const pilot = createOrderedPilot(orders, ground);
  let result = { state: start, remainingSeconds: 0, steps: 0 };
  for (let i = 0; i < seconds * 30; i++) { result = advanceFixedStep(result.state, pilot, result.remainingSeconds, 1 / 30); each?.(result.state); }
  return result.state;
}

test("the pilot turns, climbs, descends and changes speed as ordered, and holds it", () => {
  for (const [heading, heightFt, knots] of [[90, 500, 420], [-170, 5000, 420], [10, 300, 480], [180, 2000, 300]]) {
    let lowest = Infinity, most = 0;
    const end = fly(cruise(), { heading: heading * DEG, heightFt, knots }, 150, sea, s => { lowest = Math.min(lowest, s.altitudeMeters); most = Math.max(most, s.loadFactor); });
    assert.ok(Math.abs(turnTo(end.headingRadians, heading * DEG)) < 1.5 * DEG, `heading ${heading}: ${end.headingRadians / DEG}`);
    assert.ok(Math.abs(end.altitudeMeters - heightFt * FT) < 12, `height ${heightFt}: ${end.altitudeMeters / FT}`);
    assert.ok(Math.abs(end.airspeedKnots - knots) < 12, `speed ${knots}: ${end.airspeedKnots}`);
    assert.ok(lowest > Math.min(610, heightFt * FT) - 15, `never far below: ${lowest / FT}`);
    assert.ok(most < 4, `gently: ${most}`);
  }
});

test("told to stay low, he still clears high ground in the way and comes down again after it", () => {
  const hill = (n: number) => n > 12_000 && n < 18_000 ? 700 : 0;
  let least = Infinity;
  const end = fly(cruise(150), { heading: 0, heightFt: 300, knots: 420 }, 220, hill, s => { least = Math.min(least, s.altitudeMeters - hill(s.positionNed.x)); });
  assert.ok(least > 60, String(least));
  assert.ok(Math.abs(end.altitudeMeters - 300 * FT) < 12);
  assert.equal(safeHeight(300, 0), 300 * FT);
});

test("he attacks in passes and the bombs hit a ship", () => {
  const stores = createStores("target", "bravo"), ship = selectedShip(stores);
  let state = createFlightState("airborne", 0, { altitudeMetres: 150, headingRadians: 0.6, speedMps: 200, northMetres: ship.motion.north - 9000, eastMetres: ship.motion.east + 2500 });
  const orders = { heading: state.headingRadians, heightFt: 500, knots: 420 }, pilot = createOrderedPilot(orders, sea);
  let extending = false, rest = 0, passes = 0, dropped = false;
  for (let i = 0; i < 30 * 400 && !isFinite(ship.disabledAt); i++) {
    const guide = strikeGuide(stores, state, sea), was = extending;
    ({ heading: orders.heading, extending } = attackCourse(guide, state, orders.heading, extending));
    if (extending && !was) { passes++; dropped = false; }
    if (guide.onTarget && !dropped) { releaseStores(stores, state, sea); dropped = stores.remaining < 8; }
    const result = advanceFixedStep(state, pilot, rest, 1 / 30, undefined, s => stepStores(stores, s, sea));
    state = result.state; rest = result.remainingSeconds;
  }
  assert.ok(ship.hits >= 2, `${ship.hits} hits in ${passes} passes, ${stores.remaining} left`);
  assert.notEqual(ship.id, CRUISER_TARGET);
});

test("orders begin from how she is flying, and step along the lists", () => {
  assert.deepEqual(ordersFrom(cruise()), { heading: 0, heightFt: 2000, knots: 360 });
  assert.equal(stepOf(HEIGHTS_FT, 2000, 1), 5000);
  assert.equal(stepOf(HEIGHTS_FT, 300, -1), 300);
});
