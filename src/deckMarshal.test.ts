import assert from "node:assert/strict";
import test from "node:test";
import { stepSortie } from "./aiSortie.ts";
import { createArkBuccaneer } from "./arkBuccaneer.ts";
import type { AutonomousAircraft } from "./autonomousAircraft.ts";
import { CAT_START, CAT_X, SERVICE_BAY, carrierAction, carrierPose, deckPoint, deckTaxiStatus, localPoint, pushBack } from "./carrier.ts";
import { marshalPosts, stations } from "./deckLayout.ts";
import { createMarshal, withoutKeys, type Marshalling } from "./deckMarshal.ts";
import { createDeckService, requestFuel, requestStores, servicing } from "./deckService.ts";
import { deckUse } from "./deckTraffic.ts";
import { FUEL_CAPACITY_KG, createCarrierFlight, flatFlightEnvironment, neutralControls, stepFlight, type FlightControls, type FlightState } from "./simulation.ts";
import { createSimulationSession } from "./simulationSession.ts";
import { createStores } from "./stores.ts";

const at = (s: FlightState) => localPoint(carrierPose(s.simulationTime), s.positionNed);
/** Taxiing at a place on the deck, facing `heading` from the bow, at rest unless given a speed over the deck. */
function taxiing(x: number, z: number, heading = 0, speed = 0, fuel?: number): FlightState {
  const deck = createCarrierFlight("deck"), ship = carrierPose(0);
  return { ...deck, positionNed: { ...deckPoint(ship, x, z), z: deck.positionNed.z }, headingRadians: ship.heading + heading, fuelKg: fuel ?? deck.fuelKg,
    velocityNed: { ...deck.velocityNed, x: deck.velocityNed.x + speed }, carrier: { phase: "taxi", hook: false, hookPosition: 0, elapsed: 0 } };
}
/** A pilot who does only what the marshals show, and nothing cleverer. */
function obey(m: Marshalling | undefined, s: FlightState): FlightControls {
  const speed = deckTaxiStatus(s).speed, stop = m?.signal === "stop" || m?.signal === "hold", slow = m?.signal === "slow";
  const wanted = stop ? 0 : slow ? 1.8 : m?.signal === "ahead" ? 4 : 3;
  return { ...neutralControls, roll: m?.signal === "left" ? -0.75 : m?.signal === "right" ? 0.75 : 0,
    throttle: stop ? -1 : speed < wanted - 0.3 && s.throttle < 0.32 ? 1 : speed > wanted ? -1 : 0, brakes: stop ? 1 : speed > wanted + 0.6 ? 0.5 : 0 };
}

test("following the signals alone leads from the wires to the bay, through servicing and onto the catapult", () => {
  const stores = createStores("ark", "alpha", 4), service = createDeckService(), marshal = createMarshal();
  stores.remaining = 0;
  const session = createSimulationSession(createCarrierFlight("approach"), stores, true, service);
  while (session.flight.carrier?.phase !== "stopped") session.advance(neutralControls, 0.1, flatFlightEnvironment, () => 0);
  assert.equal(marshal.update(session.flight, 0, service), undefined, "nobody marshals an aircraft on the wire");
  session.flight = carrierAction(session.flight);
  const seen = new Set<string>(), posts: number[] = [];
  let serviced = false, changes = 0, last = "", seenAhead = 0, taxied = 0, closest = Infinity;
  const begun = session.flight.simulationTime;
  for (;;) {
    const m = marshal.update(session.flight, stores.remaining, service)!;
    assert.ok(m && session.flight.carrier?.phase === "taxi", `${session.flight.carrier?.phase} at ${JSON.stringify(at(session.flight))}`);
    seen.add(m.signal);
    if (m.signal !== last) { changes++; last = m.signal; }
    if (posts.at(-1) !== m.post) posts.push(m.post);
    if (m.text.includes("REFUEL OR REARM")) {
      const { x, z } = at(session.flight);
      assert.ok(Math.abs(x - SERVICE_BAY.x) < SERVICE_BAY.halfWidth && Math.abs(z - SERVICE_BAY.z) < SERVICE_BAY.halfLength);
      requestFuel(service, session.flight, 1);
      requestStores(service, session.flight, stores, 8);
      serviced ||= servicing(service);
    }
    if (deckTaxiStatus(session.flight).speed > 0.5) {
      // From the pilot's eye, 6.4 m ahead of the centre: within the canopy, and close enough to read.
      const here = at(session.flight), h = deckTaxiStatus(session.flight).headingError;
      const who = m.post === marshalPosts.leader ? marshal.leader : { x: stations[m.post][0], z: stations[m.post][1] };
      const dx = who.x - here.x - 6.4 * Math.sin(h), dz = who.z - here.z - 6.4 * Math.cos(h), off = Math.atan2(dx, dz) - h;
      taxied++;
      if (Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < 40 * Math.PI / 180 && Math.hypot(dx, dz) < 25) seenAhead++;
      closest = Math.min(closest, Math.hypot(who.x - here.x, who.z - here.z));
    }
    if (m.text.includes("ATTACH")) break;
    session.advance(obey(m, session.flight), 1 / 30, flatFlightEnvironment, () => 0);
    assert.ok(session.flight.simulationTime - begun < 300, `${m.text} at ${JSON.stringify(at(session.flight))}`);
  }
  assert.ok(serviced && stores.remaining === 8 && session.flight.fuelKg > 0.98 * FUEL_CAPACITY_KG);
  for (const signal of ["ahead", "left", "slow", "stop"]) assert.ok(seen.has(signal), signal);
  assert.deepEqual(posts, [marshalPosts.leader, marshalPosts.shuttle], "one hand-over, at the shuttle");
  assert.ok(seenAhead / taxied > 0.85, `marshal in view for ${seenAhead} of ${taxied}`);
  assert.ok(closest > 12.5, `the marshal is ${closest} m from the aircraft's centre`);
  assert.ok(changes < 40, `${changes} changes of signal`);
  assert.ok(deckTaxiStatus(session.flight).atCat);
  assert.ok(Math.abs(at(session.flight).x - CAT_X) < 1, "centred on the track");
  session.flight = carrierAction(session.flight);
  assert.equal(session.flight.carrier?.phase, "ready");
});

