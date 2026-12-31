import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { phantomDefinition } from "./aircraftDefinitions/phantom.ts";
import type { Airfield } from "./airfieldGeometry.ts";
import { BEAR_ID } from "./bearPatrol.ts";
import { createExercise, debriefText, exerciseMarks, exerciseStatus, exerciseTask, onExercise, stepExercise, tasking, type ExerciseEvent, type Twist } from "./exercise.ts";
import { kindsFor, nextKind, readResults, record, termsFor, USUAL, type ExerciseResult, type Terms } from "./exerciseResults.ts";
import { createFighter, type Rails } from "./fighter.ts";
import type { AirTarget } from "./interceptRadar.ts";
import { findLanding } from "./landing.ts";
import { allChoices, isRaider, RAID_STATION, type Task } from "./missionChoices.ts";
import { createMorayAirTraffic } from "./morayAirTraffic.ts";
import { createMorayTheatre, type PlayerTask } from "./morayTheatre.ts";
import { hostileRaider } from "./raidExercise.ts";
import { fighterRadioStation, flyAs, playerRadioStation, transmissionCaption } from "./radioStations.ts";
import { needsDecision } from "./radioReplies.ts";
import { createFlightState, type FlightState } from "./simulation.ts";
import { createStores } from "./stores.ts";

const load = (id: string): Airfield => JSON.parse(readFileSync(new URL(`./airfields/${id}.json`, import.meta.url), "utf8"));
const fields = [load("lossiemouth"), load("kinloss")], NM = 1852, DT = 1 / 20;
const base = { ...createFlightState("runway", 0), onGround: false, aircraft: phantomDefinition.id, fuelKg: 5500 };
const rail = Array.from({ length: 4 }, () => ({ x: 0, y: 0, z: 1 })), rails: Rails = { sidewinder: rail, sparrow: rail };
const turnTo = (from: number, to: number, most: number) => from + Math.max(-most, Math.min(most, Math.atan2(Math.sin(to - from), Math.cos(to - from))));
type Pilot = "sparrow" | "sidewinder" | "early" | "drops the lock" | "watches";

