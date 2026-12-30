import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { Airfield } from "./airfieldGeometry.ts";
import { carrierPose } from "./carrier.ts";
import { FLEET, shipMotion } from "./fleet.ts";
import { createMorayAirTraffic } from "./morayAirTraffic.ts";
import { createMorayRadio } from "./morayRadio.ts";
import { createMorayTheatre } from "./morayTheatre.ts";
import { BEAR_ID } from "./bearPatrol.ts";
import { stepSortie } from "./aiSortie.ts";
import { radarSees } from "./radarSensor.ts";
import { transmissionCaption } from "./radioStations.ts";
import { createFlightState, neutralControls, type FlightState } from "./simulation.ts";
import { createSimulationSession } from "./simulationSession.ts";
import { CRUISER_ID, createCruiser, stepSurfaceShip, SURFACE_TARGET_HEIGHT, surfaceSearchSpec } from "./sovietCruiser.ts";
import { createStores } from "./stores.ts";
import { stepAutonomousAircraft } from "./autonomousAircraft.ts";
import { createTerrainStore, type TerrainManifest } from "./terrain.ts";

const field: Airfield = JSON.parse(readFileSync(new URL("./airfields/lossiemouth.json", import.meta.url), "utf8"));
const manifest = JSON.parse(readFileSync(new URL("./terrainManifest.json", import.meta.url), "utf8")) as TerrainManifest;
const bytes = readFileSync(new URL("../public/terrain/overview.bin", import.meta.url));
const terrain = createTerrainStore(manifest, new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2));
const ground = (north: number, east: number) => terrain.coarseHeight(east, north);
const NIMROD = "aircraft:nimrod-patrol-1", STEP = 1 / 30, NM = 1852;

for (const close of [false, true]) test(`the cruiser stays at sea and clear of other ships${close ? " when it starts close" : ""}`, () => {
  const ship = createCruiser(close);
  for (let t = 0; t < 9000; t += 10, stepSurfaceShip(ship, 10)) {
    const { north, east } = ship.motion;
    for (const [n, e] of [[0, 0], [1500, 0], [-1500, 0], [0, 1500], [0, -1500]]) assert.equal(ground(north + n, east + e), 0);
    const carrier = carrierPose(t);
    assert.ok(Math.hypot(north - carrier.north, east - carrier.east) > 300);
    for (const other of FLEET) { const at = shipMotion(other, t); assert.ok(Math.hypot(north - at.north, east - at.east) > 1000, other.id); }
  }
});

test("what the Nimrod can see depends on its height, range and the land between", () => {
  const sees = (altitude: number, miles: number, land = ground) =>
    radarSees({ ...surfaceSearchSpec, site: { north: 20_000, east: 30_000, altitude } }, { north: 20_000, east: 30_000 + miles * NM, altitude: SURFACE_TARGET_HEIGHT }, land);
  assert.equal(sees(900, 25), true);
  assert.equal(sees(30, 25), false, "below the horizon at 100 ft");
  assert.equal(sees(30, 12), true);
  assert.equal(sees(900, 45), false, "beyond its range");
  assert.equal(sees(900, 25, (_n, e) => e > 50_000 && e < 55_000 ? 900 : 0), false, "behind a hill");
});