test("left and right are the pilot's", () => {
  const service = createDeckService();
  const from = (x: number, z: number, heading: number, speed = 0) => createMarshal().update(taxiing(x, z, heading, speed), 0, service)!;
  assert.equal(from(9, 20, -0.5).signal, "right");
  assert.equal(from(9, 20, 0.5).signal, "left");
  assert.equal(from(9, 20, 0).signal, "ahead");
  assert.equal(from(9, 20, 0, 8).signal, "slow");
  assert.equal(from(9, 57, 0, 4).signal, "slow", "well before the bay");
});

test("a full aircraft is sent on to the catapult, and one that rolls past the shuttle is sent round again", () => {
  const marshal = createMarshal(), service = createDeckService();
  const full = (x: number, z: number, heading = 0) => marshal.update(taxiing(x, z, heading, 0, FUEL_CAPACITY_KG), 8, service)!;
  assert.match(full(-11, 14).text, /CATAPULT \d+ M/);
  full(SERVICE_BAY.x, SERVICE_BAY.z);
  for (const [x, z, h] of [[-10, 78, -2], [-20, 30, 3], [-17, -5, 3], [-7, -17, 1.5], [4, -9, 0.5], [CAT_X, 5, 0]] as const) full(x, z, h);
  assert.match(full(CAT_X, CAT_START).text, /STOP · ATTACH/);
  assert.match(full(CAT_X, CAT_START + 8).text, /TURN LEFT|COME AHEAD/);
});

test("the player is held while Ark Royal's own aircraft crosses ahead, then waved on", () => {
  const ark: AutonomousAircraft = createArkBuccaneer(200), marshal = createMarshal(), service = createDeckService();
  const flight = taxiing(9, 58, 0, 0, FUEL_CAPACITY_KG);
  const signal = () => marshal.update(flight, 8, service, deckUse(ark, 0))!.signal;
  assert.notEqual(signal(), "hold", "it is parked");
  Object.assign(ark.sortie!, { leg: "taxiOut", along: 26, wait: 0 });
  ark.speed = 3;
  stepSortie(ark, 1 / 30);
  assert.equal(signal(), "hold");
  ark.speed = 0;
  assert.notEqual(signal(), "hold", "it has stopped for the player, so they must not both wait");
  Object.assign(ark.sortie!, { leg: "air", along: 9000, wait: 0 });
  stepSortie(ark, 1 / 30);
  assert.notEqual(signal(), "hold");
});

test("the marshal waits clear of a launching aircraft, and so does the rest of the crew", () => {
  for (const [x, z, , , , travel = 0] of stations) if (z + travel > CAT_START - 7) assert.ok(Math.abs(x - CAT_X) > 6.7 + 2.2, `crew at ${x}, ${z}`);
  const marshal = createMarshal(), service = createDeckService();
  let flight = createCarrierFlight("deck");
  for (let i = 0; i < 10; i++) marshal.update(flight = { ...flight, simulationTime: i / 10 }, 8, service);
  const [x, z] = stations[marshalPosts.leader];
  assert.ok(Math.hypot(marshal.leader.x - x, marshal.leader.z - z) < 0.01);
});

