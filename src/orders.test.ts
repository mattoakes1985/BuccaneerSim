import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { Airfield } from "./airfieldGeometry.ts";
import { stepSortie } from "./aiSortie.ts";
import { stepAutonomousAircraft } from "./autonomousAircraft.ts";
import { createMorayAirTraffic } from "./morayAirTraffic.ts";
import { createMorayTheatre, type PlayerTask } from "./morayTheatre.ts";
import { newWorld, restoreWorld, saveWorld } from "./morayWorld.ts";
import { createCallWatch } from "./callStatus.ts";
import { followCall, SHADOW_SECONDS, stepOrders, type OrderBook, type OrderEvent, type OrderInput } from "./orders.ts";
import { HULK, RANGE_TARGET } from "./fleet.ts";
import { START_POINT } from "./missionChoices.ts";
import type { SentRadio } from "./radioNetwork.ts";
import { needsDecision, radioReplies } from "./radioReplies.ts";
import { createFlightState } from "./simulation.ts";
import { CRUISER_ID, createCruiser, stepSurfaceShip } from "./sovietCruiser.ts";
import { createStores } from "./stores.ts";

const field: Airfield = JSON.parse(readFileSync(new URL("./airfields/lossiemouth.json", import.meta.url), "utf8"));
type Ship = NonNullable<OrderInput["ship"]>;
const seen: Ship = { id: CRUISER_ID, held: true, told: true, named: true, rangeNm: 20 };

/** Steps once a second. `at` changes the input at a given second. */
function play(seconds: number, at: (t: number) => Partial<Omit<OrderInput, "ship">> & { ship?: Partial<Ship> | null } = () => ({}), book: OrderBook = { nextOrder: 0, tension: 10 }, from = 0) {
  const events: (OrderEvent & { at: number })[] = [];
  for (let t = from + 1; t <= from + seconds; t++) {
    const { ship, ...rest } = at(t);
    for (const e of stepOrders(book, { time: t, seconds: 1, airborne: true, free: true, inTouch: true, attack: false, ...rest, ship: ship === null ? undefined : { ...seen, ...ship } })) events.push({ ...e, at: t });
  }
  return { book, events, types: events.map(e => e.type === "order" ? e.kind : e.type) };
}

test("naming the ship leads to an order to shadow her, and staying near ends it and calms the theatre", () => {
  const { book, events, types } = play(400, t => ({ ship: { named: t > 20, rangeNm: t > 40 ? 3 : 20 }, ...(t === 5 || t === 35 ? { answer: "accept" as const } : {}) }));
  assert.deepEqual(types, ["identify", "shadow", "relieved"]);
  assert.equal(events[2].at, 280);
  assert.equal(book.tension, 5);
  assert.deepEqual(play(1799, () => ({}), book, 280 + 120).types.filter(t => t !== "shadow"), []);
  assert.equal(play(1800, () => ({}), { nextOrder: book.nextOrder, tension: 0 }, 280).types.length, 1, "asked again only after half an hour");
});

test("turning it down, or leaving her after agreeing, loses the ship and leaves tension alone", () => {
  const refused = play(10, t => (t === 5 ? { answer: "decline" } : {}));
  assert.deepEqual([refused.book.tension, refused.book.order, refused.book.lostUntil], [10, undefined, 905]);
  assert.equal(play(894, () => ({}), refused.book, 10).types.length, 0);
  const left = play(500, t => ({ ship: { rangeNm: t < 100 ? 2 : 12 }, ...(t === 3 ? { answer: "accept" as const } : {}) }));
  assert.equal(left.types[1], "unwatched");
  assert.equal(left.events[1].at, 99 + 181);
  assert.deepEqual([left.book.tension, left.book.lostUntil], [10, 1180]);
});

test("an order nobody answered costs nothing", () => {
  const { book, types } = play(400);
  assert.deepEqual([types, book.tension, book.order], [["shadow"], 10, undefined]);
  assert.equal(book.lostUntil, undefined);
});

