import assert from "node:assert/strict";
import test from "node:test";
import { toggleBay, travelTicks } from "./bombBay.ts";
import { loadouts } from "./missions.ts";
import { AIR_START } from "./scenario.ts";
import { createFlightState, SIMULATION_STEP_SECONDS } from "./simulation.ts";
import { canRelease, createStores, releaseStores, selectedShip, stepStores, type Stores } from "./stores.ts";

const sea = () => 0;
const start = () => createFlightState("airborne", 0, AIR_START);
function advance(stores: Stores, ticks: number, flight = start()) {
  for (let i = 0; i < ticks; i++) stepStores(stores, flight, sea);
}

test("a single press waits for full travel, samples the current position once and stows after clearance", () => {
  const stores = createStores("free", "alpha", 4),
    f = start();
  releaseStores(stores, f, sea);
  assert.equal(canRelease(stores, f), false);
  advance(stores, travelTicks - 1, f);
  releaseStores(stores, f, sea);
  assert.equal(stores.remaining, 4);
  assert.equal(stores.rounds[0].bomb, null);
  f.positionNed.x += 200;
  advance(stores, 1, f);
  assert.equal(stores.remaining, 3);
  assert.equal(stores.bay.ticks, travelTicks);
  assert.ok(Math.abs(stores.rounds[0].bomb!.positionNed.x - f.positionNed.x) < 2);
  advance(stores, 60, f);
  assert.equal(stores.bay.ticks, travelTicks);
  advance(stores, Math.ceil(6 / SIMULATION_STEP_SECONDS), f);
  assert.equal(stores.remaining, 3);
  assert.equal(stores.bay.ticks, 0);
});

test("automatic opening follows the selected ship and a manual reversal never jumps", () => {
  const s = createStores("target", "charlie"),
    f = start();
  const ship = selectedShip(s).motion;
  f.positionNed = { x: ship.north, y: ship.east + 4000, z: -300 };
  advance(s, travelTicks, f);
  assert.equal(s.bay.ticks, travelTicks);
  s.objective = "ark";
  advance(s, 20, f);
  toggleBay(s.bay);
  advance(s, 1, f);
  assert.equal(s.bay.ticks, travelTicks - 19);
  advance(s, travelTicks, f);
  assert.equal(s.bay.ticks, travelTicks);
  toggleBay(s.bay);
  advance(s, travelTicks, f);
  assert.equal(s.bay.ticks, 0);
});

test("touchdown cancels a pending command even if immediately airborne again", () => {
  const s = createStores("free", "alpha", 4);
  releaseStores(s, start(), sea);
  advance(s, travelTicks - 1);
  advance(s, 1, createFlightState("runway"));
  advance(s, 2 * travelTicks);
  assert.equal(s.bay.queued, false);
  assert.equal(s.bay.ticks, 0);
  assert.equal(s.remaining, 4);
});

for (const count of loadouts) {
  test(count + " from shut in ripple releases wings first and pauses at the bay until fully open", () => {
    const s = createStores("free", "alpha", count);
    s.ripple = true;
    releaseStores(s, start(), sea);
    assert.equal(s.remaining, count > 4 ? count - 1 : 4);
    advance(s, travelTicks - 1);
    assert.equal(s.remaining, 4);
    assert.ok(s.rounds.slice(-4).every((r) => r.phase === "ready"));
    advance(s, 1);
    assert.equal(s.remaining, 3);
    advance(s, Math.round(0.6 / SIMULATION_STEP_SECONDS));
    assert.equal(s.remaining, 0);
    assert.equal(s.bay.ticks, travelTicks);
    advance(s, Math.ceil(1.1 / SIMULATION_STEP_SECONDS) + travelTicks);
    assert.equal(s.bay.ticks, 0);
    assert.equal(s.next, 0);
    assert.equal(s.bay.queued, false);
  });
}
