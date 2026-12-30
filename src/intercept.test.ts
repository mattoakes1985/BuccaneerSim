import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { Airfield } from "./airfieldGeometry.ts";
import { stepSortie } from "./aiSortie.ts";
import { stepAutonomousAircraft, type AutonomousAircraft } from "./autonomousAircraft.ts";
import { BEAR_ID } from "./bearPatrol.ts";
import { createCallWatch } from "./callStatus.ts";
import { createMorayAirTraffic } from "./morayAirTraffic.ts";
import { createMorayTheatre } from "./morayTheatre.ts";
import type { SentRadio } from "./radioNetwork.ts";
import { needsDecision, radioReplies } from "./radioReplies.ts";
import { transmissionCaption } from "./radioStations.ts";
import { createFlightState } from "./simulation.ts";
import { CRUISER_ID } from "./sovietCruiser.ts";

const field: Airfield = JSON.parse(readFileSync(new URL("./airfields/lossiemouth.json", import.meta.url), "utf8"));
const STEP = 1 / 30, NM = 1852, base = createFlightState("runway", 0);

/** The player starts `out` miles from the Bear on its far side, answers ten seconds after being asked, and flies to it only if they agreed. */
function sortie(answer: "Investigating" | "Unable" | undefined, { near = true, seconds = 900, unasked = false, wander = false, seed = 2 } = {}) {
  const aircraft = createMorayAirTraffic(0, 0, seed), theatre = createMorayTheatre(field, () => 0, seed), lines: string[] = [], calls: SentRadio[] = [];
  const find = (id: string) => aircraft.find(a => a.id === id)?.state, bear = find(BEAR_ID)!;
  const at = near ? { north: 25 * NM, east: 18 * NM, altitude: 3000 } : { north: -30 * NM, east: 0, altitude: 3000 };
  const watch = createCallWatch(), shown: string[] = [], overAt: number[] = [], givenBack: number[] = [];
  const doneAt: number[] = [];
  let followed = 0;
  let asked: SentRadio | undefined, answered = false, going = unasked;
  let north = 0, east = 200;
  const chase = (target: AutonomousAircraft) => {
    // Holds 600 m off its left side once there.
    const n = target.north - at.north, e = target.east - 600 - at.east, range = Math.hypot(n, e), go = Math.min(range, 230 * STEP);
    north = range > 0 ? n / range * go / STEP : 0;
    east = range > 0 ? e / range * go / STEP : 0;
    if (range > 0) { at.north += n / range * go; at.east += e / range * go; }
    at.altitude += Math.max(-20, Math.min(20, target.altitude - at.altitude)) * STEP;
  };
  for (let i = 1; i <= seconds / STEP; i++) {
    const t = i * STEP;
    // Someone who wanders flies straight on once they have said what it is.
    if (wander && theatre.recognised(BEAR_ID)) { at.north += north * STEP; at.east += east * STEP; }
    else if (going || (answered && answer === "Investigating")) chase(bear);
    const flight = { ...base, simulationTime: t, onGround: false, altitudeMeters: at.altitude, positionNed: { x: at.north, y: at.east, z: -at.altitude }, velocityNed: { x: north, y: east, z: 0 } };
    const other = { north: at.north, east: at.east, altitude: at.altitude, speed: Math.hypot(north, east), northMps: north, eastMps: east, climbMps: 0 };
    for (const { state } of aircraft) state.sortie ? stepSortie(state, STEP, other, find) : stepAutonomousAircraft(state, STEP);
    theatre.observe(flight, () => aircraft);
    const { status, over, watched } = watch(theatre, CRUISER_ID, going ? BEAR_ID : undefined, "NEXT", t), stage = status && `${status.state}: ${status.todo.replace(/ · \d$/, "")}`;
    if (stage && stage !== shown.at(-1)) { shown.push(stage); if (status.state === "done") doneAt.push(t); }
    // The distance shown comes from the mark the navigator keeps, so the two must never disagree.
    if (watched && status!.todo.includes("SABRE")) assert.equal(status!.todo.startsWith("TOO FAR"), watched.position!.rangeNm > 5);
    if (watched) followed++;
    if (over) { going = false; overAt.push(t); givenBack.push(lines.length); }
    const sent = theatre.next(t, { busy: false, routine: true });
    if (sent) { lines.push(transmissionCaption(sent)); calls.push(sent); }
    if (sent && needsDecision(sent) && sent.contact?.id === BEAR_ID) asked ??= sent;
    if (asked && answer && !answered && t > asked.simulationTime + 10) {
      answered = true;
      going ||= answer === "Investigating";
      theatre.ask({ reply: radioReplies(asked).find(r => r.label === answer)!, to: asked }, asked.stationId);
    }
  }
  if (process.env.SHOW) for (const c of calls) console.log(c.simulationTime.toFixed(0).padStart(5), transmissionCaption(c));
  return { lines, asked, shown, followed, doneAt, overAt, givenBack, calls, scrambles: theatre.state.scrambles };
}
const inOrder = (lines: string[], texts: string[]) => {
  let at = -1;
  for (const text of texts) {
    const next = lines.findIndex((l, i) => i > at && l.includes(text));
    assert.ok(next > at, `"${text}" missing or out of order in:\n${lines.join("\n")}`);
    at = next;
  }
};