/** A point that flies like a brisk Phantom, with the real radar, trigger and exercise. `extra` are aircraft that are really there. */
function raid({ twist = "none", terms = USUAL, pilot = "sparrow", extra = [], close = pilot === "sidewinder" }: { close?: boolean; twist?: Twist; terms?: Terms; pilot?: Pilot; extra?: AirTarget[] } = {}) {
  const make = (seed: number, stores = createStores("free", "alpha", 0)) => ({ stores, exercise: createExercise(seed, 0, fields, "shore", stores, "raid", terms) });
  const seed = Array.from({ length: 80 }, (_, i) => i).find(i => { const { exercise } = make(i); return exercise.twist === twist && exercise.raid!.sidewinders === close; })!, { stores, exercise } = make(seed);
  const said: string[] = [], results: ExerciseResult[] = [], todo = new Set<string>(), plotted = new Map<string, { north: number; east: number; at: number }>();
  const fighter = createFighter(() => 0, rails, id => id !== BEAR_ID && !(stores.simulated && hostileRaider(exercise.raid, id)), id => id === BEAR_ID, () => stores.simulated);
  fighter.practiseWith(!exercise.raid!.sidewinders);
  const assign = (task: Task) => {
    if (task.kind === "contact") Object.assign(stores, { objective: "contact", contact: task.contact });
    else if (task.kind === "land") Object.assign(stores, { objective: "lossiemouth", landing: findLanding(fields, task.runway) });
    else stores.objective = task.kind as "free";
  };
  let time = 0, firedAt = -Infinity, at = { north: 4500, east: 6000, altitude: 4000, heading: 0, pitch: 0 }, flight: FlightState = base;
  const hear = (events: ExerciseEvent[]) => { for (const e of events) {
    if (e.rub) plotted.delete(e.rub);
    if (e.plot) plotted.set(e.plot.id, { ...e.plot.position!.from!, at: time });
    if (e.assign) assign(e.assign);
    if (e.say) said.push(e.say);
    if (e.result) results.push(e.result);
  } };
  assign(exerciseTask(exercise));
  hear([tasking(exercise)]);
  const run = {
    stores, exercise, fighter, said, results, todo, plotted, assign, get flight() { return flight; }, get time() { return time; },
    fly(seconds: number, until: () => boolean = () => false) {
      for (let i = 0; i < seconds / DT && !until(); i++) {
        time += DT;
        const lock = fighter.radar.lock, prey = exercise.raid!.raiders.find(r => r.id === stores.contact)?.state, goal = prey ?? exercise.raid!.station;
        // The Sidewinder pilot passes well to one side and turns in behind, and the others fly straight at it.
        let aim: { north: number; east: number } = goal, speed = 310;
        if (pilot === "sidewinder" && prey) {
          const c = Math.cos(prey.heading), s = Math.sin(prey.heading), n = at.north - prey.north, e = at.east - prey.east, ahead = n * c + e * s, right = e * c - n * s, side = right < 0 ? -1 : 1;
          if (ahead < -1000 && ahead > -6000) speed = prey.speed + 40;
          if (ahead > -1500 && ahead <= 4500) aim = { north: prey.north - c * 2500, east: prey.east - s * 2500 };
          else if (ahead > 4500) aim = { north: prey.north + c * 3000 - s * side * 5200, east: prey.east + s * 3000 + c * side * 5200 };
        }
        const releasing = pilot === "drops the lock" && time - firedAt < 60, range = Math.hypot(goal.north - at.north, goal.east - at.east);
        at.heading = turnTo(at.heading, Math.atan2(aim.east - at.east, aim.north - at.north) + (releasing ? Math.PI : 0), 0.12 * DT);
        const rise = ((prey?.altitude ?? 4500) - at.altitude);
        at.altitude += Math.max(-90, Math.min(90, rise * 0.3)) * DT;
        at.pitch = Math.atan2(rise, Math.max(1500, range));
        const h = at.heading / 2, p = at.pitch / 2;
        at.north += Math.cos(at.heading) * speed * DT; at.east += Math.sin(at.heading) * speed * DT;
        flight = { ...base, simulationTime: time, altitudeMeters: at.altitude, heightAboveGroundMeters: at.altitude, headingRadians: at.heading, positionNed: { x: at.north, y: at.east, z: -at.altitude },
          orientation: { w: Math.cos(h) * Math.cos(p), x: -Math.sin(h) * Math.sin(p), y: Math.cos(h) * Math.sin(p), z: Math.sin(h) * Math.cos(p) }, velocityNed: { x: Math.cos(at.heading) * speed, y: Math.sin(at.heading) * speed, z: 0 } };
        const cue = fighter.cue(flight), wanted = pilot === "early" ? "OUT OF RANGE" : "IN RANGE";
        if (pilot !== "watches" && lock && stores.contact === lock.id && cue === wanted && (pilot !== "sidewinder" || Math.cos(at.heading - prey!.heading) > 0.94) && time - firedAt > 40) { assert.equal(fighter.fire(flight, () => true), "fired"); firedAt = time; }
        assert.deepEqual(fighter.step(flight, DT, [...exercise.raid!.raiders.map(r => ({ ...r.state, id: r.id })), ...extra], stores.contact), []);
        hear(stepExercise(exercise, flight, stores, fields, DT, fighter));
        const s = exerciseStatus(exercise, stores);
        if (s) { todo.add(s.todo); if (s.next) todo.add(s.next); }
      }
    },
    land() {
      const [east, north] = fields[0].runways[0].centre, down = (change: Partial<FlightState>) => { time += DT; hear(stepExercise(exercise, { ...base, ...change, simulationTime: time, heightAboveGroundMeters: 50, positionNed: { x: north, y: east, z: 0 } }, stores, fields, DT, fighter)); };
      down({ verticalSpeedMps: -2 });
      down({ onGround: true, velocityNed: { x: 0, y: 0, z: 0 } });
      return debriefText(exercise.debrief!);
    },
  };
  return run;
}

