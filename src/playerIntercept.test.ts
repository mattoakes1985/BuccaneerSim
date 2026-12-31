import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { Airfield } from "./airfieldGeometry.ts";
import { phantomDefinition } from "./aircraftDefinitions/phantom.ts";
import { stepSortie } from "./aiSortie.ts";
import { stepAutonomousAircraft } from "./autonomousAircraft.ts";
import { BEAR_ID } from "./bearPatrol.ts";
import { createCallWatch } from "./callStatus.ts";
import { createMorayAirTraffic } from "./morayAirTraffic.ts";
import { createMorayTheatre, type PlayerTask } from "./morayTheatre.ts";
import { allChoices } from "./missionChoices.ts";
import type { SentRadio } from "./radioNetwork.ts";
import { needsDecision, radioReplies } from "./radioReplies.ts";
import { fighterRadioStation, flyAs, playerRadioStation, transmissionCaption } from "./radioStations.ts";
import { createFlightState } from "./simulation.ts";
import { CRUISER_ID } from "./sovietCruiser.ts";
import { createStores } from "./stores.ts";

const field: Airfield = JSON.parse(readFileSync(new URL("./airfields/lossiemouth.json", import.meta.url), "utf8"));
const STEP = 1 / 30, NM = 1852, base = { ...createFlightState("runway", 0), aircraft: phantomDefinition.id, fuelKg: 5000 };

/** A Phantom on the runway at Lossiemouth. It answers ten seconds after the call, takes off 30 s later, and flies to the Bear. */
function sortie({ answer = "Scrambling" as string | null, takeOff = answer === "Scrambling", leave = false, seconds = 2400, seed = 2, locks = false, shoot = false } = {}) {
  flyAs(fighterRadioStation);
  const aircraft = createMorayAirTraffic(0, 200, seed), theatre = createMorayTheatre(field, () => 0, seed), lines: string[] = [], calls: SentRadio[] = [], shown: string[] = [];
  const find = (id: string) => aircraft.find(a => a.id === id)?.state, bear = find(BEAR_ID)!, watch = createCallWatch();
  const at = { north: 0, east: 0, altitude: 10 };
  let north = 0, east = 0, asked: SentRadio | undefined, answered = false, task: PlayerTask = { objective: "free", contact: undefined, selected: "alpha", training: false }, reached = 0, sabreAt = 0;
  for (let i = 1; i <= seconds / STEP; i++) {
    const t = i * STEP, go = takeOff && !!asked && t > asked.simulationTime + 40, n = bear.north - at.north, e = bear.east - 600 - at.east, range = Math.hypot(n, e);
    if (go && leave && theatre.recognised(BEAR_ID)) { north = -250; east = 0; at.north += north * STEP; }
    else if (go) {
      const step = Math.min(range, 300 * STEP);
      north = range ? n / range * step / STEP : 0; east = range ? e / range * step / STEP : 0;
      at.north += north * STEP; at.east += east * STEP;
      at.altitude += Math.max(-60, Math.min(60, bear.altitude - at.altitude)) * STEP;
      if (range < 1000) reached ||= t;
    }
    const flight = { ...base, simulationTime: t, onGround: !go, altitudeMeters: at.altitude, positionNed: { x: at.north, y: at.east, z: -at.altitude }, velocityNed: { x: north, y: east, z: 0 } };
    const other = { north: at.north, east: at.east, altitude: at.altitude, speed: Math.hypot(north, east), northMps: north, eastMps: east, climbMps: 0 };
    for (const { state } of aircraft) state.sortie ? stepSortie(state, STEP, other, find) : stepAutonomousAircraft(state, STEP);
    if (locks) theatre.lockedOn(go && range < 40 * NM ? BEAR_ID : undefined);
    if (shoot && !bear.down && theatre.recognised(BEAR_ID)) { bear.down = true; theatre.shotDown(BEAR_ID, bear); }
    theatre.observe(flight, () => aircraft, () => [], undefined, false, task);
    const take = theatre.takeTask();
    if (take) task = { ...task, objective: "contact", contact: take };
    const { status, over } = watch(theatre, CRUISER_ID, task.objective === "contact" ? task.contact : undefined, "NEXT", t), stage = status?.todo.replace(/ · \d$/, "");
    if (stage && stage !== shown.at(-1)) shown.push(stage);
    if (over) task = { ...task, objective: "free", contact: undefined };
    if (theatre.state.target && !sabreAt) sabreAt = t;
    const sent = theatre.next(t, { busy: false, routine: true });
    if (sent) { lines.push(transmissionCaption(sent)); calls.push(sent); }
    if (sent && needsDecision(sent) && sent.contact?.id === BEAR_ID) asked ??= sent;
    if (asked && answer && !answered && t > asked.simulationTime + 10) {
      answered = true;
      theatre.ask({ reply: radioReplies(asked).find(r => r.label === answer)!, to: asked }, asked.stationId);
    }
  }
  flyAs(playerRadioStation);
  if (process.env.SHOW) { for (const c of calls) console.log(c.simulationTime.toFixed(0).padStart(5), transmissionCaption(c)); console.log(shown, { reached, sabreAt }); }
  return { lines, shown, asked, sabreAt, reached, theatre, calls };
}
const inOrder = (lines: string[], texts: string[]) => {
  let at = -1;
  for (const text of texts) {
    const next = lines.findIndex((l, i) => i > at && l.includes(text));
    assert.ok(next > at, `"${text}" missing or out of order in:\n${lines.join("\n")}`);
    at = next;
  }
};

