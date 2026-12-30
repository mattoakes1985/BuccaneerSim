import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { Airfield } from "./airfieldGeometry.ts";
import { carrierPose } from "./carrier.ts";
import { AREAS, ATTACK_WITHIN, createExercise, debriefText, exerciseStatus, exerciseTask, stepExercise, tasking, type ExerciseEvent, type Twist } from "./exercise.ts";
import { FLEET, HULK, shipMotion } from "./fleet.ts";
import { findLanding } from "./landing.ts";
import { allChoices, pointChoices, type Task } from "./missionChoices.ts";
import { createFlightState, type FlightState } from "./simulation.ts";
import { createCruiser } from "./sovietCruiser.ts";
import { createStores, strikeGuide } from "./stores.ts";
import { createMorayTheatre } from "./morayTheatre.ts";

const load = (id: string): Airfield => JSON.parse(readFileSync(new URL(`./airfields/${id}.json`, import.meta.url), "utf8"));
const fields = [load("lossiemouth"), load("kinloss")], NM = 1852;
const start = createFlightState("airborne", 0, { northMetres: 4500, eastMetres: 6000, altitudeMetres: 100 });
const seedFor = (twist: Twist) => Array.from({ length: 50 }, (_, i) => i).find(i => createExercise(i, 0, fields, "shore", createStores("free")).twist === twist)!;

/** Flies an exercise by putting the aircraft where it is wanted, and does what main.ts does with the news. */
function flyExercise(twist: Twist = "none", from: "shore" | "ship" = "shore") {
  const stores = createStores("free"), exercise = createExercise(seedFor(twist), 0, fields, from, stores), said: string[] = [];
  stores.others.push(exercise.target);
  let flight: FlightState = start, time = 0;
  const assign = (task: Task) => {
    if (task.kind === "contact") Object.assign(stores, { objective: "contact", contact: task.contact });
    else if (task.kind === "strike") Object.assign(stores, { objective: "target", selected: task.ship });
    else if (task.kind === "land") Object.assign(stores, { objective: "lossiemouth", landing: findLanding(fields, task.runway) });
    else stores.objective = task.kind;
  };
  const hear = (events: ExerciseEvent[]) => { for (const e of events) { if (e.assign) assign(e.assign); if (e.say) said.push(e.say); } };
  assign(exerciseTask(exercise));
  hear([tasking(exercise)]);
  return {
    stores, exercise, said, assign,
    at(north: number, east: number, seconds: number, change: Partial<FlightState> = {}) {
      for (let i = 0; i < seconds * 10; i++) {
        time += 0.1;
        flight = { ...start, ...change, simulationTime: time, positionNed: { x: north, y: east, z: -100 } };
        hear(stepExercise(exercise, flight, stores, fields, 0.1));
      }
    },
    bomb(missMetres: number, ship: { motion: { north: number; east: number } } = exercise.target) {
      stores.remaining--;
      const { north, east } = ship.motion;
      if (ship === exercise.target && missMetres < 55) { exercise.target.hits++; exercise.target.hitAt = Math.min(exercise.target.hitAt, time); if (exercise.target.hits > 1) exercise.target.disabledAt = time; }
      stores.impacts = [{ x: north + missMetres, y: east, z: 0 }];
      hear(stepExercise(exercise, { ...flight, simulationTime: time += 0.1 }, stores, fields, 0.1));
      stores.impacts = [];
    },
    landAt(id: string) {
      const [east, north] = fields.find(f => f.id === id)!.runways[0].centre;
      this.at(north, east, 1, { verticalSpeedMps: -2 });
      this.at(north, east, 1, { onGround: true, velocityNed: { x: 0, y: 0, z: 0 } });
      return debriefText(exercise.debrief!);
    },
  };
}
type Run = ReturnType<typeof flyExercise>;
const findHer = (run: Run) => { const { north, east } = run.exercise.target.motion; run.at(north - 5 * NM, east, 60); run.at(north - NM, east, 6); };

test("target areas are at sea and clear of the ships that are really there", () => {
  const manifest = JSON.parse(readFileSync(new URL("./terrainManifest.json", import.meta.url), "utf8"));
  const samples = new Int16Array(new Uint8Array(readFileSync(new URL("../public/terrain/overview.bin", import.meta.url))).buffer), side = Math.sqrt(samples.length);
  const spacing = manifest.cellMetres * manifest.chunkCells * manifest.chunksPerSide / (side - 1);
  const wet = (north: number, east: number) => {
    const raw = samples[Math.round((north - manifest.southMetres) / spacing) * side + Math.round((east - manifest.westMetres) / spacing)];
    return !!(raw & 1) || raw <= 0;
  };
  for (const { north, east } of AREAS) {
    for (let a = 0; a < 12; a++) for (const r of [0, 2000, 4000]) assert.ok(wet(north + r * Math.cos(a), east + r * Math.sin(a)), `${north} ${east} is at sea`);
    for (let s = 0; s < 40_000; s += 60) {
      for (const ship of [...FLEET, createCruiser()]) { const m = shipMotion(ship, s); assert.ok(Math.hypot(m.north - north, m.east - east) > 2.5 * NM, `${ship.id} keeps clear of ${north} ${east}`); }
      const ark = carrierPose(s);
      assert.ok(Math.hypot(ark.north - north, ark.east - east) > 2 * NM, `Ark Royal keeps clear of ${north} ${east}`);
    }
  }
  for (let seed = 0; seed < 200; seed++) { const { datum } = createExercise(seed, 0, fields, "shore", createStores("free")); assert.ok(wet(datum.north, datum.east), `the report for ${seed} is at sea`); }
});

