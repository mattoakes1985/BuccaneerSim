import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { Airfield } from "./airfieldGeometry.ts";
import { carrierPose } from "./carrier.ts";
import { createExercise, debriefText, exerciseMarks, exerciseStatus, exerciseTask, stepExercise, tasking, type ExerciseEvent, type Twist } from "./exercise.ts";
import { addResult, kindOdds, nextKind, readResults, record, termsFor, type ExerciseKind, type ExerciseResult } from "./exerciseResults.ts";
import { ARK_DRILL, RANGE_TARGET } from "./fleet.ts";
import { findLanding } from "./landing.ts";
import { pointChoices, START_POINT, type Task } from "./missionChoices.ts";
import { newWorld, restoreWorld, saveWorld } from "./morayWorld.ts";
import { createMorayTheatre } from "./morayTheatre.ts";
import { RANGE_MARKS, RANGE_SECONDS } from "./rangeExercise.ts";
import { RED_STARTS, seenFromNm, START_NM } from "./redExercise.ts";
import { createFlightState, type FlightState } from "./simulation.ts";
import { createStores, releaseStores, stepStores, strikeGuide } from "./stores.ts";

const load = (id: string): Airfield => JSON.parse(readFileSync(new URL(`./airfields/${id}.json`, import.meta.url), "utf8"));
const fields = [load("lossiemouth"), load("kinloss")], NM = 1852, FT = 0.3048;
const calm = { confidence: 0.5, tension: 0, trust: 0.5 };
const start = createFlightState("airborne", 0, { northMetres: 4500, eastMetres: 6000, altitudeMetres: 200 });
const seedFor = (kind: ExerciseKind, twist: Twist) => Array.from({ length: 80 }, (_, i) => i).find(i => createExercise(i, 0, fields, "shore", createStores("free"), kind).twist === twist)!;

function fly(kind: ExerciseKind, twist: Twist) {
  const stores = createStores("free"), exercise = createExercise(seedFor(kind, twist), 0, fields, "shore", stores, kind), said: string[] = [], results: ExerciseResult[] = [];
  stores.others.push(exercise.target);
  let flight: FlightState = start, time = 0;
  const assign = (task: Task) => {
    if (task.kind === "contact") Object.assign(stores, { objective: "contact", contact: task.contact });
    else if (task.kind === "strike") Object.assign(stores, { objective: "target", selected: task.ship });
    else if (task.kind === "land") Object.assign(stores, { objective: "lossiemouth", landing: findLanding(fields, task.runway) });
    else stores.objective = task.kind;
  };
  const hear = (events: ExerciseEvent[]) => { for (const e of events) { if (e.assign) assign(e.assign); if (e.say) said.push(e.say); if (e.result) results.push(e.result); } };
  assign(exerciseTask(exercise));
  hear([tasking(exercise)]);
  return {
    stores, exercise, said, assign, results, get flight() { return flight; },
    at(north: number, east: number, seconds: number, change: Partial<FlightState> = {}) {
      for (let i = 0; i < Math.round(seconds * 10); i++) {
        time += 0.1;
        stores.seconds = time;
        flight = { ...start, headingRadians: 0, ...change, simulationTime: time, positionNed: { x: north, y: east, z: -(change.heightAboveGroundMeters ?? 200) } };
        hear(stepExercise(exercise, flight, stores, fields, 0.1));
      }
    },
    /** One bomb, falling this far north of the mark in use, after coming round again from outside. */
    pass(missMetres: number) {
      const { north, east } = exercise.target.motion;
      this.at(north - 9000, east, 20);
      this.at(north - 5000, east, 1);
      if (said.at(-1)!.includes("Do not drop") && !this.press) return;
      this.drop(missMetres);
    },
    press: false,
    drop(missMetres: number) {
      const { north, east } = exercise.target.motion;
      stores.remaining--;
      this.at(north - 1000, east, 1);
      stores.impacts = [{ x: north + missMetres, y: east, z: 0 }];
      this.at(north, east, 0.1);
      stores.impacts = [];
      this.at(north + 500, east, 1);
    },
    land(id = "lossiemouth") {
      const [east, north] = fields.find(f => f.id === id)!.runways[0].centre;
      this.at(north, east, 1, { verticalSpeedMps: -2 });
      this.at(north, east, 1, { onGround: true, velocityNed: { x: 0, y: 0, z: 0 } });
      return debriefText(exercise.debrief!);
    },
  };
}