test("three raiders stopped with Sparrows: scored, nothing fired, and then home", () => {
  const run = raid();
  assert.match(run.said[0], /^Exercise\. An air raid on Ark Royal is expected.*No missile will leave the aircraft\.$/);
  assert.equal(run.stores.contact, RAID_STATION);
  assert.equal(exerciseMarks(run.exercise)[0].id, RAID_STATION);
  run.fly(1500, () => run.exercise.phase === "recover");
  assert.equal(run.exercise.phase, "recover");
  assert.equal(run.exercise.raid!.stopped.length, 3);
  assert.ok(run.said.some(s => /^Exercise\. Raider 1, \d{3}°, \d+ miles, \d+ thousand feet, heading for Ark Royal/.test(s)));
  assert.ok(run.said.some(s => s.includes("Raider 2 is out and going home")));
  assert.deepEqual([run.fighter.missiles.left, run.fighter.missiles.flying.length], [{ sidewinder: 4, sparrow: 4 }, 0], "nothing left the aircraft");
  assert.equal(run.plotted.size, 0, "nobody is left on the plot");
  assert.ok(run.time < 900, `${Math.round(run.time)} s`);
  const text = run.land();
  for (const line of [/✓ 3 of 3 raiders stopped/, /✓ Fired at the right range: \d of/, /✓ Fired from the right position/, /✓ Radar lock held/, /Shots: Sparrow at/]) assert.match(text, line);
  assert.equal(run.results[0].kind, "raid");
  assert.ok(run.results[0].figure! > 30);
  assert.equal(run.stores.simulated, false);
  assert.deepEqual(readResults(run.results, 1e6), run.results);
  assert.match(record(run.results, "raid")[0], /^Last practice interception: \d of \d, \d+ seconds to stop each raider/);
  for (const line of run.todo) assert.ok(line.length <= 58, line);
});
test("Sidewinders work from behind", () => {
  const run = raid({ pilot: "sidewinder" });
  assert.match(run.said[0], /Sidewinders only/);
  run.fly(1800, () => run.exercise.phase === "recover");
  assert.deepEqual(run.fighter.rounds.left.sparrow, 0);
  assert.ok(run.exercise.raid!.stopped.length >= 2 && run.exercise.raid!.shots.every(s => s.kind === "sidewinder"));
  assert.match(run.land(), /✓ Fired from the right position/);
});
test("firing too far out, or letting the lock go, is a miss and says why", () => {
  const early = raid({ pilot: "early" });
  early.fly(400, () => early.exercise.raid!.shots.length > 0);
  assert.ok(early.said.some(s => s.includes("No hit. Too far out.")), early.said.join("\n"));
  assert.match(early.land(), /✗ Fired at the right range: 0 of/);
  const slack = raid({ pilot: "drops the lock" });
  slack.fly(500, () => slack.exercise.raid!.shots.length > 0);
  assert.ok(slack.said.some(s => s.includes("The radar lost it")), slack.said.join("\n"));
  assert.match(slack.land(), /✗ Radar lock held to the end for a Sparrow: 0 of/);
});
test("raiders left alone get through, and the exercise still ends", () => {
  const run = raid({ pilot: "watches" });
  run.fly(2400, () => run.exercise.phase === "recover");
  assert.equal(run.said.filter(s => s.includes("got through to Ark Royal")).length, 3);
  assert.match(run.land(), /✗ 0 of 3 raiders stopped.*\nYou did not fire/s);
});
test("a practice shot at a real aircraft hurts nobody and counts against the player, and a real trigger spares the raiders", () => {
  const bear: AirTarget = { id: BEAR_ID, north: 0, east: 0, altitude: 4500, heading: 0, speed: 0 }, run = raid({ pilot: "watches", extra: [bear] });
  run.fly(20);
  const { x, y } = run.flight.positionNed, h = run.flight.headingRadians;
  Object.assign(bear, { north: x + Math.cos(h) * 5 * NM, east: y + Math.sin(h) * 5 * NM, altitude: run.flight.altitudeMeters });
  run.fly(5, () => run.fighter.radar.view().echoes.some(e => e.id === BEAR_ID));
  run.fighter.radar.next();
  assert.equal(run.fighter.radar.lock?.id, BEAR_ID);
  assert.equal(run.fighter.fire(run.flight, () => true), "fired");
  run.fly(40, () => run.exercise.raid!.wrong > 0);
  assert.deepEqual([bear.down, run.fighter.missiles.left.sparrow, run.exercise.raid!.wrong], [undefined, 4, 1]);
  assert.match(run.land(), /✗ You took a simulated shot at an aircraft that was not a raider/);

  const other = raid({ pilot: "watches" });
  other.fly(300, () => (other.fighter.radar.lock?.rangeNm ?? 99) < 5);
  assert.ok(isRaider(other.fighter.radar.lock!.id) && !other.fighter.radar.lock!.friendly);
  other.stores.simulated = false;
  assert.equal(other.fighter.cue(other.flight), "FRIENDLY");
  assert.equal(other.fighter.fire(other.flight, () => true), "refused");
});
test("a real task sets it aside: the raider goes home, the trigger is real, and going back brings another", () => {
  const run = raid({ pilot: "watches" });
  run.fly(60);
  const first = run.stores.contact!;
  assert.ok(isRaider(first));
  run.assign({ kind: "contact", contact: BEAR_ID });
  run.fly(1);
  assert.deepEqual([onExercise(run.stores), run.stores.simulated, run.exercise.raid!.active, run.plotted.size, exerciseTask(run.exercise)], [false, false, undefined, 0, { kind: "contact", contact: RAID_STATION }]);
  const labels = allChoices({ stores: run.stores, contacts: [], runways: [], carrier: true }).map(c => c.label);
  assert.ok(labels.includes("EXERCISE: GO TO YOUR STATION"));
  run.fly(120);
  assert.equal(run.exercise.raid!.done, 0);
  run.assign(exerciseTask(run.exercise));
  run.fly(30);
  assert.ok(isRaider(run.stores.contact) && run.stores.contact !== first);
  assert.equal(run.stores.simulated, true);
});
test("the state of the world changes the raid, and the surprises are not given away", () => {
  const terms = (trust: number, tension = 0) => termsFor({ confidence: 0.5, tension, trust });
  assert.deepEqual([0.2, 0.5, 0.8].map(t => raid({ terms: terms(t), twist: t === 0.8 ? "evades" : "none" }).exercise.raid!.plan.length), [2, 3, 3]);
  assert.ok(raid({ terms: terms(0.8), twist: "low" }).exercise.raid!.speed > raid().exercise.raid!.speed);
  assert.match(raid({ terms: terms(0.5, 0.7) }).said[0], /Things are tense.*An air raid on Lossiemouth/);
  for (const twist of ["evades", "low", "diverted"] as const) assert.doesNotMatch(raid({ twist }).said[0], /low|turn|Kinloss/i);
  const low = raid({ twist: "low" });
  low.fly(1500, () => low.said.some(s => s.includes("gone low")));
  const raider = low.exercise.raid!.raiders.at(-1)!;
  assert.equal(raider.name, "Raider 3");
  low.fly(1500, () => low.exercise.phase === "recover");
  assert.equal(low.exercise.phase, "recover");
  const turning = raid({ twist: "evades" });
  turning.fly(1500, () => turning.exercise.raid!.raiders.some(r => r.breaks > 0));
  assert.equal(turning.exercise.raid!.raiders.at(-1)!.name, "Raider 2");
});
test("each aircraft has its own exercises", () => {
  assert.deepEqual([kindsFor(true), kindsFor(false)], [["raid"], ["ship", "range", "red"]]);
  const calm = { confidence: 0.5, tension: 0, trust: 0.5 }, before: ExerciseResult[] = [{ kind: "range", time: 1, met: 1, of: 1 }, { kind: "raid", time: 2, met: 1, of: 1 }];
  for (let i = 0; i < 20; i++) assert.ok(!["raid", "range"].includes(nextKind(i / 20, before, calm)));
});

