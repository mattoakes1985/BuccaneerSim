import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { Airfield } from "./airfieldGeometry.ts";
import { stepAutonomousAircraft } from "./autonomousAircraft.ts";
import { BADGER_ID, BADGER_STYLE, createBadgerPatrol } from "./badgerPatrol.ts";
import { BEAR_ID, createBearPatrol, meetShip } from "./bearPatrol.ts";
import { carrierPose } from "./carrier.ts";
import { createMeasures } from "./measures.ts";
import { createMorayAirTraffic } from "./morayAirTraffic.ts";
import { createMorayRadio, morayRadarSpec } from "./morayRadio.ts";
import { liveBetweenFlights, newWorld, restoreWorld, saveWorld, type World } from "./morayWorld.ts";
import type { SentRadio } from "./radioNetwork.ts";
import { transmissionCaption } from "./radioStations.ts";
import { createFlightState, type FlightState } from "./simulation.ts";
import { createSovietState, loseAircraft, replaceAircraft, stepSoviets, type SovietState } from "./sovietForces.ts";
import { readSignals } from "./sovietSignals.ts";
import { createStores } from "./stores.ts";
import { createTerrainStore, type TerrainManifest } from "./terrain.ts";
import { createTheatreState, stepTheatre } from "./theatre.ts";

const field: Airfield = JSON.parse(readFileSync(new URL("./airfields/lossiemouth.json", import.meta.url), "utf8"));
const manifest = JSON.parse(readFileSync(new URL("./terrainManifest.json", import.meta.url), "utf8")) as TerrainManifest;
const bytes = readFileSync(new URL("../public/terrain/overview.bin", import.meta.url));
const terrain = createTerrainStore(manifest, new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2));
const FEET = 0.3048, NM = 1852;

test("a visit comes in fast and low over Ark Royal, flies smoothly and leaves radar range", () => {
  const STEP = 1 / 30;
  for (const seed of [0, 1, 2, 3]) for (const visit of [0, 1]) {
    const badger = createBadgerPatrol(0, seed), start = visit * 2500;
    if (visit) { badger.route = meetShip(badger, seed, visit, start, BADGER_STYLE); badger.waypoint = 0; }
    let nearest = Infinity, passHeight = Infinity, last = badger.waypoint;
    for (let i = 1; i <= 5000 / STEP && !(badger.waypoint === 0 && last === 5); i++) {
      last = badger.waypoint;
      const { altitude, heading } = badger;
      stepAutonomousAircraft(badger, STEP);
      assert.ok(Math.abs(Math.sin(badger.heading - heading)) / STEP < 0.04 && Math.abs(badger.altitude - altitude) / STEP < 12.5);
      assert.ok(badger.altitude > 500 * FEET);
      const ship = carrierPose(start + i * STEP), range = Math.hypot(badger.north - ship.north, badger.east - ship.east);
      nearest = Math.min(nearest, range);
      if (range < 2.5 * NM) passHeight = Math.min(passHeight, badger.altitude);
    }
    assert.ok(nearest < 2.5 * NM && passHeight < 1100 * FEET, `seed ${seed} visit ${visit}: ${nearest} m, ${passHeight / FEET} ft`);
    assert.ok(Math.hypot(badger.north, badger.east) / NM > morayRadarSpec.rangeNm + 5);
  }
});

/** The Bear and the Badger with nobody to meet them. */
function alone(seed: number, seconds: number, watch: (soviet: SovietState, badger: ReturnType<typeof createBadgerPatrol>, t: number) => void) {
  const bear = createBearPatrol(0, seed), badger = createBadgerPatrol(undefined, seed), measures = createMeasures();
  const soviet = createSovietState(seed, bear.route.map(w => ({ ...w })), bear.waypoint, 0, 0, badger);
  for (let t = 1; t <= seconds; t++) {
    for (let i = 0; i < 4; i++) { stepAutonomousAircraft(bear, 0.25); stepAutonomousAircraft(badger, 0.25); }
    stepSoviets(soviet, { time: t, seconds: 1, bear, badger, measures, heat: { tension: 0 }, fighters: [] });
    watch(soviet, badger, t);
  }
  return soviet;
}

test("it waits out of sight, then comes for reasons of its own, and never over the coast", () => {
  const did = new Set<string>(), first: number[] = [];
  for (let seed = 1; seed <= 6; seed++) {
    let came = 0;
    alone(seed, 5 * 3600, ({ badger: plan }, badger, t) => {
      did.add(plan.aim);
      const range = Math.hypot(badger.north, badger.east) / NM;
      if (range < morayRadarSpec.rangeNm) came ||= t;
      if (t % 5 === 0) assert.equal(terrain.coarseHeight(badger.east, badger.north), 0, `seed ${seed}, ${t} s`);
    });
    first.push(came);
  }
  assert.deepEqual([...did].sort(), ["ark", "pass", "probe", "rest"]);
  assert.ok(first.every(t => t > 6 * 60) && new Set(first).size > 3, first.join());
});

test("the staff ashore say which type it was", () => {
  const soviet = alone(2, 6 * 3600, () => {}), said = readSignals({ ...soviet, leftAt: 0 }, undefined, 12).map(s => s.text);
  const by = (type?: string) => soviet.notes.filter(n => n.by === type).length;
  assert.ok(by("badger") > 0 && by() > 0);
  assert.equal(said.filter(l => /Badger/.test(l)).length, by("badger"));
  assert.ok(!said.some(l => /Badger/.test(l) && /Bear/.test(l)));
});