test("the marks stand on dry, level ground", () => {
  const manifest = JSON.parse(readFileSync(new URL("./terrainManifest.json", import.meta.url), "utf8"));
  const samples = new Int16Array(new Uint8Array(readFileSync(new URL("../public/terrain/overview.bin", import.meta.url))).buffer), side = Math.sqrt(samples.length);
  const spacing = manifest.cellMetres * manifest.chunkCells * manifest.chunksPerSide / (side - 1);
  for (const { north, east } of RANGE_MARKS) for (const dn of [-200, 0, 200]) for (const de of [-200, 0, 200]) {
    const raw = samples[Math.round((north + dn - manifest.southMetres) / spacing) * side + Math.round((east + de - manifest.westMetres) / spacing)];
    assert.ok(!(raw & 1) && raw > 0, `${north + dn} ${east + de} is land`);
  }
});

test("range: four passes, scored as they fall, then home", () => {
  const run = fly("range", "none");
  assert.deepEqual(exerciseTask(run.exercise), { kind: "strike", ship: RANGE_TARGET });
  assert.equal(exerciseMarks(run.exercise)[0].id, RANGE_TARGET);
  for (const miss of [40, -60, 5, 100]) run.pass(miss);
  assert.ok(run.said.includes("Tain. 40 metres, 12 o'clock."));
  assert.ok(run.said.includes("Tain. 60 metres, 6 o'clock."));
  assert.ok(run.said.includes("Tain. On the mark."));
  assert.equal(run.exercise.phase, "recover");
  const text = run.land();
  assert.match(text, /4 of 4 bombs scored/);
  assert.match(text, /✓ Average miss 51 m/);
  assert.deepEqual(run.results.map(r => [r.kind, r.met, r.of, Math.round(r.figure!)]), [["range", 3, 3, 51]]);
});

test("range: a fouled range must be left alone, and the tasking does not say it can happen", () => {
  const good = fly("range", "foul");
  assert.doesNotMatch(good.said[0], /foul|boat|second|change/i);
  for (let i = 0; i < 6 && good.exercise.phase === "attack"; i++) { good.pass(20); good.at(0, 0, 30); }
  assert.ok(good.said.includes("Tain. Range is clear. Carry on."));
  assert.match(good.land(), /✓ A fishing boat strayed/);
  const bad = fly("range", "foul");
  bad.press = true;
  for (let i = 0; i < 3; i++) bad.pass(20);
  assert.match(bad.land(), /✗ You dropped while a fishing boat/);
});

test("range: the mark can change, and each bomb is judged by the mark it was meant for", () => {
  const run = fly("range", "second");
  for (let i = 0; i < 4; i++) run.pass(20);
  assert.equal(run.exercise.range!.mark, RANGE_MARKS[1]);
  assert.match(run.land(), /✓ Average miss 20 m/);
});

test("range: extra bombs do not count, and time runs out", () => {
  const run = fly("range", "none");
  run.pass(20);
  run.drop(30);
  run.at(0, 0, RANGE_SECONDS);
  assert.match(run.said.at(-1)!, /closed/);
  const text = run.land();
  assert.match(text, /✗ 1 of 4 bombs scored/);
  assert.match(text, /More than one bomb on a pass/);
  assert.equal(run.results[0].figure, undefined);
});

test("range: no number of hits stops the mark", () => {
  const run = fly("range", "none");
  run.exercise.target.hits = 3; run.exercise.target.disabledAt = 1;
  run.at(0, 0, 0.1);
  assert.equal(run.exercise.target.disabledAt, Infinity);
});

test("red team: at every moment there is somewhere to start from, beyond her sight", () => {
  for (let t = 0; t < 7000; t += 100) {
    const ark = carrierPose(t);
    assert.ok(RED_STARTS.some(p => Math.hypot(p.north - ark.north, p.east - ark.east) / NM >= START_NM), `${t}`);
  }
});

