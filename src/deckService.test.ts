import assert from "node:assert/strict";
import test from "node:test";
import { CAT_START, CAT_X, DECK, SERVICE_BAY, carrierAction, carrierPose, deckPoint, deckTaxiStatus, localPoint } from "./carrier.ts";
import {
  SECONDS_PER_STORE, canFuel, canRearm, createDeckService, requestFuel, requestStores, serviceBlock, serviceGuidance, servicing,
  stepDeckService,
} from "./deckService.ts";
import { createNavigator } from "./navigator.ts";
import { createSimulationSession } from "./simulationSession.ts";
import {
  FUEL_CAPACITY_KG, createCarrierFlight, createFlightState, flatFlightEnvironment, neutralControls, stepFlight,
  type FlightControls, type FlightState,
} from "./simulation.ts";
import { createStores, mountStore, releaseStores, stations, strikeGuide } from "./stores.ts";

const ground = () => 0;
const near = (value: number, target: number, tolerance = 1e-6) =>
  assert.ok(Math.abs(value - target) <= tolerance, `${value} vs ${target}`);

/** Settled in the bay with the hook up, as after taxiing in. */
function parked(x = SERVICE_BAY.x, z = SERVICE_BAY.z): FlightState {
  const deck = createCarrierFlight("deck");
  return {
    ...deck,
    positionNed: { ...deckPoint(carrierPose(0), x, z), z: deck.positionNed.z },
    carrier: { phase: "taxi", hook: false, hookPosition: 0, elapsed: 0 },
  };
}

/** Steer through a deck point as a player would, with power, nose wheel and brakes. */
function taxiTo(session: ReturnType<typeof createSimulationSession>, x: number, z: number, done: (s: FlightState) => boolean, limit = 90) {
  const drive = (s: FlightState): FlightControls => {
    const ship = carrierPose(s.simulationTime);
    const at = localPoint(ship, s.positionNed);
    const turn = Math.atan2(x - at.x, z - at.z) - (s.headingRadians - ship.heading);
    const error = Math.atan2(Math.sin(turn), Math.cos(turn));
    const speed = deckTaxiStatus(s).speed;
    return { ...neutralControls, roll: Math.max(-1, Math.min(1, error * 2.5)),
      throttle: speed < 3 && s.throttle < 0.35 ? 1 : speed > 3.5 ? -1 : 0, brakes: speed > 4 ? 0.5 : 0 };
  };
  const start = session.flight.simulationTime;
  while (!done(session.flight)) {
    session.advance(drive, 1 / 60, flatFlightEnvironment, ground);
    assert.equal(session.flight.carrier?.phase, "taxi");
    assert.ok(session.flight.simulationTime - start < limit, `did not reach ${x}, ${z}`);
  }
}
const halt = (session: ReturnType<typeof createSimulationSession>, seconds = 4) => {
  for (let t = 0; t < seconds; t += 0.1) session.advance({ ...neutralControls, throttle: -1, brakes: 1 }, 0.1, flatFlightEnvironment, ground);
};
const within = (x: number, z: number, radius: number) => (s: FlightState) => {
  const at = localPoint(carrierPose(s.simulationTime), s.positionNed);
  return Math.hypot(at.x - x, at.z - z) < radius;
};

test("fuel burns with thrust, takes weight with it and stops the engines when it runs out", () => {
  const start = createFlightState();
  const run = (state: FlightState, throttle: number) => {
    state = { ...state, throttle, engineSpool: throttle };
    for (let i = 0; i < 1200; i++) state = stepFlight(state, neutralControls);
    return state;
  };
  const idle = run(start, 0), full = run(start, 1);
  assert.ok(start.fuelKg - full.fuelKg > 5 * (start.fuelKg - idle.fuelKg) && idle.fuelKg < start.fuelKg);
  near(start.massKg - full.massKg, start.fuelKg - full.fuelKg);
  const dry = run({ ...start, fuelKg: 0 }, 1);
  assert.equal(dry.fuelKg, 0);
  assert.ok(dry.engineSpool < 0.01 && dry.airspeedKnots < full.airspeedKnots - 50);
});

