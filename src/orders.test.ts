import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { Airfield } from "./airfieldGeometry.ts";
import { stepSortie } from "./aiSortie.ts";
import { stepAutonomousAircraft } from "./autonomousAircraft.ts";
import { createMorayAirTraffic } from "./morayAirTraffic.ts";
import { createMorayTheatre, type PlayerTask } from "./morayTheatre.ts";
import { newWorld, restoreWorld, saveWorld } from "./morayWorld.ts";
import { orderText, stepOrders, type OrderBook, type OrderEvent, type OrderInput } from "./orders.ts";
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

test("the mission line says what is wanted and how long is left", () => {
  const order = { target: CRUISER_ID, accepted: true, idle: 0, held: 89.5 };
  assert.equal(orderText({ ...order, kind: "shadow" }), "STAY WITHIN 5 NM · 2:31 LEFT");
  assert.match(orderText({ ...order, kind: "identify" }), /IDENTIFY/);
});

/** The whole Moray area with the Nimrod finding the cruiser. The player answers each call as told, and flies to her once they have agreed to. */
function sortie(answers: string[], { seconds = 700, task }: { seconds?: number; task?: Partial<PlayerTask> } = {}) {
  const aircraft = createMorayAirTraffic(0, undefined, 1), cruiser = createCruiser(true), theatre = createMorayTheatre(field, () => 0, 1), base = createFlightState("airborne", 0);
  const find = (id: string) => aircraft.find(a => a.id === id)?.state;
  const calls: SentRadio[] = [], replies = [...answers];
  let going = false;
  for (let i = 1; i <= seconds * 10; i++) {
    const time = i / 10;
    for (const { state } of aircraft) state.sortie ? stepSortie(state, 0.1, undefined, find, time) : stepAutonomousAircraft(state, 0.1);
    stepSurfaceShip(cruiser, 0.1, time);
    const near = going ? cruiser.motion.north - 1500 : -2000, east = going ? cruiser.motion.east : -4000;
    theatre.observe({ ...base, simulationTime: time, onGround: false, altitudeMeters: 1500, heightAboveGroundMeters: 1500, positionNed: { x: near, y: east, z: -1500 }, velocityNed: { x: 0, y: 0, z: 0 } },
      () => aircraft, () => [{ id: CRUISER_ID, state: cruiser }], undefined, false, { objective: "free", contact: undefined, training: false, ...task });
    const call = theatre.next(time, { busy: false, routine: true });
    if (!call) continue;
    calls.push(call);
    if (call.contact?.id !== CRUISER_ID || !needsDecision(call) || !replies.length) continue;
    const label = replies.shift()!, reply = radioReplies(call).find(r => r.label === label);
    assert.ok(reply, `"${label}" is not offered for: ${call.text}`);
    assert.ok(theatre.ask({ reply, to: call }, call.stationId));
    if (label !== "Unable") going = true;
  }
  return { theatre, cruiser, aircraft, calls, lines: calls.map(c => c.text) };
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
  const { theatre, lines } = sortie(["Investigating", "Shadowing"]);
  inOrder(lines, ["Unidentified. Investigate.", "Jackal One, investigating.", "One Soviet cruiser", "Shadow the ship", "Jackal One, shadowing.", "The contact is yours", "You are relieved"]);
  assert.equal(lines.filter(l => l.includes("Investigate.")).length, 1, "asked once to find her");
  assert.deepEqual([theatre.order, theatre.state.alert], [undefined, "normal"]);
});

test("refusing to find her loses her until she is found afresh, without raising the alert state", () => {
  const { theatre, lines, calls } = sortie(["Unable"], { seconds: 1100 });
  inOrder(lines, ["Unidentified. Investigate.", "Jackal One, unable.", "Nobody will be watching the ship", "unidentified surface contact", "Unidentified. Investigate."]);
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

test("an order is kept with the saved world, and older saves open without one", () => {
  const { theatre, cruiser, aircraft } = sortie(["Investigating", "Shadowing"], { seconds: 200 });
  assert.equal(theatre.order?.accepted, true);
  const world = newWorld(1), stores = createStores("free");
  const text = saveWorld(world, { time: 200, aircraft, ships: stores.ships, cruiser, stocks: { fuelStockKg: 1000, storeStock: 4 }, theatre: theatre.state, soviet: theatre.soviet, measures: theatre.measures, radio: theatre.memory() });
  assert.deepEqual(restoreWorld(text)!.saved!.theatre.order, theatre.order);
  const old = JSON.parse(text);
  delete old.theatre.order;
  delete old.theatre.nextOrder;
  assert.equal(restoreWorld(JSON.stringify(old))!.saved!.theatre.nextOrder, 0);
});
