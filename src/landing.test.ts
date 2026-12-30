import assert from "node:assert/strict";
import test from "node:test";
import { offset } from "./airfieldGeometry.ts";
import { stepSortie, type OtherTraffic } from "./aiSortie.ts";
import type { AutonomousAircraft } from "./autonomousAircraft.ts";
import { facing, findLanding, landingRunways, nearestFields, shortName, type LandingRunway } from "./landing.ts";
import { createNavRadio } from "./navRadio.ts";
import { headingText, type FieldId } from "./navigator.ts";
import { createMorayTheatre } from "./morayTheatre.ts";
import { createPhantomPair } from "./phantomPatrol.ts";
import { AIR_START, region } from "./scenario.ts";
import type { FlightState } from "./simulation.ts";
import { landingRun, runwayApproach, runwayReadout, startMoray } from "./sortie.ts";
import { createStores } from "./stores.ts";

const [lossie, kinloss, inverness] = region.airfields;
const all = region.airfields.flatMap(f => landingRunways(f));
const pick = (id: string) => findLanding(region.airfields, id)!;
/** On the glide slope, `range` metres short of the aiming point. */
function onFinal({ field, runway }: LandingRunway, range = 3200, right = 0): FlightState {
  const f = startMoray("lossie-final", field, AIR_START, undefined, 0, runway);
  const [east, north] = offset(runway.centre, runway.heading, -runway.length / 2 + runway.displaced[0] + 300 - range, right);
  const altitudeMeters = field.elevation + 2.58 + range * Math.tan(Math.PI / 60);
  return { ...f, altitudeMeters, positionNed: { x: north, y: east, z: -altitudeMeters } };
}

test("every airfield offers each runway end, the one into wind first", () => {
  assert.deepEqual(landingRunways(lossie).map(l => l.id), ["lossiemouth-28", "lossiemouth-23", "lossiemouth-05", "lossiemouth-10"]);
  assert.deepEqual(landingRunways(kinloss).map(l => l.id), ["kinloss-26", "kinloss-08"]);
  assert.deepEqual(landingRunways(inverness).map(l => l.id), ["inverness-24", "inverness-06"]);
  assert.equal(landingRunways(lossie, [-5, -5])[0].number, "05", "a north-easterly");
  assert.deepEqual(nearestFields(region.airfields, -6000, -13_000).map(f => f.id), ["kinloss", "lossiemouth", "inverness"]);
  assert.equal(findLanding(region.airfields, "kinloss-05"), undefined);
  assert.deepEqual(facing(lossie.runways[0], 1).displaced, [93, 0]);
});

test("guidance leads to every runway end by name", () => {
  for (const l of all) {
    const f = onFinal(l), a = runwayApproach(f, l.field, l.runway);
    assert.ok(a.final && a.line === "centre" && a.slopeCue === "level" && a.turn === "steady", l.id);
    assert.match(runwayReadout(f, a, headingText).text, new RegExp(`^${l.number} · 3\\.2 KM`));
    assert.equal(runwayApproach(onFinal(l, 2500, 80), l.field, l.runway).turn, "left");
    // The other end of the same strip is not being approached.
    const other = all.find(o => o.field === l.field && o !== l && o.runway.centre === l.runway.centre)!;
    assert.ok(!runwayApproach(f, l.field, other.runway).final);
    assert.ok(landingRun(f, l.field, l.runway)!.range > 3000 && !landingRun(f, l.field, other.runway));
    const stores = createStores("lossiemouth");
    stores.landing = l;
    const nav = createNavRadio(region.airfields, lossie), said = nav.update(f, stores, null)!;
    assert.match(said.caption, new RegExp("RWY " + l.number));
    assert.equal(said.keys.at(-1), "runway" + l.number, "the navigator says which runway");
    assert.match(nav.ask(l.field.id as FieldId, f, stores).caption, new RegExp("^RWY " + l.number));
  }
});

test("choosing another runway brings fresh directions at once", () => {
  const f = startMoray("airborne", lossie, AIR_START), stores = createStores("lossiemouth"), nav = createNavRadio(region.airfields, lossie);
  stores.landing = pick("lossiemouth-05");
  assert.match(nav.update(f, stores, null)!.caption, /^Lossie 05/);
  f.simulationTime += 1;
  stores.landing = pick("kinloss-26");
  assert.match(nav.update(f, stores, null)!.caption, /^Kinloss 26/);
});