test("service needs a stationary aircraft at idle inside the bay and never happens in flight", () => {
  assert.equal(serviceBlock(parked()), null);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = SERVICE_BAY.x + sx * (SERVICE_BAY.halfWidth - 0.01), z = SERVICE_BAY.z + sz * (SERVICE_BAY.halfLength - 0.01);
    assert.equal(serviceBlock(parked(x, z)), null, "whole bay is clear of the landing area");
  }
  const good = parked();
  const cases: [FlightState, string][] = [
    [createFlightState(), "deck"],
    [createCarrierFlight("approach"), "deck"],
    [createCarrierFlight("deck"), "deck"],
    [{ ...good, onGround: false }, "deck"],
    [{ ...good, carrier: { ...good.carrier!, phase: "flying" } }, "deck"],
    [parked(CAT_X, CAT_START), "position"],
    [{ ...good, velocityNed: { ...good.velocityNed, x: good.velocityNed.x + 2 } }, "moving"],
    [{ ...good, throttle: 0.2 }, "power"],
    [{ ...good, carrier: { ...good.carrier!, hookPosition: 0.5 } }, "hook"],
  ];
  for (const [state, reason] of cases) {
    assert.equal(serviceBlock(state), reason);
    const service = createDeckService(), stores = createStores("free", "alpha", 4);
    stores.remaining = 0;
    requestFuel(service, state, 1);
    requestStores(service, state, stores, 8);
    assert.equal(servicing(service), false);
    // An order already running is dropped as well.
    service.fuelTargetKg = FUEL_CAPACITY_KG;
    service.loadout = 8;
    assert.equal(stepDeckService(service, state, stores, 10), state);
    assert.equal(servicing(service), false);
    assert.equal(stores.remaining, 0);
  }
});

test("fuel stops at the selected level, at capacity and when the ship runs short", () => {
  const start = parked();
  const fill = (stock: number, level: number) => {
    const service = createDeckService(stock);
    let state = start;
    requestFuel(service, state, level);
    for (let i = 0; i < 1000 && servicing(service); i++) state = stepDeckService(service, state, createStores(), 0.1);
    near(stock - service.fuelStockKg, state.fuelKg - start.fuelKg, 1e-6);
    near(state.massKg - start.massKg, state.fuelKg - start.fuelKg, 1e-6);
    return { service, state };
  };
  near(fill(20_000, 0.5).state.fuelKg, FUEL_CAPACITY_KG / 2);
  const full = fill(20_000, 1);
  near(full.state.fuelKg, FUEL_CAPACITY_KG);
  assert.equal(canFuel(full.service, full.state, 1), false);
  const short = fill(300, 1);
  near(short.state.fuelKg, start.fuelKg + 300);
  assert.equal(short.service.fuelStockKg, 0);
  assert.equal(canFuel(short.service, short.state, 1), false);
});

test("bombs load one at a time, keep what is already hung and draw down the magazine", () => {
  const state = parked();
  const stores = createStores("free", "alpha", 6);
  stores.remaining = 1;
  const kept = stores.rounds[5];
  const service = createDeckService(0, 9);
  assert.equal(canRearm(service, state, stores, 4), true);
  requestStores(service, state, stores, 8);
  stepDeckService(service, state, stores, SECONDS_PER_STORE);
  assert.equal(stores.remaining, 2);
  stepDeckService(service, state, stores, SECONDS_PER_STORE * 10);
  assert.equal(stores.remaining, 8);
  assert.equal(service.storeStock, 2);
  assert.equal(servicing(service), false);
  assert.equal(stores.rounds.length, 8);
  assert.equal(stores.rounds[7], kept);
  assert.ok(stores.rounds.every(r => r.phase === "ready"));
  assert.deepEqual(stores.stations, stations);
  assert.equal(canRearm(service, state, stores, 8), false, "already full");
  stores.remaining = 0;
  requestStores(service, state, stores, 4);
  stepDeckService(service, state, stores, 60);
  assert.equal(stores.remaining, 2, "the magazine ran out");
  assert.equal(stores.rounds.length, 4);
  assert.equal(canRearm(service, state, stores, 4), false);
});