/** Runs in from the start to a release at this height, along a straight line at 240 m/s. */
function attack(run: ReturnType<typeof fly>, feet: number) {
  const { start: from } = run.exercise.red!;
  run.at(from.north, from.east, 0.1);
  assert.equal(run.exercise.phase, "attack");
  const total = Math.hypot(from.north - run.exercise.target.motion.north, from.east - run.exercise.target.motion.east), heightAboveGroundMeters = feet * FT;
  for (let gone = 0; gone < total - 1200; gone += 240) {
    const { north, east } = run.exercise.target.motion, left = 1 - gone / total;
    run.at(north + (from.north - north) * left, east + (from.east - east) * left, 1, { heightAboveGroundMeters });
  }
  const ark = carrierPose(run.flight.simulationTime + 5);
  run.stores.drops.push({ impact: { x: ark.north, y: ark.east, z: 0, time: 5 }, at: run.stores.seconds });
  run.at(run.flight.positionNed.x, run.flight.positionNed.y, 6, { heightAboveGroundMeters });
}

test("red team: low gives little warning, high gives plenty", () => {
  const low = fly("red", "none"), high = fly("red", "none");
  assert.deepEqual(exerciseTask(low.exercise), { kind: "contact", contact: START_POINT });
  attack(low, 150); attack(high, 3000);
  assert.equal(low.exercise.phase, "recover");
  const good = low.land(), poor = high.land();
  assert.match(good, /✓ Your simulated bombs would have hit Ark Royal/);
  assert.match(good, /✓ She had \d+ seconds of warning/);
  assert.match(poor, /✗ She had \d+ seconds of warning/);
  assert.ok(low.results[0].figure! < high.results[0].figure!);
  assert.ok(seenFromNm(100) < seenFromNm(500));
});

test("red team: the frigate's part is only told afterwards", () => {
  const run = fly("red", "picket");
  attack(run, 150);
  assert.ok(run.said.every(s => !/frigate/i.test(s)));
  assert.match(run.land(), /frigate/i);
});

test("red team: no bomb can leave the aircraft, and tension does not move", () => {
  const run = fly("red", "none"), { stores } = run, over = { ...start, positionNed: { x: 20_000, y: 1000, z: -200 } }, before = stores.remaining;
  for (let i = 0; i < 300; i++) { releaseStores(stores, over, () => 0); stepStores(stores, over, () => 0); }
  assert.equal(stores.remaining, before);
  assert.equal(stores.rounds.some(r => r.bomb), false);
  assert.ok(stores.drops.length > 1);
  attack(run, 150);
  assert.ok(strikeGuide(stores, over, () => 0));
  const theatre = createMorayTheatre(fields[0], () => 0, 1);
  for (let t = 0; t < 30; t += 0.25) theatre.observe({ ...start, simulationTime: t }, () => [], () => []);
  assert.equal(theatre.state.tension, 0);
});

test("red team: a real task makes the bombs real again, and going back makes them safe", () => {
  const run = fly("red", "none");
  run.at(0, 0, 1);
  assert.equal(run.stores.simulated, true);
  run.assign({ kind: "strike", ship: "sverdlov-1" });
  run.at(0, 0, 0.1);
  assert.equal(run.stores.simulated, false);
  const now = { stores: run.stores, contacts: [], runways: [], carrier: true };
  assert.deepEqual(pointChoices(now, START_POINT).map(c => c.label), ["EXERCISE: GO TO THE START"]);
  run.assign(exerciseTask(run.exercise));
  run.at(0, 0, 0.1);
  assert.equal(run.stores.simulated, true);
  run.at(run.exercise.red!.start.north, run.exercise.red!.start.east, 0.1);
  assert.equal(run.stores.selected, ARK_DRILL);
  assert.ok(pointChoices(now, "ark-royal").some(c => c.label === "EXERCISE: ATTACK ARK ROYAL"));
});

test("results are kept in the saved world, and a bad one does not lose it", () => {
  const world = newWorld(1), result: ExerciseResult = { kind: "range", time: 0, met: 3, of: 4, figure: 62 };
  world.exercises = addResult(world.exercises, result);
  const theatre = createMorayTheatre(fields[0], () => 0, 1), stores = createStores("free");
  const text = saveWorld(world, { time: 5, aircraft: world.aircraft, ships: stores.ships, cruiser: world.cruiser!, stocks: { fuelStockKg: 1000, storeStock: 4 },
    theatre: theatre.state, radio: theatre.memory() });
  assert.deepEqual(restoreWorld(text)!.exercises, [result]);
  const older = JSON.parse(text);
  delete older.exercises;
  assert.deepEqual(restoreWorld(JSON.stringify(older))!.exercises, []);
  assert.deepEqual(readResults([result, { ...result, met: 9 }, null, { kind: "golf" }], 5), [result]);
});