test("a parked Phantom is scrambled, steered to the Bear, stays until it goes home, and Sabre is not needed", () => {
  const { lines, shown, theatre, sabreAt } = sortie({ seconds: 900 });
  inOrder(lines, ["Falcon One, Moray Radar. Scramble, scramble. Unidentified contact, bearing", "Falcon One, scrambling.", "Steer", "tally. One Soviet Bear", "Stay with it until it turns for home", "It is going home. You are released"]);
  inOrder(shown, ["IDENTIFY THE AIRCRAFT", "IN SIGHT", "STAY WITH IT UNTIL IT TURNS FOR HOME", "JOB DONE · THE BEAR HAS GONE HOME"]);
  assert.equal(sabreAt, 0);
  assert.equal(theatre.measures.encounters.some(e => e.verdict === "abandoned"), false);
  assert.ok(!lines.some(l => l.includes("Jackal")));
});
test("a player who cannot go, or does not, leaves it to Sabre and is not blamed", () => {
  for (const [answer, after] of [["Unable", 40], [null, 110]] as const) {
    const { lines, sabreAt, asked, theatre } = sortie({ answer, seconds: 800 });
    assert.ok(sabreAt > 0 && sabreAt - asked!.simulationTime < after, `${answer}: Sabre sent at ${sabreAt}`);
    inOrder(lines, [answer ? "Leave it to Sabre" : "Leave the contact to Sabre"]);
    assert.ok(!theatre.measures.encounters.some(e => e.player));
  }
});
test("leaving the Bear before it goes counts against the player", () => {
  const { lines, shown, theatre } = sortie({ leave: true, seconds: 1500 });
  inOrder(lines, ["Stay with it until it turns for home", "You left the contact"]);
  assert.equal(shown.at(-1), "JOB OVER · YOU LEFT THE BEAR");
  assert.equal(theatre.measures.encounters.filter(e => e.verdict === "abandoned").length, 1);
});
test("the crew say when their own radar has it, and are given no more steers", () => {
  const { calls } = sortie({ locks: true, seconds: 900 }), at = calls.findIndex(c => c.text.includes("contact on our own radar"));
  assert.ok(at > 0);
  assert.ok(!calls.slice(at).some(c => c.clips?.includes("steer")));
});
test("shooting the Bear down is an attack without leave, and it is gone from the radio", () => {
  const { lines, shown, theatre } = sortie({ shoot: true, seconds: 1200 });
  inOrder(lines, ["Cease attack"]);
  assert.equal(shown.at(-1), "JOB OVER · YOU SHOT DOWN THE BEAR");
  assert.deepEqual(theatre.measures.encounters.map(e => e.verdict), ["attacked"]);
  assert.ok(theatre.state.tension > 20 && theatre.measures.trust < 0.3);
  assert.equal(theatre.soviet!.bear.aim, "rest");
});
test("a Phantom is offered aircraft to intercept and a Buccaneer ships to investigate", () => {
  const plot = { north: 0, east: 0, friendly: false, time: 0, rangeNm: 9 }, contacts = [{ ...plot, id: "a", name: "Unidentified" }, { ...plot, id: "s", name: "Ship", surface: true }];
  const labels = (loadout: 0 | 8) => allChoices({ stores: createStores("free", "alpha", loadout), contacts, runways: [], carrier: false }).map(c => c.label.split(" ")[0]);
  assert.deepEqual([labels(0), labels(8)], [["INTERCEPT", "STEER"], ["INVESTIGATE", "STEER"]]);
});