test("navigator reports hits again after a reload", () => {
  const flight = createFlightState();
  const stores = createStores("target", "alpha", 4);
  const navigator = createNavigator();
  let time = 0;
  const report = () => navigator({ ...flight, simulationTime: time += 60 }, stores, { ...strikeGuide(stores, flight, ground), falling: 0 });
  report();
  const strike = (index: number, hitId?: "alpha") => {
    stores.rounds[index] = { ...stores.rounds[index], phase: hitId ? "hit" : "miss", hitId };
    stores.remaining--;
  };
  for (let i = 0; i < 4; i++) { strike(i); report(); }
  for (let i = 0; i < 4; i++) mountStore(stores, 4);
  assert.equal(report()?.ship, undefined);
  strike(0, "alpha");
  stores.ships.find(s => s.id === "alpha")!.hitAt = 1;
  assert.equal(report()?.ship, "alpha");
});

test("recover, clear the deck, park, service and launch again in one session", () => {
  const stores = createStores("ark", "alpha", 4);
  stores.remaining = 0;
  const service = createDeckService();
  const session = createSimulationSession(createCarrierFlight("approach"), stores, true, service);
  for (let i = 0; i < 280; i++) session.advance(neutralControls, 0.1, flatFlightEnvironment, ground);
  assert.equal(session.flight.carrier?.phase, "stopped");
  session.flight = carrierAction(session.flight);
  assert.match(serviceGuidance(session.flight), /^SERVICE BAY \d+ M \d+° RIGHT$/);

  taxiTo(session, SERVICE_BAY.x, SERVICE_BAY.z, within(SERVICE_BAY.x, SERVICE_BAY.z, 5));
  halt(session);
  assert.equal(serviceBlock(session.flight), null);
  assert.match(serviceGuidance(session.flight), /REFUEL OR REARM/);
  const before = session.flight;
  requestFuel(service, session.flight, 1);
  requestStores(service, session.flight, stores, 8);
  session.advance(neutralControls, 0, flatFlightEnvironment, ground);
  assert.equal(session.flight.fuelKg, before.fuelKg, "paused");
  for (let i = 0; i < 600 && servicing(service); i++) session.advance(neutralControls, 0.1, flatFlightEnvironment, ground);
  assert.equal(stores.remaining, 8);
  near(session.flight.fuelKg, FUEL_CAPACITY_KG, 5);
  assert.ok(session.flight.simulationTime > before.simulationTime, "same flight, no restart");
  assert.equal(serviceBlock(session.flight), null, "stays put without brakes");

  // Loop to port, back aft, then line up on the shuttle facing the bow.
  taxiTo(session, -10, 78, within(-10, 78, 5));
  taxiTo(session, -18, 30, within(-18, 30, 6));
  taxiTo(session, -8, -14, within(-8, -14, 6));
  taxiTo(session, CAT_X, 4, within(CAT_X, 4, 4));
  taxiTo(session, CAT_X, 40, s => localPoint(carrierPose(s.simulationTime), s.positionNed).z > CAT_START - 2.5);
  halt(session);
  assert.equal(deckTaxiStatus(session.flight).atCat, true, JSON.stringify(deckTaxiStatus(session.flight)));
  session.flight = carrierAction(carrierAction(session.flight));
  let lowest = Infinity;
  for (let i = 0; i < 150; i++) {
    session.advance(neutralControls, 0.1, flatFlightEnvironment, ground);
    if (session.flight.carrier?.phase === "flying") lowest = Math.min(lowest, session.flight.altitudeMeters);
  }
  assert.equal(session.flight.carrier?.phase, "flying");
  assert.ok(lowest > DECK, "climbs away at full weight, lowest " + lowest);
  assert.ok(!session.flight.onGround && session.flight.fuelKg > 0.98 * FUEL_CAPACITY_KG);
  releaseStores(stores, session.flight, ground);
  assert.ok(stores.remaining === 7 || stores.bay.queued);
});
