import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { Airfield } from "./airfieldGeometry.ts";
import { stepAutonomousAircraft } from "./autonomousAircraft.ts";
import { BEAR_ID, createBearPatrol, planBearVisits, type BearPlan } from "./bearPatrol.ts";
import { carrierPose } from "./carrier.ts";
import { createMorayRadio, morayRadarSpec } from "./morayRadio.ts";
import type { SentRadio } from "./radioNetwork.ts";
import { transmissionCaption } from "./radioStations.ts";
import { createFlightState, type FlightState } from "./simulation.ts";

const field: Airfield = JSON.parse(readFileSync(new URL("./airfields/lossiemouth.json", import.meta.url), "utf8"));
const STEP = 1 / 30, FEET = 0.3048, NM = 1852;

test("every visit descends to pass near Ark Royal, turns smoothly and leaves radar range before coming back", () => {
 for (const seed of [0, 1, 2, 3]) {
  const bear = createBearPatrol(0, seed);
  const plan: BearPlan = { seed, visit: 0, waypoint: bear.waypoint };
  let nearest = Infinity, passHeight = Infinity, farthest = 0;
  const passes: number[] = [];
  for (let i = 1; i <= 14_000 / STEP; i++) {
    const { heading, altitude, bank, pitch } = bear;
    stepAutonomousAircraft(bear, STEP);
    const turned = Math.atan2(Math.sin(bear.heading - heading), Math.cos(bear.heading - heading));
    assert.ok(Math.abs(turned) / STEP < 0.04 && Math.abs(bear.altitude - altitude) / STEP < 12.5);
    assert.ok(Math.abs(bear.bank! - bank!) / STEP < 0.061 && Math.abs(bear.pitch! - pitch!) / STEP < 0.011 && Math.abs(bear.bank!) <= bear.maxBank! + 1e-9);
    assert.ok(bear.altitude > 1200 * FEET);
    const ship = carrierPose(i * STEP), range = Math.hypot(bear.north - ship.north, bear.east - ship.east);
    nearest = Math.min(nearest, range);
    if (range < 2.5 * NM) passHeight = Math.min(passHeight, bear.altitude);
    if (plan.waypoint === 3 && bear.waypoint === 4) {
      // The ship is somewhere else every time.
      assert.ok(nearest < 2.5 * NM, `seed ${seed} visit ${plan.visit}: ${nearest} m`);
      // Sourced: an overflight at 1,500 ft.
      assert.ok(passHeight < 1700 * FEET, `${passHeight / FEET} ft`);
      passes.push(ship.east);
      nearest = passHeight = Infinity;
    }
    planBearVisits(bear, plan, i * STEP);
    farthest = Math.max(farthest, Math.hypot(bear.north, bear.east) / NM);
  }
  assert.ok(farthest > morayRadarSpec.rangeNm + 5 && passes.length >= 4 && Math.max(...passes) - Math.min(...passes) > 10_000, `${farthest} NM, ${passes}`);
 }
});

/** Flies a listener against the real Bear and radar, with nothing else in the air. */
function intercept(seconds: number, listener: (t: number, bear: ReturnType<typeof createBearPatrol>) => { north: number; east: number; altitude: number }) {
  const bear = createBearPatrol(), radio = createMorayRadio(field, () => 0);
  const base = createFlightState("airborne", 0);
  const heard: SentRadio[] = [], pictures = new Map<number, string>(), recognised: number[] = [];
  for (let i = 1; i <= seconds / STEP; i++) {
    const time = i * STEP;
    stepAutonomousAircraft(bear, STEP);
    const { north, east, altitude } = listener(time, bear);
    const flight: FlightState = { ...base, simulationTime: time, positionNed: { x: north, y: east, z: -altitude }, velocityNed: { x: Math.cos(bear.heading) * bear.speed, y: Math.sin(bear.heading) * bear.speed, z: 0 }, altitudeMeters: altitude, heightAboveGroundMeters: altitude, onGround: false };
    radio.observe(flight, () => [{ id: BEAR_ID, state: bear }]);
    const call = radio.next(time, { busy: false, routine: true });
    if (call) heard.push(call);
    if (i % 300 === 0) pictures.set(Math.round(time), radio.picture());
    if (radio.recognised(BEAR_ID)) recognised.push(time);
  }
  return { heard, lines: heard.map(transmissionCaption), pictures, recognised };
}

test("radar reports a stranger at long range and does not name it to a pilot who stays away", () => {
  const { lines, pictures, recognised } = intercept(400, () => ({ north: 4500, east: 6000, altitude: 600 }));
  const reports = lines.filter(l => /contact, bearing/i.test(l));
  assert.equal(reports.length > 0, true);
  assert.match(reports[0], /New contact, bearing \d{3} range \d\d miles, angels \d+ heading \d{3}\. Unidentified\. Investigate\.( Steer \d{3}\.)?/);
  assert.ok(!lines.join().includes("Bear") && ![...pictures.values()].join().includes("Bear"));
  assert.match(pictures.get(60)!, /Unidentified: \d{3}° true/);
  assert.equal(recognised.length, 0);
});

test("closing brings updates, and flying alongside identifies it for everyone", () => {
  // Climb out towards it at 200 m/s, then hold 200 m off its wing.
  let at = { north: 4500, east: 6000, altitude: 600 }, joined = false;
  const { heard, lines, pictures, recognised } = intercept(420, (_t, bear) => {
    const n = bear.north - at.north, e = bear.east - at.east, range = Math.hypot(n, e);
    joined ||= range < 500;
    at = joined ? { north: bear.north, east: bear.east - 400, altitude: bear.altitude }
      : { north: at.north + n / range * 200 * STEP, east: at.east + e / range * 200 * STEP, altitude: at.altitude + Math.max(-20, Math.min(20, bear.altitude - at.altitude)) * STEP };
    return at;
  });
  const updates = heard.filter(c => c.text.includes("Unidentified contact, bearing"));
  assert.ok(updates.length >= 2 && updates.length <= 6, lines.join("\n"));
  const miles = updates.map(c => Number(/range (\d+)/.exec(c.text)![1]));
  assert.deepEqual(miles, [...miles].sort((a, b) => b - a));
  const report = lines.indexOf("Jackal One: Moray Radar, Jackal One, visual with your contact. One Soviet Bear.");
  assert.ok(report > 0, lines.join("\n"));
  assert.equal(lines[report + 1], "Moray Radar: Jackal One, Moray Radar. Roger, Soviet Bear. Stay with it.");
  assert.equal(lines.filter(l => l.includes("visual with")).length, 1);
  assert.ok(!lines.slice(report + 2).some(l => /Unidentified/.test(l)));
  assert.ok(recognised.length > 0 && ![...pictures.entries()].some(([t, p]) => t > recognised[0] && p.includes("Unidentified")));
});

test("once it has gone, the next visit is a new unknown contact", () => {
  let seen = 0;
  const { lines } = intercept(2600, (t, bear) => {
    // Alongside for a while, then back near Lossiemouth.
    if (t > 60 && t < 120) { seen++; return { north: bear.north, east: bear.east - 500, altitude: bear.altitude }; }
    return { north: 4500, east: 6000, altitude: 1500 };
  });
  assert.ok(seen > 0);
  const named = lines.findIndex(l => l.includes("Roger, Soviet Bear"));
  const again = lines.findIndex((l, i) => i > named && l.includes("Unidentified. Investigate."));
  assert.ok(named > 0 && again > named, lines.join("\n"));
});
