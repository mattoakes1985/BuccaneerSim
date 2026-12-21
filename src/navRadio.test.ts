import assert from "node:assert/strict";
import test from "node:test";
import { createNavRadio } from "./navRadio.ts";
import { createCarrierFlight, createFlightState, neutralControls, stepFlight } from "./simulation.ts";
import { createStores, strikeGuide } from "./stores.ts";
import { AIR_START, BASE, region } from "./scenario.ts";
import { carrierPose } from "./carrier.ts";

const start = () => createFlightState("airborne", 0, AIR_START);
const radio = () => createNavRadio(region.airfields, BASE);
const flat = () => 0;

test("spoken heading and miles describe the same target fix and preserve the chosen route", () => {
  const nav = radio(),
    stores = createStores(),
    flight = start();
  stores.objective = "lossiemouth";
  Object.assign(stores.ships[0].motion, { north: 4500, east: 1000 });
  const original = structuredClone(stores);
  const response = nav.ask("target", flight, stores);
  assert.equal(response.caption, "Alpha · 270° · 2.7 NM");
  assert.deepEqual(response.keys, [
    "alpha",
    "bearing",
    "digit2",
    "digit7",
    "digit0",
    "digit2",
    "point",
    "digit7",
    "miles",
  ]);
  assert.match(nav.ask("lossiemouth", flight, stores).caption, /Lossiemouth · 233° · 4.0 NM/);
  assert.match(nav.ask("kinloss", flight, stores).caption, /Kinloss · \d{3}° · \d+\.\d NM/);
  assert.deepEqual(stores, original);
});
test("say again repeats the previous fix while a fresh request follows the moving vessel", () => {
  const nav = radio(),
    stores = createStores(),
    flight = start();
  const original = nav.ask("target", flight, stores);
  Object.assign(stores.ships[0].motion, { north: 6352, east: 6000 });
  assert.deepEqual(nav.ask("repeat", flight, stores), original);
  assert.equal(nav.ask("target", flight, stores).caption, "Alpha · 000° · 1.0 NM");
});
test("Ark Royal answers use the moving ship, including when secured aboard", () => {
  const nav = radio(),
    stores = createStores(),
    flight = createCarrierFlight("approach");
  assert.deepEqual(nav.ask("ark", createCarrierFlight("deck"), stores).keys, ["aboard"]);
  flight.simulationTime = 135;
  const ship = carrierPose(135);
  flight.positionNed = { x: ship.north, y: ship.east - 18520, z: -100 };
  assert.equal(nav.ask("ark", flight, stores).caption, "Ark Royal · 090° · 10.0 NM");
  flight.carrier!.hookPosition = 0.5;
  assert.deepEqual(nav.ask("status", flight, stores).keys, ["gearDown", "hookMoving", "four"]);
});
test("quiet suppresses unsolicited calls, leaves commands available and resumes without stale events", () => {
  const nav = radio(),
    stores = createStores(),
    flight = start();
  const update = () => nav.update(flight, stores, strikeGuide(stores, flight, flat));
  const first = update()!;
  nav.ask("quiet", flight, stores);
  assert.deepEqual(nav.ask("repeat", flight, stores), first);
  stores.remaining = 2;
  assert.equal(update(), null);
  assert.deepEqual(nav.ask("status", flight, stores).keys, ["gearUp", "two"]);
  flight.simulationTime = 22;
  assert.equal(update(), null);
  assert.equal(nav.mode, "quiet");
  nav.ask("quiet", flight, stores);
  assert.equal(nav.mode, "normal");
  flight.simulationTime = 44;
  assert.equal(update()?.keys[0], "targetRight");
});
test("guided final gives distance calls with no flight changes and no talk over a fix", () => {
  const nav = radio(),
    stores = createStores("ark");
  let flight = createCarrierFlight("approach");
  const snapshot = structuredClone(flight);
  nav.ask("guide", flight, stores);
  assert.equal(nav.mode, "guided");
  nav.ask("ark", flight, stores);
  assert.equal(nav.update(flight, stores, null), null);
  assert.deepEqual(flight, snapshot);
  const calls: string[] = [];
  while (flight.simulationTime < 23) {
    flight = stepFlight(flight, neutralControls);
    const call = nav.update(flight, stores, null);
    if (call) calls.push(call.keys[0]);
  }
  for (const key of ["km", "halfKm", "shortFinal"])
    assert.equal(calls.filter((c) => c === key).length, 1, calls.join(","));
  nav.ask("guide", flight, stores);
  assert.equal(nav.mode, "normal");
});