test("a player landing on any runway at any moment never meets the Phantoms, and they still get home", () => {
  const STEP = 0.1, SPEED = 68;
  const step = ([a, b]: AutonomousAircraft[], player?: OtherTraffic) => { stepSortie(a, STEP, player, () => b); stepSortie(b, STEP, player, () => a); };
  const copy = (pair: AutonomousAircraft[]) => pair.map(s => ({ ...s, sortie: { ...s.sortie! } }));
  const pair = createPhantomPair(), closest: Record<string, number> = {}, interrupted: AutonomousAircraft[][] = [];
  for (let t = 0; t < 800; t += 20) {
    for (const l of all.filter(l => l.field === lossie)) {
      const flown = copy(pair), { runway: r } = l;
      // Twelve kilometres of final, then a roll to a stop two thirds of the way along.
      const start = -r.length / 2 + r.displaced[0] + 300;
      for (let s = 0, d = -12_000, speed = SPEED; s < 260; s += STEP) {
        if (d > 0) speed = Math.max(0, speed - 3 * STEP);
        d += speed * STEP;
        const [east, north] = offset(r.centre, r.heading, start + d), altitude = lossie.elevation + Math.max(0, -d * Math.tan(Math.PI / 60));
        const state = { ...onFinal(l), onGround: d >= 0, altitudeMeters: altitude, headingRadians: r.heading, positionNed: { x: north, y: east, z: -altitude } };
        step(flown, { north, east, altitude, speed, northMps: speed * Math.cos(r.heading), eastMps: speed * Math.sin(r.heading), landing: landingRun(state, lossie, r) });
        // Once it has stopped the player turns off.
        if (!speed) { if (t % 100 === 0) interrupted.push(flown); break; }
        for (const p of flown) if (p.phase !== "parked" && p.phase !== "taxi")
          closest[l.number] = Math.min(closest[l.number] ?? Infinity, Math.hypot(p.north - north, p.east - east, p.altitude - altitude));
      }
    }
    for (let i = 0; i < 20 / STEP; i++) step(pair);
  }
  for (const [number, metres] of Object.entries(closest)) assert.ok(metres > 150, `runway ${number}: ${Math.round(metres)} m`);
  if (process.env.SHOW) console.log(closest);
  for (const flown of interrupted) {
    let parked = false;
    for (let i = 0; i < 1100 / STEP && !parked; i++) { step(flown); parked = flown.every(p => p.sortie!.sorties > 0); }
    assert.ok(parked, "both land once the player is out of the way");
  }
});

test("the tower clears the player to join and land, in that order, on the runway they chose", () => {
  for (const id of ["lossiemouth-23", "kinloss-26", "inverness-24"]) {
    const l = pick(id), theatre = createMorayTheatre(lossie, () => 0), lines: string[] = [];
    // Straight in from 14 km, then a landing and a stop.
    for (let t = 0; t < 260; t += 0.25) {
      const range = 14_000 - 68 * t, f = onFinal(l, Math.max(range, -600));
      theatre.observe({ ...f, simulationTime: t, onGround: range < 0 }, () => [], () => [], l);
      const call = theatre.next(t, { busy: false, routine: true });
      if (call && !/radar/.test(call.stationId + call.recipientId)) lines.push(call.text);
    }
    const place = shortName(l.field), { number } = l;
    assert.deepEqual(lines, [`${place} Tower, Jackal One, inbound to land.`, `Jackal One, ${place} Tower, clear to join, runway two ${number === "23" ? "three" : number === "26" ? "six" : "four"}.`, "Clear to join, Jackal One.",
      "Jackal One, finals.", `Jackal One, ${place} Tower, clear to land.`, "Clear to land, Jackal One."]);
  }
});

test("an occupied runway delays the clearance, and it comes once the runway is clear", () => {
  const l = pick("lossiemouth-28"), theatre = createMorayTheatre(lossie, () => 0), lines: string[] = [];
  const phantom = (speed: number): AutonomousAircraft => ({ aircraftId: "phantom-fgr2", phase: "landing", north: l.runway.centre[1], east: l.runway.centre[0], altitude: lossie.elevation, heading: l.runway.heading, speed, route: [], waypoint: 0 });
  for (let t = 0; t < 60; t += 0.25) {
    theatre.observe({ ...onFinal(l, 4900 - 68 * t), simulationTime: t }, () => t < 20 ? [{ id: "aircraft:phantom-patrol-1", state: phantom(20) }] : [], () => [], l);
    const call = theatre.next(t, { busy: false, routine: true });
    if (call && !/radar/.test(call.stationId + call.recipientId)) lines.push(call.text);
  }
  assert.deepEqual(lines, ["Jackal One, finals.", "Jackal One, Lossie Tower, continue approach. Runway in use.", "Continuing approach, Jackal One.",
    "Jackal One, Lossie Tower, clear to land.", "Clear to land, Jackal One."]);
});

test("stepping through the runways leaves no clearances behind, and only the last choice is cleared", () => {
  // Overhead the field, so both towers are listening. Another flight's call keeps the radio busy while the player steps.
  const f = { ...startMoray("airborne", lossie, AIR_START), positionNed: { x: -3000, y: -5000, z: -900 }, altitudeMeters: 900 };
  const steps = ["lossiemouth-28", "lossiemouth-23", "lossiemouth-05", "lossiemouth-10", "kinloss-26", "kinloss-08"].map(pick);
  for (const pause of [0.5, 1, 3, 6]) for (const settle of [undefined, pick("lossiemouth-23")]) {
    const theatre = createMorayTheatre(lossie, () => 0), after: string[] = [], done = steps.length * pause;
    for (let t = 0; t < done + 60; t += 0.25) {
      theatre.observe({ ...f, simulationTime: t }, () => [], () => [], t < done ? steps[Math.floor(t / pause)] : settle);
      const call = theatre.next(t, { busy: false, routine: true });
      if (call && t > done && /tower/.test(call.stationId + call.recipientId)) after.push(call.text);
    }
    const joins = after.filter(l => l.includes("clear to join"));
    assert.deepEqual(joins, settle ? ["Jackal One, Lossie Tower, clear to join, runway two three."] : [], `${pause} s apart: ${after.join(" / ")}`);
    if (!settle) assert.deepEqual(after, []);
  }
});