/** Flies a listener against the real Nimrod and cruiser, with nothing else about. */
function search(seconds: number, close: boolean, listener: (t: number, ship: { north: number; east: number }) => { north: number; east: number; altitude: number }, nimrodHeight = 900) {
  const nimrod = createMorayAirTraffic().find(a => a.id === NIMROD)!.state, ship = createCruiser(close);
  nimrod.altitude = nimrodHeight;
  nimrod.route = nimrod.route.map(w => ({ ...w, altitude: nimrodHeight }));
  const radio = createMorayRadio(field, ground), base = createFlightState("airborne", 0);
  const lines: string[] = [], pictures: string[] = [];
  let truth = 0;
  for (let i = 1; i <= seconds / STEP; i++) {
    const time = i * STEP;
    stepAutonomousAircraft(nimrod, STEP);
    stepSurfaceShip(ship, STEP);
    const { north, east, altitude } = listener(time, ship.motion);
    const flight: FlightState = { ...base, simulationTime: time, positionNed: { x: north, y: east, z: -altitude }, velocityNed: { x: 0, y: 0, z: 0 }, altitudeMeters: altitude, heightAboveGroundMeters: altitude, onGround: false };
    radio.observe(flight, () => [{ id: NIMROD, state: nimrod }], () => [{ id: CRUISER_ID, state: ship }]);
    const call = radio.next(time, { busy: false, routine: true });
    if (call) {
      lines.push(transmissionCaption(call));
      if (!truth && call.text.includes("on the surface")) truth = Math.hypot(ship.motion.north - north, ship.motion.east - east) / NM;
    }
    if (i % 300 === 0) pictures.push(radio.picture());
  }
  return { lines, pictures, truth };
}
const offshore = () => ({ north: 4500, east: 6000, altitude: 600 });

test("the Nimrod reports an unknown ship and Moray Radar gives the player its bearing and range", () => {
  const { lines, pictures, truth } = search(300, false, offshore);
  const found = lines.indexOf("Mariner One: Moray Radar, Mariner One, unidentified surface contact.");
  assert.ok(found >= 0, lines.join("\n"));
  const report = /^Moray Radar: Jackal One, Moray Radar\. New contact, bearing 0[34]\d range (\d+) miles, on the surface\. Unidentified\. Investigate\.(?: Steer \d{3}\.)?$/.exec(lines[found + 1]);
  assert.ok(report && Math.abs(Number(report[1]) - truth) <= 1, `${lines[found + 1]} (${truth})`);
  assert.equal(lines.filter(l => l.includes("surface contact")).length, 1);
  assert.match(pictures.at(-1)!, /Unidentified: 0[34]\d° true, \d+ NM, on the surface/);
  assert.ok(![...lines, ...pictures].join().includes("cruiser"));
});

test("a Nimrod too low to see over the horizon reports nothing", () => {
  const { lines, pictures } = search(120, false, offshore, 5);
  assert.ok(!lines.some(l => l.includes("surface")) && !pictures.join().includes("surface"));
});

for (const close of [false, true]) test(`flying out to it identifies it, and reports then use its name${close ? " (close start)" : ""}`, () => {
  let at = offshore();
  const { lines, pictures } = search(close ? 240 : 600, close, (_t, ship) => {
    const n = ship.north - at.north, e = ship.east - at.east, range = Math.hypot(n, e), step = range > 1500 ? 200 * STEP / range : 0;
    return at = { north: at.north + n * step, east: at.east + e * step, altitude: 1200 };
  });
  const seen = lines.indexOf("Jackal One: Moray Radar, Jackal One, visual with your surface contact. One Soviet cruiser, Sverdlov class.");
  assert.ok(seen > lines.findIndex(l => l.includes("on the surface. Unidentified")) && lines.some(l => l.includes("on the surface. Unidentified")), lines.join("\n"));
  assert.equal(lines[seen + 1], "Moray Radar: Jackal One, Moray Radar. Roger, Soviet cruiser. Keep your distance.");
  assert.ok(!lines.slice(seen + 2).some(l => /Unidentified|urgent|Traffic/.test(l)), lines.join("\n"));
  assert.match(pictures.at(-1)!, /Soviet cruiser: \d{3}° true, (less than )?1 NM, on the surface/);
});