test("orders wait while the player is parked, busy, out of touch or unaware of her, and none survive an attack or her loss", () => {
  for (const no of [{ airborne: false }, { free: false }, { inTouch: false }, { ship: { held: false } }, { ship: { named: false, told: false } }, { ship: null }]) assert.deepEqual(play(60, () => no).types, []);
  const book: OrderBook = { nextOrder: 0, tension: 0 };
  play(10, t => (t === 3 ? { answer: "accept" } : {}), book);
  play(5000, () => ({ airborne: false }), book, 10);
  assert.ok(book.order, "refuelling does not lose the order");
  play(1, () => ({ attack: true }), book, 5010);
  assert.deepEqual([book.order, book.nextOrder], [undefined, 5911]);
  const lost: OrderBook = { nextOrder: 0, tension: 0 };
  play(5, t => (t === 5 ? { ship: null } : {}), lost);
  assert.equal(lost.order, undefined);
});

/** The whole Moray area with the Nimrod finding the cruiser. The player answers each call as told, and flies to her once they have agreed to. */
function sortie(answers: string[], { seconds = 700, task: start, seed = 1, interrupt = true }: { seconds?: number; task?: Partial<PlayerTask>; seed?: number; /** An exercise is interrupted as soon as there is something to ask. */ interrupt?: boolean } = {}) {
  const aircraft = createMorayAirTraffic(0, undefined, seed), cruiser = createCruiser(true), theatre = createMorayTheatre(field, () => 0, seed), base = createFlightState("airborne", 0);
  if (interrupt) theatre.interrupt();
  const find = (id: string) => aircraft.find(a => a.id === id)?.state;
  const calls: SentRadio[] = [], replies = [...answers];
  const task: PlayerTask = { objective: "free", contact: undefined, selected: "alpha", training: false, ...start }, resumed: number[] = [];
  const watch = createCallWatch(), shown: string[] = [];
  let going = false;
  for (let i = 1; i <= seconds * 10; i++) {
    const time = i / 10;
    for (const { state } of aircraft) state.sortie ? stepSortie(state, 0.1, undefined, find, time) : stepAutonomousAircraft(state, 0.1);
    stepSurfaceShip(cruiser, 0.1, time);
    const near = going ? cruiser.motion.north - 1500 : -2000, east = going ? cruiser.motion.east : -4000;
    theatre.observe({ ...base, simulationTime: time, onGround: false, altitudeMeters: 1500, heightAboveGroundMeters: 1500, positionNed: { x: near, y: east, z: -1500 }, velocityNed: { x: 0, y: 0, z: 0 } },
      () => aircraft, () => [{ id: CRUISER_ID, state: cruiser }], undefined, false, task);
    const { over, status } = watch(theatre, CRUISER_ID, task.objective === "contact" ? task.contact : undefined, "NEXT", time);
    // The countdowns are left out, so each stage appears once.
    const stage = status && `${status.state}: ${status.todo.replace(/ · [\d:]+( LEFT)?$/, "")}`;
    if (stage && stage !== shown.at(-1)) shown.push(stage);
    if (over) { Object.assign(task, { objective: "free", contact: undefined }, start); resumed.push(time); }
    const sent = theatre.next(time, { busy: false, routine: true });
    if (!sent) continue;
    calls.push(sent);
    if (sent.contact?.id !== CRUISER_ID || !needsDecision(sent) || !replies.length) continue;
    const label = replies.shift()!, reply = radioReplies(sent).find(r => r.label === label);
    assert.ok(reply, `"${label}" is not offered for: ${sent.text}`);
    assert.ok(theatre.ask({ reply, to: sent }, sent.stationId));
    if (label !== "Unable") { going = true; Object.assign(task, { objective: "contact", contact: CRUISER_ID }); }
  }
  return { theatre, cruiser, aircraft, task, resumed, shown, calls, lines: calls.map(c => c.text) };
}
function inOrder(lines: string[], wanted: string[]) {
  let at = -1;
  for (const text of wanted) {
    const next = lines.findIndex((l, i) => i > at && l.includes(text));
    assert.ok(next > at, `"${text}" missing or out of order in:\n${lines.join("\n")}`);
    at = next;
  }
}