test("the tasking says where she was reported, not where she is or what is coming", () => {
  for (const twist of ["none", "moved", "diverted"] as const) {
    const { exercise, said } = flyExercise(twist);
    const off = Math.hypot(exercise.datum.north - exercise.target.motion.north, exercise.datum.east - exercise.target.motion.east) / NM;
    assert.ok(off >= 3, `${off} NM out`);
    assert.match(said[0], /^Exercise\. Hostile ship reported \d{3}°/);
    assert.doesNotMatch(said[0], /hulk|orange|Kinloss|no duff/i);
  }
});

test("a whole exercise: find her, stop her, come home and hear how it went", () => {
  const run = flyExercise();
  assert.equal(strikeGuide(run.stores, start, () => 0).impact, null, "no aiming help before she is recognised");
  findHer(run);
  assert.equal(run.exercise.phase, "attack");
  assert.equal(run.stores.selected, HULK);
  run.bomb(300); run.bomb(10); run.bomb(10);
  run.at(run.exercise.target.motion.north, run.exercise.target.motion.east, 1);
  assert.equal(run.exercise.phase, "recover");
  assert.match(run.said.at(-1)!, /Target stopped\. Return to Lossiemouth, and land there to finish/);
  const text = run.landAt("lossiemouth");
  assert.match(text, /^EXERCISE DEBRIEF · 4 OF 4/);
  assert.match(text, /2 of 3 bombs hit\. Target stopped/);
  assert.match(text, /Landed at Lossiemouth, touching down at 390 ft a minute/);
});

test("the first report can be wrong, and the way home can change", () => {
  const moved = flyExercise("moved"), { datum } = moved.exercise;
  moved.at(datum.north, datum.east, 1);
  assert.match(moved.said.at(-1)!, /New report\. The first position was wrong/);
  assert.ok(Math.hypot(moved.exercise.datum.north - moved.exercise.target.motion.north, moved.exercise.datum.east - moved.exercise.target.motion.east) < 2.1 * NM);
  const diverted = flyExercise("diverted");
  findHer(diverted);
  diverted.bomb(10); diverted.bomb(10);
  assert.match(diverted.said.at(-1)!, /Lossiemouth is closed\. Divert to Kinloss/);
  assert.match(diverted.landAt("lossiemouth"), /✗ Landed at Lossiemouth.*expected at Kinloss/);
});

test("a crew that searches in vain is given a better position", () => {
  const run = flyExercise(), { north, east } = run.exercise.datum;
  run.at(north, east, 245);
  assert.match(run.said.at(-1)!, /New report\. She is now/);
  assert.ok(Math.hypot(run.exercise.datum.north - run.exercise.target.motion.north, run.exercise.datum.east - run.exercise.target.motion.east) <= NM + 1);
});

test("a real call sets the exercise aside at no cost, and it can be taken up again", () => {
  const run = flyExercise();
  findHer(run);
  run.bomb(300);
  const { elapsed } = run.exercise;
  run.assign({ kind: "contact", contact: "ship:sverdlov-1" });
  run.at(46_000, 40_000, 2 * ATTACK_WITHIN);
  assert.equal(run.exercise.elapsed, elapsed, "the clock has stopped");
  assert.equal(run.exercise.phase, "attack");
  run.assign(exerciseTask(run.exercise));
  run.bomb(10); run.bomb(10);
  const text = run.landAt("lossiemouth");
  assert.match(text, /4 OF 4/);
  assert.match(text, /Set aside for 30:00 for another task\. That does not count against you/);
});

test("bombing the wrong ship is on the debrief, and what happens on a real call is not", () => {
  const wrong = flyExercise();
  wrong.stores.ships[1].hits++;
  assert.match(wrong.landAt("lossiemouth"), /✗ You bombed a ship that was not the target/);
  const real = flyExercise();
  real.assign({ kind: "strike", ship: "sverdlov-1" });
  real.stores.ships[1].hits++;
  real.at(46_000, 40_000, 1);
  real.assign(exerciseTask(real.exercise));
  assert.doesNotMatch(real.landAt("lossiemouth"), /not the target/);
});

test("passing an ordinary ship, the crew says to leave her alone", () => {
  const run = flyExercise(), { north, east } = run.stores.ships[1].motion;
  run.at(north, east, 10);
  assert.equal(run.said.filter(s => /Leave her alone/.test(s)).length, 1);
});

