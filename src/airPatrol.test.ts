import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { Airfield } from "./airfieldGeometry.ts";
import { phantomDefinition } from "./aircraftDefinitions/phantom.ts";
import { createAirPatrol, PATROL_POINT, PATROL_SECONDS, type PatrolInput } from "./airPatrol.ts";
import { stepSortie } from "./aiSortie.ts";
import { stepAutonomousAircraft } from "./autonomousAircraft.ts";
import { BEAR_ID } from "./bearPatrol.ts";
import { createCallWatch } from "./callStatus.ts";
import { chooseAircraft, flightFrom, newBriefing, offered, readBriefing } from "./flightMenu.ts";
import { allChoices } from "./missionChoices.ts";
import { readPlan } from "./missions.ts";
import { createMorayAirTraffic } from "./morayAirTraffic.ts";
import { createMorayTheatre, type PlayerTask } from "./morayTheatre.ts";
import type { SentRadio } from "./radioNetwork.ts";
import { needsDecision, radioReplies } from "./radioReplies.ts";
import { fighterRadioStation, flyAs, playerRadioStation, transmissionCaption } from "./radioStations.ts";
import { createFlightState } from "./simulation.ts";
import { CRUISER_ID } from "./sovietCruiser.ts";
import { createStores } from "./stores.ts";

const field: Airfield = JSON.parse(readFileSync(new URL("./airfields/lossiemouth.json", import.meta.url), "utf8"));
const base = { ...createFlightState("runway", 0), onGround: false, aircraft: phantomDefinition.id, fuelKg: 5000 };

/** A Phantom sitting on its station over the sea in the running world. It answers any call and goes to the Bear. */
function patrol({ seconds, bear, seed = 2, answer = "Intercepting", charge = "ark" as "ark" | "nimrod" }: { seconds: number; bear: number; seed?: number; answer?: string; charge?: "ark" | "nimrod" }) {
  flyAs(fighterRadioStation);
  const STEP = 1 / 20, aircraft = createMorayAirTraffic(0, bear, seed), theatre = createMorayTheatre(field, () => 0, seed), watch = createCallWatch(), lines: string[] = [], shown: string[] = [];
  const find = (id: string) => aircraft.find(a => a.id === id)?.state, at = { ...theatre.stationFor(charge, 0, aircraft)!, altitude: 6000 };
  let task: PlayerTask = { objective: "contact", contact: PATROL_POINT, selected: "alpha", training: false, patrol: charge }, asked: SentRadio | undefined, calledAt: number | undefined, endedAt: number | undefined;
  for (let i = 1; i <= seconds / STEP; i++) {
    const t = i * STEP, target = task.contact === BEAR_ID ? find(BEAR_ID)! : { ...theatre.stationFor(charge, t, aircraft)!, altitude: 6000 };
    const n = target.north - at.north, e = target.east - 600 - at.east, range = Math.hypot(n, e), step = Math.min(range, 300 * STEP), north = range ? n / range * step / STEP : 0, east = range ? e / range * step / STEP : 0;
    at.north += north * STEP; at.east += east * STEP; at.altitude += Math.max(-60, Math.min(60, target.altitude - at.altitude)) * STEP;
    const flight = { ...base, simulationTime: t, altitudeMeters: at.altitude, positionNed: { x: at.north, y: at.east, z: -at.altitude }, velocityNed: { x: north, y: east, z: 0 } };
    const other = { ...at, speed: 300, northMps: north, eastMps: east, climbMps: 0 };
    for (const { state } of aircraft) state.sortie ? stepSortie(state, STEP, other, find) : stepAutonomousAircraft(state, STEP);
    theatre.observe(flight, () => aircraft, () => [], undefined, false, task);
    const take = theatre.takeTask();
    if (take) task = { ...task, contact: take };
    const { status, over } = watch(theatre, CRUISER_ID, task.contact, "NEXT", t), stage = (status ?? theatre.patrol.status())?.todo.replace(/ · [\d:]+( LEFT)?$/, "");
    if (stage && stage !== shown.at(-1)) shown.push(stage);
    if (over) task = { ...task, contact: PATROL_POINT };
    if (theatre.patrol.end && task.patrol) { endedAt = t; task = { ...task, patrol: undefined, objective: "free", contact: undefined }; }
    const sent = theatre.next(t, { busy: false, routine: true });
    if (sent) lines.push(transmissionCaption(sent));
    if (sent && needsDecision(sent) && sent.contact?.id === BEAR_ID) {
      calledAt ??= t;
      asked = sent;
      theatre.ask({ reply: radioReplies(asked).find(r => r.label === answer)!, to: asked }, asked.stationId);
    }
  }
  flyAs(playerRadioStation);
  return { lines, shown, theatre, calledAt, endedAt, task };
}