test("in the running theatre the player finds the cruiser, is told to shadow her, and is relieved", () => {
  const { theatre, lines, shown, task } = sortie(["Investigating", "Shadowing"]);
  assert.deepEqual(shown, ["open: IDENTIFY THE SHIP · FLY WITHIN 2 NM", "counting: IN SIGHT · STAY CLOSE", "counting: IDENTIFIED · WAIT FOR ORDERS",
    "open: NEW ORDER · SHADOW THE SHIP · ANSWER IN COMMS", "counting: SHADOWING · STAY WITHIN 5 NM", "done: JOB DONE · SOVIET CRUISER SHADOWED"]);
  assert.equal(task.objective, "free");
  inOrder(lines, ["Unidentified. Investigate.", "Jackal One, investigating.", "One Soviet cruiser", "Shadow the ship", "Jackal One, shadowing.", "The contact is yours", "You are relieved"]);
  assert.equal(lines.filter(l => l.includes("Investigate.")).length, 1, "asked once to find her");
  assert.deepEqual([theatre.order, theatre.state.alert], [undefined, "normal"]);
});

test("refusing to find her loses her until she is found afresh, without raising the alert state", () => {
  const { theatre, lines, calls } = sortie(["Unable"], { seconds: 1100 });
  inOrder(lines, ["Unidentified. Investigate.", "Jackal One, unable.", "Nobody will be watching the ship", "New surface contact"]);
  const about = calls.filter(c => c.contact?.id === CRUISER_ID && needsDecision(c));
  assert.ok(about.length === 2 && about[1].simulationTime - about[0].simulationTime > 900, "silence while she is lost");
  assert.deepEqual([theatre.order?.kind, theatre.state.alert, theatre.state.tension], ["identify", "normal", 0]);
});

test("a training flight or another mission brings no orders", () => {
  for (const task of [{ training: true }, { objective: "ark" as const }]) {
    const { theatre, lines } = sortie([], { seconds: 300, task });
    assert.equal(theatre.order, undefined);
    assert.ok(!lines.some(l => l.includes("Shadow the ship")));
  }
});

test("the next flight does not inherit an unfinished order, and is asked afresh", () => {
  const { theatre, cruiser, aircraft } = sortie(["Investigating", "Shadowing"], { seconds: 200 });
  assert.equal(theatre.order?.accepted, true);
  const world = newWorld(1), stores = createStores("free");
  const text = saveWorld(world, { time: 200, aircraft, ships: stores.ships, cruiser, stocks: { fuelStockKg: 1000, storeStock: 4 }, theatre: theatre.state, soviet: theatre.soviet, measures: theatre.measures, radio: theatre.memory() });
  const saved = restoreWorld(text)!.saved!;
  assert.equal(saved.theatre.order, undefined);
  assert.ok(createMorayTheatre(field, () => 0, 1, saved).recognised(CRUISER_ID), "she is still known");
  const old = JSON.parse(text);
  delete old.theatre.nextOrder;
  assert.equal(restoreWorld(JSON.stringify(old))!.saved!.theatre.nextOrder, 0);
});

const looking = { objective: "contact" as const, contact: HULK }, attacking = { objective: "target" as const, selected: HULK };

test("a real call interrupts an exercise, says that it is real, and gives the exercise back when it is over", () => {
  for (const task of [looking, attacking, { objective: "target" as const, selected: RANGE_TARGET }, { objective: "contact" as const, contact: START_POINT }]) {
    const { lines, resumed, calls, theatre } = sortie(["Investigating", "Shadowing"], { task });
    inOrder(lines, ["No duff, no duff. New surface contact", "Jackal One, investigating.", "One Soviet cruiser", "Shadow the ship", "You are relieved"]);
    assert.equal(resumed.length, 1, "once, not between finding her and shadowing her");
    assert.equal(theatre.order, undefined);
  }
});