test("losing the aircraft ends the exercise with a debrief, and bringing the bombs home is told as it was", () => {
  const lost = flyExercise();
  lost.at(9000, 0, 1, { lost: "sea" });
  assert.match(debriefText(lost.exercise.debrief!), /not found[\s\S]*aircraft was lost/);
  assert.match(flyExercise().landAt("lossiemouth"), /The target was not found/);
});

test("the map offers the search until she is recognised, then the attack", () => {
  const run = flyExercise(), contact = { id: HULK, name: "Hostile ship", friendly: false, surface: true, north: 0, east: 0, time: 0, rangeNm: 12 };
  const now = { stores: run.stores, contacts: [contact], runways: [], carrier: true };
  assert.deepEqual(pointChoices(now, HULK).map(c => c.label), ["EXERCISE: FIND THE SHIP · 12 NM"]);
  findHer(run);
  assert.deepEqual(pointChoices(now, HULK).map(c => c.label), ["EXERCISE: ATTACK THE TARGET"]);
  assert.equal(allChoices(now).filter(c => c.point === HULK).length, 1);
});

test("hitting the exercise target leaves tension alone", () => {
  const run = flyExercise(), theatre = createMorayTheatre(fields[0], () => 0, 1), cruiser = createCruiser();
  findHer(run);
  run.bomb(10); run.bomb(10);
  for (let t = 0; t < 30; t += 0.25) theatre.observe({ ...start, simulationTime: t }, () => [], () => [{ id: "ship:sverdlov-1", state: cruiser }]);
  assert.equal(theatre.state.tension, 0);
  assert.equal(theatre.state.alert, "normal");
});

test("at every stage the player is told what to do, where, and when it is done", () => {
  const run = flyExercise(), status = () => exerciseStatus(run.exercise, run.stores)!;
  const { target } = run.exercise;
  assert.match(status().todo, /FIND THE SHIP/);
  assert.deepEqual(status().mark, { id: HULK, label: "REPORTED HERE", rangeNm: 5 }, "the report is marked, not the ship");
  assert.deepEqual({ ...exerciseStatus(flyExercise("moved").exercise, run.stores), mark: 0 }, { ...status(), mark: 0 }, "nothing hints at a wrong report");
  run.at(target.motion.north - NM, target.motion.east, 2);
  assert.equal(status().state, "counting");
  run.at(target.motion.north - NM, target.motion.east, 4);
  assert.equal(status().state, "done");
  assert.equal(status().todo, "TARGET FOUND");
  assert.equal(status().next, "BOMB THE ORANGE-BANDED SHIP · 2 TO HIT");
  run.at(target.motion.north - NM, target.motion.east, 13);
  assert.equal(status().state, "open");
  assert.equal(status().mark!.label, "TARGET");
  run.assign({ kind: "contact", contact: "ship:sverdlov-1" });
  assert.equal(status(), undefined, "another task has its own status");
  run.assign(exerciseTask(run.exercise));
  run.bomb(10); run.bomb(10);
  run.at(target.motion.north, target.motion.east, 1);
  assert.equal(status().todo, "TARGET STOPPED");
  run.at(9000, 0, 13);
  assert.equal(status().todo, "LAND AT LOSSIEMOUTH TO FINISH");
  assert.equal(status().mark!.id, "lossiemouth");
  run.landAt("lossiemouth");
  assert.equal(status().state, "done");
  assert.match(status().todo, /^EXERCISE OVER/);
});

test("landing ends the exercise, and the debrief waits until the aircraft is parked", () => {
  const run = flyExercise(), [east, north] = fields[0].runways[0].centre, [e, n] = fields[0].stands[0].position, down = { onGround: true, throttle: 0 };
  const opened: ExerciseEvent[] = [];
  const step = (x: number, y: number, seconds: number, change: Partial<FlightState>) => { for (let i = 0; i < seconds * 10; i++) opened.push(...stepExercise(run.exercise, { ...createFlightState("runway", 0), ...change, simulationTime: 5000 + i, positionNed: { x, y, z: 0 } }, run.stores, fields, 0.1).filter(v => v.debrief || v.result)); };
  run.at(north, east, 1, { verticalSpeedMps: -2 });
  step(north, east, 5, { ...down, velocityNed: { x: 30, y: 0, z: 0 } });
  assert.equal(run.exercise.phase === "done", false);
  step(north, east, 20, { ...down, velocityNed: { x: 0, y: 0, z: 0 } });
  assert.ok(run.exercise.phase === "done" && opened.length === 1 && opened[0].result && !opened[0].debrief, "stopped on the runway");
  assert.match(exerciseStatus(run.exercise, run.stores)!.next!, /TAXI IN AND PARK, OR PAUSE/);
  step(n, e, 20, { ...down, velocityNed: { x: 8, y: 0, z: 0 } });
  assert.equal(opened.length, 1);
  step(n, e, 20, { ...down, velocityNed: { x: 0, y: 0, z: 0 } });
  assert.ok(opened.length === 2 && opened[1].debrief && !opened[1].result);
  assert.match(exerciseStatus(run.exercise, run.stores)!.next!, /^PAUSE FOR THE DEBRIEF/);
});