/** Taxis from the wires on the signals alone until told to attach. `rudder` is how much of the steering is used. */
function taxiOut(rudder: number, delay: number, listens: boolean) {
  const stores = createStores("ark", "alpha", 8), service = createDeckService(), marshal = createMarshal(), calls: Marshalling[] = [];
  const session = createSimulationSession(createCarrierFlight("approach"), stores, true, service);
  while (session.flight.carrier?.phase !== "stopped") session.advance(neutralControls, 0.1, flatFlightEnvironment, () => 0);
  session.flight = { ...carrierAction(session.flight), fuelKg: FUEL_CAPACITY_KG };
  for (let i = 0; i < 180 * 30; i++) {
    const m = marshal.update(session.flight, 8, service);
    assert.ok(m, `lost the aircraft (${session.flight.carrier?.phase}) after ${calls.at(-1)?.text}`);
    calls.push(m);
    if (m.text.includes("ATTACH")) break;
    if (listens && m.canPushBack) session.flight = pushBack(session.flight);
    const heard = calls[Math.max(0, i - Math.round(delay * 30))], full = listens && /FULL|HARDER/.test(heard.text), controls = obey(heard, session.flight);
    if (session.flight.carrier?.push) controls.throttle = -1;
    session.advance({ ...controls, roll: Math.sign(controls.roll) * (full ? 1 : rudder) }, 1 / 30, flatFlightEnvironment, () => 0);
  }
  return calls;
}

test("a pilot who steers too gently is stopped before the bow, and gets round by doing as they are told", () => {
  for (const rudder of [0.25, 0.5]) {
    const calls = taxiOut(rudder, 0.4, false);
    if (rudder === 0.25) assert.ok(calls.some(c => c.signal === "stop" && c.text.includes("DECK EDGE")), "warned");
    assert.ok(taxiOut(rudder, 0.4, true).at(-1)!.text.includes("ATTACH"), `${rudder} of full rudder`);
  }
});

test("stopped crooked or to one side at the shuttle, the pilot is told which way to creep", () => {
  const marshal = createMarshal(), service = createDeckService();
  for (const [x, z, h] of [[SERVICE_BAY.x, SERVICE_BAY.z, 0], [-19, 30, Math.PI], [-6, -15, 1.6], [CAT_X, 2, 0]] as const) marshal.update(taxiing(x, z, h, 0, FUEL_CAPACITY_KG), 8, service);
  const at = (x: number, degrees: number) => marshal.update(taxiing(x, CAT_START - 1, degrees * Math.PI / 180, 0, FUEL_CAPACITY_KG), 8, service)!.text;
  assert.match(at(CAT_X, 20), /TURN LEFT · SLOWLY, ONTO THE TRACK/);
  assert.match(at(CAT_X, -20), /TURN RIGHT · SLOWLY, ONTO THE TRACK/);
  assert.match(at(CAT_X, 0), /STOP · ATTACH/);
});

test("a parked aircraft stays put on the moving deck, and can be pushed back", () => {
  const step = (s: FlightState, seconds: number) => { for (let i = 0; i < seconds * 120; i++) s = stepFlight(s, { ...neutralControls, throttle: -1, brakes: 1 }); return s; };
  const parked = step(taxiing(-19, 30, 2), 2), later = step(parked, 60);
  assert.ok(Math.hypot(at(later).x - at(parked).x, at(later).z - at(parked).z) < 0.05);
  assert.ok(Math.abs(deckTaxiStatus(later).headingError - deckTaxiStatus(parked).headingError) < 0.01);
  const pushed = step(pushBack(later), 15);
  assert.ok(Math.abs(Math.hypot(at(pushed).x - at(later).x, at(pushed).z - at(later).z) - 12) < 0.2 && !pushed.carrier?.push);
});

test("a stopped aircraft with no room to turn is offered a push back, and touch screens are not told to press keys", () => {
  const marshal = createMarshal(), service = createDeckService();
  // Hard against the port edge of the bow, facing over it.
  const call = marshal.update(taxiing(-10, 114, -0.9, 0, FUEL_CAPACITY_KG), 8, service)!;
  assert.ok(call.canPushBack && call.signal === "stop", call.text);
  assert.equal(withoutKeys(call.text), "MARSHAL · STOP · PUSH BACK");
  assert.equal(withoutKeys("MARSHAL · STOP · BRAKES (W)"), "MARSHAL · STOP · BRAKES");
  assert.equal(withoutKeys("MARSHAL · STOP · ATTACH WITH SPACE"), "MARSHAL · STOP · ATTACH");
});