test("turning a real call down leaves the exercise running", () => {
  const { lines, resumed, task } = sortie(["Unable"], { seconds: 400, task: looking });
  inOrder(lines, ["No duff, no duff.", "Jackal One, unable.", "Nobody will be watching the ship"]);
  assert.deepEqual([resumed, task.contact], [[], HULK]);
});

test("a call about the ship that goes no further than naming her gives the exercise back too", () => {
  const { resumed, theatre, shown } = sortie(["Investigating", "Unable"], { seconds: 400, task: looking });
  assert.equal(shown.at(-1), "done: JOB DONE · SOVIET CRUISER IDENTIFIED");
  assert.equal(resumed.length, 1);
  assert.equal(theatre.order, undefined);
});

test("most exercises run on undisturbed with a cruiser close by, and which ones do not cannot be told beforehand", () => {
  const flights = Array.from({ length: 24 }, (_, i) => sortie([], { seconds: 600, task: looking, seed: 100 + i * 7, interrupt: false }));
  const first = flights.flatMap(({ calls }) => calls.find(c => c.clips?.includes("noDuff"))?.simulationTime ?? []);
  assert.ok(first.length >= 1 && first.length <= 8, `${first.length} of 24 interrupted within ten minutes`);
  assert.ok(first.filter(t => t < 120).length <= 2, "rarely early");
  // The crew is not told about contacts it is not being asked to deal with.
  const quiet = flights.filter(({ calls }) => !calls.some(c => c.clips?.includes("noDuff")));
  assert.ok(quiet.every(({ calls, theatre }) => !theatre.order && !calls.some(c => c.recipientId === "aircraft:player" && c.contact && !c.contact.friendly)));
});

test("a crew that turns a call down is usually left alone for the rest of the exercise", () => {
  // She is found again after 15 minutes, which used to bring the next call every time.
  const asked = Array.from({ length: 12 }, (_, i) => sortie(["Unable"], { seconds: 1200, task: looking, seed: 200 + i * 7 }).calls.filter(c => c.clips?.includes("noDuff") && needsDecision(c)).length);
  assert.ok(asked.every(n => n >= 1));
  assert.ok(asked.filter(n => n > 1).length <= 5, `asked ${asked.join(" ")} times`);
});

test("nobody is sent to look at anything on the way home", () => {
  const { lines, theatre } = sortie([], { seconds: 300, task: { objective: "lossiemouth" } });
  assert.ok(lines.some(l => l.includes("New surface contact") && l.includes("Stand by.")));
  assert.ok(!lines.some(l => /Investigate|No duff|Can you/.test(l)));
  assert.equal(theatre.order, undefined);
});

test("a flight that is not an exercise hears no such warning", () => {
  assert.ok(!sortie(["Investigating"], { seconds: 200 }).lines.some(l => l.includes("No duff")));
});

test("following a call ends when the player does something else, without giving anything back", () => {
  const agreed = { accepted: () => true, engaged: () => true }, done = { accepted: () => false, engaged: () => false };
  assert.deepEqual(followCall(undefined, "a", agreed), { call: "a", over: false });
  assert.deepEqual(followCall("a", undefined, agreed), { call: undefined, over: false });
  assert.deepEqual(followCall("a", "a", done), { over: true });
  assert.deepEqual(followCall(undefined, "a", done), { call: undefined, over: false });
});

test("a player shadowing the ship is not asked to look at an aircraft as well", () => {
  const { lines } = sortie(["Investigating", "Shadowing"], { seconds: 270 });
  assert.ok(lines.some(l => l.includes("Keep clear.")), "the aircraft was reported");
  assert.ok(!lines.some(l => l.includes("Can you investigate")));
});
