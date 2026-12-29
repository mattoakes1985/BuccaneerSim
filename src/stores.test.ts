import { travelTicks } from "./bombBay.ts";
import assert from "node:assert/strict";
import test from "node:test";
import {
  createCarrierFlight,
  createFlightState,
  SIMULATION_STEP_SECONDS,
  stepFlight,
  neutralControls,
} from "./simulation.ts";
import { AIR_START, BASE } from "./scenario.ts";
import { createStores, releaseStores, stepStores, strikeGuide } from "./stores.ts";
import { createNavigator } from "./navigator.ts";
import { carrierAction } from "./carrier.ts";

const flat = () => 0;
const start = () => createFlightState("airborne", 0, AIR_START);

// These timing and impact scenarios begin with the internal stations exposed.
function withBayOpen() {
  const stores = createStores("target", "alpha", 4);
  stores.bay.ticks = travelTicks;
  stores.bay.manual = true;
  return stores;
}

test("station count and order follow single, then ripple on the simulation clock", () => {
  const stores = withBayOpen(),
    flight = start();
  releaseStores(stores, createFlightState("runway"), flat);
  releaseStores(stores, createCarrierFlight("deck"), flat);
  assert.equal(stores.remaining, 4);
  releaseStores(stores, flight, flat);
  assert.equal(stores.remaining, 3);
  assert.ok(stores.rounds[0].bomb!.positionNed.x > flight.positionNed.x);
  stores.ripple = true;
  releaseStores(stores, flight, flat);
  releaseStores(stores, flight, flat);
  assert.equal(stores.remaining, 2);
  for (let i = 1; i <= Math.round(0.4 / SIMULATION_STEP_SECONDS); i++) {
    stepStores(stores, flight, flat);
    assert.equal(stores.remaining, 2 - Math.floor((i * SIMULATION_STEP_SECONDS + 1e-8) / 0.2));
  }
  assert.equal(stores.objective, "target");
  for (let i = 0; i < 1200; i++) stepStores(stores, flight, flat);
  assert.ok(stores.rounds.every((r) => r.phase === "miss"));
  assert.equal(stores.objective, "target");
  assert.equal(createStores("target", "alpha", 4).remaining, 4);
});

test("earlier misses leave another pass, a hit is retained and unreleased stores stay mounted", () => {
  const stores = withBayOpen();
  let flight = start();
  // Short pass alongside Alpha, allowing for her northward travel.
  flight.positionNed.x = 21140;
  flight.positionNed.y = -8000;
  releaseStores(stores, flight, flat);
  for (let i = 0; i < 7200 && !isFinite(stores.ships[0].hitAt); i++) {
    flight = stepFlight(flight, neutralControls);
    stepStores(stores, flight, flat);
    if (stores.remaining === 3 && strikeGuide(stores, flight, flat).onTarget) releaseStores(stores, flight, flat);
  }
  assert.equal(stores.rounds[0].phase, "miss");
  assert.ok(isFinite(stores.ships[0].hitAt) && stores.objective === "target");
  assert.equal(stores.remaining, 2);
  releaseStores(stores, flight, flat);
  assert.equal(stores.remaining, 1);
});

test("navigator corrects relative to the aircraft, suppresses chatter and switches to the selected base", () => {
  const stores = createStores("target", "alpha", 4),
    flight = start(),
    nav = createNavigator();
  flight.positionNed.x -= 300;
  flight.positionNed.y -= 2500;
  const guide = strikeGuide(stores, flight, flat);
  assert.ok(guide.across > 0);
  assert.match(nav(flight, stores, guide, BASE)!.caption, /right/i);
  flight.simulationTime += 2;
  assert.equal(nav(flight, stores, guide, BASE), null);
  stores.objective = "lossiemouth";
  assert.match(nav(flight, stores, guide, BASE)!.caption, /Lossie/);
  assert.equal(nav(flight, stores, guide, BASE), null);
});
test("deck navigator gives immediate hook warning and corrects a high approach", () => {
  const flight = createCarrierFlight("approach"),
    nav = createNavigator(),
    stores = createStores("ark");
  const prompt = () => nav(flight, stores, null);
  assert.match(prompt()!.caption, /Hold her/);
  assert.equal(prompt(), null);
  assert.match(nav(carrierAction(flight), stores, null)!.caption, /hook/i);
  flight.simulationTime += 5;
  flight.altitudeMeters += 20;
  assert.match(prompt()!.caption, /high/);
});
test("a rapid ripple call replaces the previous single count and does not replay", () => {
  const flight = start(),
    stores = withBayOpen(),
    nav = createNavigator();
  const prompt = () => nav(flight, stores, strikeGuide(stores, flight, flat), BASE);
  releaseStores(stores, flight, flat);
  assert.match(prompt()!.caption, /Three left/);
  stores.ripple = true;
  releaseStores(stores, flight, flat);
  for (let i = 0; i < Math.round(0.4 / SIMULATION_STEP_SECONDS); i++) stepStores(stores, flight, flat);
  assert.equal(prompt()?.key, "away0");
  assert.equal(prompt(), null);
});