test("guided run-in calls the range, while quiet mode still answers the next request", () => {
  const nav = radio(),
    flight = start(),
    stores = createStores();
  nav.ask("guide", flight, stores);
  flight.simulationTime = 5;
  const guide = { ...strikeGuide(stores, flight, flat), along: 1500, across: 0, range: 2778 };
  const call = nav.update(flight, stores, guide)!;
  assert.match(call.caption, /1.5 NM/);
  assert.deepEqual(call.keys.slice(-4), ["digit1", "point", "digit5", "miles"]);
  nav.ask("quiet", flight, stores);
  assert.equal(nav.update(flight, stores, { ...guide, onTarget: true }), null);
  assert.equal(nav.ask("status", flight, stores).keys[1], "four");
});

test("routine directions speak three digits, then add a relative clock cue and keep the bearing", () => {
  const nav = radio(),
    f = start(),
    stores = createStores("lossiemouth");
  f.headingRadians = 0;
  const ask = () => nav.update(f, stores, strikeGuide(stores, f, flat));
  const first = ask()!;
  assert.deepEqual(first.keys, ["lossiemouthLeft", "bearing", "digit2", "digit3", "digit3"]);
  assert.match(first.caption, /233°/);
  f.simulationTime += 19;
  const next = ask()!;
  assert.deepEqual(next.keys.slice(1), ["clock8", "bearing", "digit2", "digit3", "digit3"]);
  assert.match(next.caption, /8 o’clock/);
  f.simulationTime += 19;
  assert.deepEqual(ask()!.keys, first.keys);
});
test("follow-ups use fresh heading and closing speed for the requested place, without changing the objective", () => {
  const nav = radio(),
    f = start(),
    stores = createStores("free");
  nav.ask("lossiemouth", f, stores);
  f.headingRadians = (173 * Math.PI) / 180;
  assert.deepEqual(nav.ask("clock", f, stores).keys, ["clock2", "bearing", "digit2", "digit3", "digit3"]);
  assert.equal(nav.ask("turn", f, stores).keys[0], "comeRight");
  f.headingRadians = (233 * Math.PI) / 180;
  assert.equal(nav.ask("turn", f, stores).keys[0], "onCourse");
  assert.equal(nav.ask("eta", f, stores).keys[0], "closing");
  f.velocityNed.y = 200;
  assert.equal(nav.ask("eta", f, stores).keys[0], "opening");
  assert.equal(stores.objective, "free");
});
test("guided conversation confirms rolling out on course and respects an intervening request", () => {
  const nav = radio(),
    f = start(),
    stores = createStores("lossiemouth");
  const update = () => nav.update(f, stores, strikeGuide(stores, f, flat));
  nav.ask("guide", f, stores);
  f.simulationTime = 5;
  assert.ok(update()?.keys.includes("bearing"));
  f.headingRadians = (233 * Math.PI) / 180;
  f.simulationTime = 6;
  assert.equal(update(), null);
  f.simulationTime = 10;
  assert.equal(update()?.keys[0], "steady");
});

test("target dialogue reports damage and cycles past damaged contacts without spending stores", () => {
  const nav = radio(),
    flight = start(),
    stores = createStores("free");
  const ask = (key: "nextShip" | "damage" | "target") => nav.ask(key, flight, stores);
  assert.equal(ask("target").keys[0], "alpha");
  assert.deepEqual(ask("damage").keys, ["alpha", "afloat"]);
  stores.ships[0].hitAt = 1;
  assert.deepEqual(ask("damage").keys, ["alpha", "smoke"]);
  stores.ships[0].disabledAt = 2;
  stores.ships[1].hitAt = 3;
  assert.deepEqual(ask("damage").keys, ["alpha", "disabled"]);
  assert.equal(ask("nextShip").keys[0], "charlie");
  assert.equal(stores.objective, "target");
  assert.equal(stores.selected, "charlie");
  assert.equal(stores.remaining, 4);
  stores.remaining = 0;
  assert.deepEqual(ask("nextShip").keys, ["noStores"]);
  stores.ships[2].hitAt = 4;
  assert.deepEqual(ask("nextShip").keys, ["allHit"]);
});