test("the record compares with the last time and the best, and kinds take turns", () => {
  const results: ExerciseResult[] = [{ kind: "range", time: 1, met: 3, of: 3, figure: 40 }, { kind: "red", time: 2, met: 1, of: 3, lost: true }, { kind: "range", time: 3, met: 1, of: 3, figure: 90 }];
  assert.deepEqual(record(results, "range"), ["Last bombing range: 1 of 3, average miss 90 m.", "Best bombing range: average miss 40 m.", "Exercises flown before this: 3. Aircraft lost: 1."]);
  assert.deepEqual(record([], "range"), []);
  for (let seed = 0; seed < 20; seed++) assert.notEqual(nextKind(seed / 20, results, calm), "range");
});

test("instructions fit a phone, count the bombs, and say nothing about being seen", () => {
  const texts = new Set<string>();
  for (const [kind, twist] of [["ship", "none"], ["range", "foul"], ["range", "second"], ["red", "picket"], ["red", "diverted"]] as const) {
    const run = fly(kind, twist), note = () => { const s = exerciseStatus(run.exercise, run.stores); if (s) { texts.add(s.todo); if (s.next) texts.add(s.next); assert.ok(s.state !== "open" || s.mark); } };
    note();
    if (kind === "range") for (let i = 0; i < 4; i++) { run.pass(20); note(); run.at(0, 0, 14); note(); }
    if (kind === "red") { run.at(run.exercise.red!.start.north, run.exercise.red!.start.east, 0.1); note(); run.at(run.exercise.red!.start.north, run.exercise.red!.start.east, 13); note(); }
    run.land(); note();
  }
  for (const text of texts) { assert.ok(text.length <= 58, `${text} is ${text.length} long`); assert.doesNotMatch(text, /RADAR|SEEN|FRIGATE|SECOND MARK/); }
  assert.ok([...texts].some(t => /1 OF 4 DONE/.test(t)));
});

test("the state of the world shifts the odds and rules nothing out", () => {
  const bold = kindOdds({ ...calm, confidence: 0.9 }), tense = kindOdds({ ...calm, tension: 0.8 }), doubted = kindOdds({ ...calm, trust: 0.1 }), usual = kindOdds(calm);
  assert.ok(bold.red > usual.red && tense.range > usual.range && doubted.range > usual.range && doubted.ship < usual.ship);
  for (const odds of [bold, tense, doubted, usual, kindOdds({ confidence: 0, tension: 1, trust: 0 })]) assert.ok(Object.values(odds).every(o => o > 0));
  const drawn = (mood: typeof calm) => Array.from({ length: 300 }, (_, i) => nextKind(i / 300, [], mood)).filter(k => k === "red").length;
  assert.ok(drawn({ ...calm, confidence: 0.9 }) > drawn({ ...calm, confidence: 0.1 }) + 50);
});

test("the same kind differs with trust and tension, and the crew are told why in words", () => {
  const make = (mood: typeof calm, kind: ExerciseKind, seed: number) => createExercise(seed, 0, fields, "shore", createStores("free"), kind, termsFor(mood));
  const hard = { ...calm, trust: 0.8 }, steady = { ...calm, trust: 0.2 }, tense = { ...calm, tension: 0.7 };
  for (let seed = 0; seed < 40; seed++) {
    for (const kind of ["ship", "range", "red"] as const) assert.notEqual(make(hard, kind, seed).twist, "none");
    const { target, datum, twist } = make(steady, "ship", seed), off = Math.hypot(datum.north - target.motion.north, datum.east - target.motion.east) / NM;
    if (twist !== "moved") assert.ok(off <= 3.01, `${off} NM`);
    assert.ok(Math.hypot(make(tense, "ship", seed).target.motion.north, make(tense, "ship", seed).target.motion.east) < 44_000);
  }
  assert.equal(new Set([steady, calm, hard].map(m => tasking(make(m, "range", 1)).say!.match(/within (\d+) metres/)![1])).size, 3);
  assert.match(tasking(make(hard, "red", 1)).say!, /^Exercise\. Command trusts you with a harder one\. You are the enemy/);
  assert.match(tasking(make(tense, "ship", 1)).say!, /^Exercise\. Things are tense, so you are staying close to home\. Hostile ship/);
  assert.match(tasking(make(calm, "ship", 1)).say!, /^Exercise\. Hostile ship/);
  for (const mood of [hard, steady, tense]) assert.doesNotMatch(tasking(make(mood, "ship", 1)).say!, /surprise|\d\.\d/);
});