test("the Phantoms go first, then a player who can be there sooner is asked to look, stays, and is released", () => {
  const { lines } = sortie("Investigating");
  inOrder(lines, ["Unidentified. Stand by.", "Scramble, scramble", "Can you investigate", "Jackal One, investigating", "Moray Radar. Roger.", "One Soviet Bear",
    "Stay with it until Sabre arrives", "Sabre, Moray Radar. Soviet Bear", "we have the contact. You are released", "Roger, Jackal One"]);
  assert.equal(lines.filter(l => l.includes("Can you investigate")).length, 1);
  // Here a traffic warning cuts the release off, so it is said again and only then answered.
  inOrder(lines, ["You are released", "Traffic", "You are released", "Roger, Jackal One"]);
  assert.equal(lines.filter(l => l.includes("You are released")).length, 2);
});

test("when the Bear turns for home before the Phantoms arrive, the player is released and can take the exercise up again", () => {
  const { lines, givenBack } = sortie("Investigating", { seed: 1 });
  inOrder(lines, ["Jackal One, investigating", "It is going home. You are released"]);
  assert.equal(lines.filter(l => l.includes("released")).length, 1);
  assert.deepEqual(givenBack.map(n => n >= lines.findIndex(l => l.includes("released"))), [true], "the call ends once, with the release and not before");
});

test("a player who says no is not asked again, and the Phantoms still deal with it", () => {
  const { lines, scrambles } = sortie("Unable");
  inOrder(lines, ["Scramble, scramble", "Can you investigate", "Jackal One, unable", "Leave it to Sabre", "Sabre, visual. One Soviet Bear"]);
  assert.equal(scrambles, 1);
  assert.equal(lines.filter(l => l.includes("Can you investigate")).length, 1);
  assert.ok(!lines.some(l => l.includes("released") || l.includes("Steer")), lines.join("\n"));
});

test("a player who is farther away than the Phantoms is told to keep clear, not asked", () => {
  const { lines, asked } = sortie(undefined, { near: false, seconds: 500 });
  assert.equal(asked, undefined);
  inOrder(lines, ["Scramble, scramble", "on the way to the unknown contact. Keep clear."]);
});

const seen = ["open: IDENTIFY THE AIRCRAFT · FLY WITHIN 1 NM", "counting: IN SIGHT · STAY CLOSE"];
test("each stage of looking at the Bear is shown, and the job is over once Sabre has released the player", () => {
  const { shown, doneAt, overAt, calls } = sortie("Investigating");
  assert.deepEqual(shown, [...seen, "counting: IDENTIFIED · STAY UNTIL SABRE ARRIVES", "counting: IDENTIFIED · WAIT TO BE RELEASED", "done: JOB DONE · SOVIET BEAR IDENTIFIED"]);
  assert.equal(overAt.length, 1);
  const released = calls.find(c => c.text.includes("You are released"))!;
  assert.ok(doneAt[0] >= released.simulationTime && doneAt[0] < released.simulationTime + 1, "the result comes with the release");
  assert.ok(overAt[0] > released.simulationTime, "not before the call goes out, though an urgent one may cut it short");
});

test("flying to the Bear without being asked has an end too", () => {
  const { shown, overAt } = sortie(undefined, { unasked: true });
  assert.deepEqual(shown.slice(0, 2), seen);
  assert.equal(shown.at(-1), "done: JOB DONE · SOVIET BEAR IDENTIFIED");
  assert.equal(overAt.length, 1);
});

test("a player who leaves the Bear before Sabre arrives is told to close in again", () => {
  const { shown, followed } = sortie("Investigating", { wander: true });
  assert.ok(followed > 100, "the mark is kept up to date");
  assert.ok(shown.includes("open: TOO FAR AWAY · STAY WITHIN 5 NM UNTIL SABRE ARRIVES"), shown.join("\n"));
  assert.equal(shown.at(-1), "done: JOB DONE · SOVIET BEAR IDENTIFIED");
});