test("routine intercom calls alternate takes without losing captions", () => {
  let flight = createCarrierFlight("approach"),
    nav = createNavigator(),
    stores = createStores("ark");
  const prompt = () => nav(flight, stores, null);
  const first = prompt()!;
  for (let i = 0; i < 16 / SIMULATION_STEP_SECONDS; i++) flight = stepFlight(flight, neutralControls);
  const second = prompt()!;
  assert.equal(first.key, "stable");
  assert.equal(second.key, "stableAlt");
  assert.notEqual(second.caption, first.caption);
});

test("changing ships during a fall preserves the impact, the slowdown, and the disabled hull", () => {
  const stores = withBayOpen();
  const flight = start();
  const nav = createNavigator();
  const [alpha, bravo] = stores.ships;
  const report = () => nav(flight, stores, strikeGuide(stores, flight, flat));
  const drop = () => {
    const { north, east } = alpha.motion;
    flight.positionNed = { x: north, y: east, z: -12 };
    flight.velocityNed = { x: 0, y: 0, z: 0 };
    releaseStores(stores, flight, flat);
    report();
    stores.selected = "bravo";
    for (let i = 0; i < 300; i++) stepStores(stores, flight, flat);
    return report();
  };
  assert.equal(drop()?.key, "hit");
  assert.equal(stores.rounds[0].hitId, "alpha");
  assert.ok(isFinite(alpha.hitAt) && !isFinite(bravo.hitAt));
  // She loses way gradually.
  const steam = (seconds: number) => { for (let i = 0; i < seconds * 120; i++) stepStores(stores, flight, flat); };
  const speed = () => Math.hypot(alpha.motion.northMps, alpha.motion.eastMps);
  assert.ok(speed() > 4 && speed() < 6);
  steam(26);
  assert.ok(Math.abs(speed() - 2.1) < 1e-6);
  assert.equal(drop()?.key, "disabled");
  steam(14);
  const stopped = { ...alpha.motion };
  stores.objective = "ark";
  for (let i = 0; i < 100; i++) stepStores(stores, flight, flat);
  assert.deepEqual(alpha.motion, stopped);
  assert.equal(stopped.northMps, 0);
  assert.equal(stores.remaining, 2);
  assert.ok(createStores("target", "alpha", 4).ships.every((s) => s.hitAt === Infinity));
});

test("a ripple with one hit and a later miss gets a single correct report", () => {
  const stores = withBayOpen(),
    flight = start(),
    nav = createNavigator();
  const report = () => nav(flight, stores, strikeGuide(stores, flight, flat));
  stores.ripple = true;
  flight.positionNed = { x: 21000, y: -13000, z: -12 };
  flight.velocityNed = { x: 0, y: 0, z: 0 };
  releaseStores(stores, flight, flat);
  flight.positionNed.y += 500;
  const reports = [];
  for (let i = 0; i < 400; i++) {
    stepStores(stores, flight, flat);
    const call = report();
    if (call) reports.push(call.key);
  }
  assert.deepEqual(
    stores.rounds.map((r) => r.phase),
    ["hit", "miss", "miss", "miss"],
  );
  assert.deepEqual(reports, ["away0", "hit"]);
});