/** The world running round a Phantom on the exercise, with a Bear on its way. */
function interrupted(ask: boolean, seconds: number) {
  flyAs(fighterRadioStation);
  const aircraft = createMorayAirTraffic(0, 0, 2), theatre = createMorayTheatre(fields[0], () => 0, 2), lines: { t: number; text: string; decision: boolean }[] = [];
  const task: PlayerTask = { objective: "contact", contact: RAID_STATION, selected: "alpha", training: false };
  if (ask) theatre.interrupt();
  for (let t = 0; t < seconds; t += 0.25) {
    theatre.observe({ ...base, simulationTime: t, altitudeMeters: 5000, positionNed: { x: 40_000, y: 30_000, z: -5000 }, velocityNed: { x: 200, y: 0, z: 0 } }, () => aircraft, () => [], undefined, false, task);
    const sent = theatre.next(t, { busy: false, routine: true });
    if (sent) lines.push({ t, text: transmissionCaption(sent), decision: needsDecision(sent) });
  }
  flyAs(playerRadioStation);
  return { lines, theatre };
}
test("the exercise is left alone, and Sabre takes the Bear", () => {
  const { lines, theatre } = interrupted(false, 200);
  assert.ok(!lines.some(l => l.decision), JSON.stringify(lines));
  assert.equal(theatre.state.scrambles, 1);
});
test("when a real call does come it cannot be mistaken for the exercise", () => {
  const { lines, theatre } = interrupted(true, 120), call = lines.find(l => l.decision);
  assert.match(call?.text ?? "", /[Nn]o duff/);
  assert.equal(theatre.state.scrambles, 0);
});