test("radar cannot name it until the player has seen it, and nobody then calls it a Bear", () => {
  const badger = createBadgerPatrol(0), radio = createMorayRadio(field, () => 0), base = createFlightState("airborne", 0), heard: SentRadio[] = [];
  for (let i = 1; i <= 90 * 30; i++) {
    const time = i / 30;
    stepAutonomousAircraft(badger, 1 / 30);
    const close = time > 50, north = badger.north + (close ? 300 : 9000), altitude = badger.altitude;
    const flight: FlightState = { ...base, simulationTime: time, positionNed: { x: north, y: badger.east, z: -altitude }, altitudeMeters: altitude, heightAboveGroundMeters: altitude, onGround: false,
      velocityNed: { x: Math.cos(badger.heading) * badger.speed, y: Math.sin(badger.heading) * badger.speed, z: 0 } };
    radio.observe(flight, () => [{ id: BADGER_ID, state: badger }], undefined, undefined, false, undefined, false, {});
    if (!close) assert.equal(radio.recognised(BADGER_ID), false);
    const call = radio.next(time, { busy: false, routine: true });
    if (call) heard.push(call);
  }
  const lines = heard.map(transmissionCaption).join("\n");
  assert.match(lines, /contact, bearing/i);
  assert.match(lines, /One Soviet Badger/);
  assert.match(lines, /Roger, Soviet Badger/);
  assert.doesNotMatch(lines, /Bear\b/);
  assert.ok(radio.recognised(BADGER_ID));
});

test("a pair seeing off the Bear is sent on to a Badger, but only once it is clear of the Bear", () => {
  const [leader, wingman] = createMorayAirTraffic().map(a => a.state), state = createTheatreState();
  const options = { base: { north: 0, east: 0 }, leader: "a", wingman: "b", friendly: () => false };
  const at = { north: 60_000, east: 40_000 }, mission = { target: BEAR_ID, ...at, altitude: 5000, northMps: 0, eastMps: 0, seen: 60, recall: true, inbound: false };
  for (const a of [leader, wingman]) { Object.assign(a, at); a.sortie!.leg = "away"; }
  leader.sortie!.mission = mission;
  Object.assign(state, { readiness: "out", target: BEAR_ID, vectored: true });
  let bearNorth = at.north + 300;
  const step = (from: number, to: number) => { for (let time = from; time <= to; time++) stepTheatre(state, options, { time, identified: () => false,
    tracks: [{ id: BADGER_ID, north: 60_000 - 200 * time, east: 0, altitude: 3000, northMps: -200, eastMps: 0, seenAt: time, live: true }],
    aircraft: id => id === "a" ? leader : id === "b" ? wingman : id === BEAR_ID ? { ...leader, north: bearNorth } : undefined }); };
  step(1, 40);
  assert.equal(state.target, BEAR_ID, "still beside it");
  bearNorth += 5000;
  step(41, 42);
  assert.equal(state.target, BADGER_ID);
  assert.equal(leader.sortie!.mission!.target, BADGER_ID);
  assert.equal(leader.sortie!.mission!.recall, false);
});

const keep = (world: World) => { const { saved, time, cruiser } = world, stores = createStores("contact");
  return saveWorld(world, { time, aircraft: world.aircraft, ships: stores.ships, cruiser: cruiser!, stocks: { fuelStockKg: 1000, storeStock: 4 }, theatre: saved!.theatre, soviet: saved!.soviet, measures: saved!.measures, radio: saved!.radio }); };

test("the saved world keeps it, and a world from before there were Badgers gets its first one", () => {
  const world = newWorld(5);
  world.time = 1000;
  liveBetweenFlights(world, 0.4);
  const text = keep(world), again = restoreWorld(text)!;
  assert.deepEqual(JSON.parse(JSON.stringify(again.saved!.soviet)), JSON.parse(JSON.stringify(world.saved!.soviet)));
  const place = (w: World) => { const { north, east } = w.aircraft.find(a => a.id === BADGER_ID)!.state; return [north, east]; };
  assert.deepEqual(place(again), place(world));

  const old = JSON.parse(text);
  delete old.soviet.badger;
  delete old.aircraft[BADGER_ID];
  const opened = restoreWorld(JSON.stringify(old))!;
  assert.equal(opened.saved!.soviet.badger.aim, "rest");
  assert.ok(opened.saved!.soviet.badger.until > old.soviet.age);
  assert.equal(opened.saved!.soviet.bear.aim, old.soviet.bear.aim, "nothing else is lost");
});

test("one shot down is blamed on whoever did it, and another comes much later from far away", () => {
  const badger = createBadgerPatrol(100, 1), soviet = createSovietState(1, undefined, undefined, 0, 0, badger), measures = createMeasures(), bear = { ...soviet.bear };
  assert.equal(soviet.badger.aim, "ark");
  loseAircraft(soviet, { measures, heat: { tension: 0 } }, BADGER_ID, badger);
  assert.equal(measures.encounters[0].who, BADGER_ID);
  assert.ok(measures.trust < 0.5 && soviet.badger.aim === "rest" && soviet.badger.until > 3600);
  assert.deepEqual(soviet.bear, bear);
  assert.match(readSignals(soviet)[0].text, /shot down a Soviet Badger/);
  const next = replaceAircraft({ ...badger, down: true });
  assert.ok(!next.down && Math.hypot(next.north, next.east) / NM > morayRadarSpec.rangeNm && next.altitude === BADGER_STYLE.cruise);
});

test("a link can bring it close and keep the Bear away", () => {
  const { aircraft } = newWorld(1, { badger: 0 }), far = (id: string) => { const { north, east } = aircraft.find(a => a.id === id)!.state; return Math.hypot(north, east) / NM; };
  assert.ok(far(BADGER_ID) < morayRadarSpec.rangeNm && far(BEAR_ID) > 300);
});
