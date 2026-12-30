import { travelTicks } from "./bombBay.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { loadouts, readPlan, setPlan } from "./missions.ts";
import { createFlightState, SIMULATION_STEP_SECONDS } from "./simulation.ts";
import { AIR_START, BASE, region } from "./scenario.ts";
import { createStores, releaseStores, stepStores, strikeGuide, selectedShip } from "./stores.ts";
import { createNavRadio } from "./navRadio.ts";

const sea = () => 0;
const start = () => createFlightState("airborne", 0, AIR_START);
test("the briefing keeps the chosen load across reloads and rejects unknown counts", () => {
  const url = new URL("https://example.test/?region=moray");
  for (const loadout of loadouts) {
    const plan = { start: "deck", objective: "target", target: "bravo", loadout } as const;
    setPlan(url, plan);
    assert.deepEqual(readPlan(url.searchParams), plan);
  }
  for (const value of ["", "0", "9", "-4", "6.5", "none"]) {
    const plan = readPlan(new URLSearchParams({ loadout: value }));
    assert.equal(createStores(plan.objective, plan.target, plan.loadout).remaining, 8);
  }
});
for (const count of loadouts) {
  test(count + " stores with the bay open keep the wings balanced and the intercom count in sync", () => {
    const stores = createStores("target", "alpha", count),
      f = start(),
      radio = createNavRadio(region.airfields, BASE);
    stores.bay.ticks = travelTicks;
    const names = ["clean", "one", "two", "three", "four", "five", "six", "seven", "eight"];
    const wing = stores.stations.filter((s) => !s.internal);
    assert.equal(wing.length, count - 4);
    assert.equal(
      wing.reduce((sum, s) => sum + s.y, 0),
      0,
    );
    assert.equal(stores.rounds.length, count);
    for (let i = count; i >= 0; i--) {
      assert.equal(stores.remaining, i);
      assert.equal(radio.ask("status", f, stores).keys.at(-1), names[i]);
      if (i === 0) break;
      const guide = strikeGuide(stores, f, sea);
      assert.ok(guide.impact);
      releaseStores(stores, f, sea);
      assert.equal(radio.update(f, stores, strikeGuide(stores, f, sea))?.keys[0], "away" + (i - 1));
    }
    releaseStores(stores, f, sea);
    assert.equal(stores.remaining, 0);
    assert.ok(stores.rounds.every((r) => !!r.bomb));
  });
  test(count + " ripple empties the selected load exactly once and leaves the next flight fresh", () => {
    const stores = createStores("target", "bravo", count),
      f = start();
    stores.bay.ticks = travelTicks;
    stores.ripple = true;
    releaseStores(stores, f, sea);
    stores.objective = "ark";
    const gap = Math.round(0.2 / SIMULATION_STEP_SECONDS);
    for (let i = 1; i <= gap * count; i++) {
      stepStores(stores, f, sea);
      assert.equal(stores.remaining, Math.max(0, count - 1 - Math.floor(i / gap)));
    }
    assert.equal(stores.next, 0);
    assert.equal(stores.objective, "ark");
    assert.equal(createStores("target", "bravo", count).remaining, count);
  });
}

test("the navigator can return to ships after three first hits and stops only when all three are disabled", () => {
  const f = start(),
    radio = createNavRadio(region.airfields, BASE),
    stores = createStores("target", "alpha", 8);
  const report = () => radio.update(f, stores, strikeGuide(stores, f, sea));
  for (let i = 0; i < 6; i++) {
    assert.equal(stores.selected, ["alpha", "bravo", "charlie"][i % 3]);
    const { north, east } = selectedShip(stores).motion;
    f.positionNed = { x: north, y: east, z: -12 };
    f.velocityNed = { x: 0, y: 0, z: 0 };
    assert.ok(strikeGuide(stores, f, sea).impact);
    releaseStores(stores, f, sea);
    report();
    for (let t = 0; t < 300; t++) stepStores(stores, f, sea);
    const result = report();
    assert.equal(result?.keys[1].replace("Alt", ""), i === 5 ? "allOut" : i < 3 ? "hit" : "disabled");
    if (i === 2) assert.equal(strikeGuide(stores, f, sea).complete, false);
    radio.ask("nextShip", f, stores);
  }
  assert.equal(stores.remaining, 2);
  assert.ok(stores.ships.every((ship) => isFinite(ship.disabledAt)));
  assert.equal(radio.ask("nextShip", f, stores).keys[0], "allOut");
});