test("on station with nothing about, the player is relieved after the full time", () => {
  const { lines, shown, endedAt, calledAt } = patrol({ seconds: PATROL_SECONDS + 60, bear: -100_000 });
  assert.equal(calledAt, undefined);
  assert.ok(lines.includes("Falcon One: Moray Radar, Falcon One, on station."));
  assert.ok(lines.some(l => l.includes("Cover Ark Royal")));
  assert.ok(lines.some(l => l.includes("relieved on station")));
  assert.deepEqual(shown, ["FLY TO YOUR STATION · COVER ARK ROYAL", "ON STATION · STAY WITHIN 8 NM", "PATROL DONE · ARK ROYAL COVERED"].filter(s => shown.includes(s)));
  assert.ok(Math.abs(endedAt! - PATROL_SECONDS) < 10);
});
test("a stranger is the player's to intercept, and afterwards the patrol is taken up again", () => {
  const { shown, theatre, calledAt } = patrol({ seconds: 1500, bear: 0 });
  assert.ok(calledAt! < 120);
  const from = shown.indexOf("STAY WITH IT UNTIL IT TURNS FOR HOME");
  assert.ok(from > 0 && shown.includes("JOB DONE · THE BEAR HAS GONE HOME"));
  assert.ok(["OFF STATION · GO BACK", "ON STATION · STAY WITHIN 8 NM", "PATROL DONE · ARK ROYAL COVERED"].includes(shown.at(-1)!), shown.join(" / "));
  assert.equal(theatre.state.scrambles, 0);
  assert.ok(theatre.measures.trust >= 0.5);
});
test("turning the call down sends Sabre and leaves the player on patrol", () => {
  const { theatre, task } = patrol({ seconds: 240, bear: 0, answer: "Unable", charge: "nimrod" });
  assert.equal(theatre.state.scrambles, 1);
  assert.equal(task.contact, PATROL_POINT);
  assert.equal(theatre.patrol.end, undefined);
});

const on: PatrolInput = { seconds: 1, charge: "ark", flying: true, called: false, aside: true, onGround: false, rangeNm: 2, there: true, lowFuel: false };
function run(steps: [number, Partial<PatrolInput>][]) {
  const p = createAirPatrol(), said: string[] = [];
  for (const [n, change] of steps) for (let i = 0; i < n; i++) said.push(...p.step({ ...on, ...change }).map(e => e.say));
  return { p, said };
}
test("drifting off station brings one reminder, then the end of the patrol", () => {
  const { p, said } = run([[10, {}], [300, { rangeNm: 20 }]]);
  assert.deepEqual(said, ["onStation", "offStation", "left"]);
  assert.equal(p.status()?.state, "ended");
});
test("time on an interception counts, but the patrol never ends in the middle of one", () => {
  const { p, said } = run([[10, {}], [2000, { flying: false, called: true, rangeNm: 40 }]]);
  assert.equal(p.end, undefined);
  p.step(on);
  assert.equal(p.end, "relieved");
  assert.deepEqual(said, ["onStation"]);
});
test("going home, running low on fuel or losing the Nimrod ends it, and covering another starts afresh", () => {
  assert.equal(run([[10, {}], [1, { flying: false, aside: false }]]).p.end, "left");
  assert.equal(run([[10, {}], [1, { lowFuel: true }]]).p.end, "fuel");
  assert.equal(run([[10, {}], [1, { there: false }]]).p.end, "lost");
  assert.deepEqual(run([[10, {}], [10, { charge: "nimrod" }]]).said, ["onStation", "onStation"]);
});
test("only the Phantom is offered a patrol, on the map, the menu and by link", () => {
  const labels = (loadout: 0 | 8) => allChoices({ stores: createStores("free", "alpha", loadout), contacts: [], runways: [], carrier: true, charges: ["ark", "nimrod"] }).map(c => c.label);
  assert.deepEqual(labels(0), ["PATROL · COVER ARK ROYAL", "PATROL · COVER MARINER ONE"]);
  assert.ok(!labels(8).some(l => l.includes("PATROL")));
  const phantom = { ...chooseAircraft(newBriefing(), "phantom"), objective: "patrol" as const };
  assert.deepEqual([offered(phantom, "patrol"), offered(newBriefing(), "patrol")], [true, false]);
  assert.equal(chooseAircraft(phantom, "buccaneer").objective, "exercise");
  assert.equal(readBriefing(JSON.stringify(phantom)).objective, "patrol");
  assert.equal(readBriefing('{"objective":"patrol"}').objective, "exercise");
  assert.equal(flightFrom(phantom).objective, "patrol");
  const link = (query: string) => readPlan(new URLSearchParams(query)).objective;
  assert.deepEqual([link("objective=patrol&aircraft=phantom"), link("objective=patrol")], ["patrol", "free"]);
});