test("a fast pass hears what the ship is before reaching it, however busy the radio", () => {
  // 220 m/s straight over the ship from 8 NM out, starting at different points in the radio traffic.
  for (const wait of [60, 80, 100, 120, 140, 160]) {
    const aircraft = createMorayAirTraffic(0, 200, 1), ship = createCruiser(), theatre = createMorayTheatre(field, ground, 1), base = createFlightState("airborne", 0);
    const find = (id: string) => aircraft.find(a => a.id === id)?.state;
    let heard: number | undefined;
    for (let i = 1; i <= (wait + 130) / STEP; i++) {
      const time = i * STEP, { motion } = ship;
      for (const { state } of aircraft) state.sortie ? stepSortie(state, STEP, undefined, find) : stepAutonomousAircraft(state, STEP);
      stepSurfaceShip(ship, STEP);
      const away = Math.max(0, time - wait) * 220 - 8 * NM;
      const flight: FlightState = { ...base, simulationTime: time, positionNed: { x: motion.north + away, y: motion.east, z: -1500 }, velocityNed: { x: 220, y: 0, z: 0 }, altitudeMeters: 1500, heightAboveGroundMeters: 1500, onGround: false };
      theatre.observe(flight, () => aircraft, () => [{ id: CRUISER_ID, state: ship }]);
      if (theatre.next(time, { busy: false, routine: true })?.text.includes("One Soviet cruiser")) heard ??= away / NM;
    }
    assert.ok(heard !== undefined && heard < 0, `started at ${wait} s, heard ${heard} NM past the ship`);
  }
});

test("the cruiser is a session entity that steams with the clock, is not one of the practice ships and starts afresh", () => {
  const cruiser = createCruiser(), start = cruiser.motion, stores = createStores("free");
  const session = createSimulationSession(createFlightState("airborne", 0), stores, true);
  session.addShip(CRUISER_ID, cruiser);
  session.advance(neutralControls, 0.1, { groundHeightMetres: () => 0 }, () => 0);
  const state = session.registry.get(CRUISER_ID)!.state as typeof cruiser;
  assert.ok(Math.abs(state.trackTime - session.clock.seconds) < 1e-9 && state.trackTime > 0);
  assert.notDeepEqual(state.motion, start);
  assert.deepEqual(cruiser.motion, start);
  assert.ok(!stores.ships.some(s => String(s.id) === cruiser.id));
});

test("the cruiser and the Phantom scramble run together, and the Phantoms are sent only after the Bear", () => {
  const aircraft = createMorayAirTraffic(0, 200, 1), ship = createCruiser(), theatre = createMorayTheatre(field, ground, 1);
  const find = (id: string) => aircraft.find(a => a.id === id)?.state, base = createFlightState("airborne", 0);
  const lines: string[] = [], targets = new Set<string>();
  let at = offshore();
  for (let i = 1; i <= 900 / STEP; i++) {
    const time = i * STEP, n = ship.motion.north - at.north, e = ship.motion.east - at.east, range = Math.hypot(n, e), step = range > 1500 ? 200 * STEP / range : 0;
    at = { north: at.north + n * step, east: at.east + e * step, altitude: 1500 };
    for (const { state } of aircraft) state.sortie ? stepSortie(state, STEP, { ...at, speed: step ? 200 : 0 }, find) : stepAutonomousAircraft(state, STEP);
    stepSurfaceShip(ship, STEP);
    const flight: FlightState = { ...base, simulationTime: time, positionNed: { x: at.north, y: at.east, z: -at.altitude }, velocityNed: { x: n * step / STEP / range, y: e * step / STEP / range, z: 0 }, altitudeMeters: at.altitude, heightAboveGroundMeters: at.altitude, onGround: false };
    theatre.observe(flight, () => aircraft, () => [{ id: CRUISER_ID, state: ship }]);
    const call = theatre.next(time, { busy: false, routine: true });
    if (call) lines.push(transmissionCaption(call));
    if (theatre.state.target) targets.add(theatre.state.target);
    assert.ok(!(CRUISER_ID in theatre.state.contacts));
  }
  assert.deepEqual([...targets], [BEAR_ID]);
  for (const text of ["Scramble, scramble", "unidentified surface contact", "on the surface. Unidentified. Investigate", "One Soviet cruiser", "Roger, Soviet cruiser"])
    assert.ok(lines.some(l => l.includes(text)), `"${text}" missing in:\n${lines.join("\n")}`);
  if (process.env.SHOW) console.log(lines.join("\n"));
});
