import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { liveOn, newWorld, restoreWorld, saveWorld } from "./morayWorld.ts";
import { boardWords, opsRoom } from "./opsRoom.ts";
import { roomSample } from "./roomSamples.ts";
import { createSovietState } from "./sovietForces.ts";
import { worldAge, worldSummary } from "./worldStore.ts";
import { createMeasures } from "./measures.ts";
import { createTheatreState } from "./theatre.ts";
import { BEAR_ID } from "./bearPatrol.ts";

const words = (room: ReturnType<typeof opsRoom>) => Object.fromEntries(room.board.map(r => [r.name, r.word]));

test("the room looks different after a quiet spell and after an incident", () => {
  const quiet = worldSummary(roomSample("quiet"))!.room, incident = worldSummary(roomSample("incident"))!.room;
  assert.deepEqual(words(quiet), { "Alert state": "normal", Buccaneers: "ready", Phantoms: "ready", Nimrod: "patrol", "Ark Royal": "ready", "Soviet cruiser": "gone" });
  assert.deepEqual(words(incident), { "Alert state": "high", Buccaneers: "short", Phantoms: "turning", Nimrod: "lost", "Ark Royal": "low", "Soviet cruiser": "near" });
  assert.ok(!quiet.signals.some(s => s.precedence === "immediate") && incident.signals.some(s => s.precedence === "immediate"));
  assert.deepEqual(incident.totals, ["3 exercises", "best bombing 61 m", "1 aircraft lost"]);
  assert.deepEqual([incident.exercises[0].remark, incident.calls[0].duty], ["Aircraft lost", "Soviet cruiser"]);
});

test("nothing in the room gives a figure for confidence, tension or trust", () => {
  const save = (n: number) => JSON.stringify(opsRoom({ theatre: { tension: n * 100, floor: n * 50 }, soviet: { age: 100, notes: [] }, measures: { confidence: n, trust: n, encounters: [] } }, worldAge));
  assert.equal(save(0.13), save(0.87));
});

test("a damaged or empty save still opens the room", () => {
  for (const bad of [undefined, null, 7, {}, { theatre: 3, soviet: { age: "x" }, measures: { encounters: [null, { player: true, verdict: "toString", at: 1 }] }, exercises: [null], stocks: [] }]) {
    const room = opsRoom(bad, worldAge);
    assert.deepEqual([room.alert, room.exercises, room.calls, room.signals], ["normal", [], [], []]);
  }
});

test("every word on the board has its picture", () => {
  for (const word of [...Object.keys(boardWords), "ready-2", "ready-3"]) assert.ok(existsSync(new URL(`./briefing/word-${word}.webp`, import.meta.url)), word);
});

test("opening the menu lives the hours since the last flight once, and the flight then carries on from there", () => {
  const world = newWorld(3), bear = world.aircraft.find(a => a.id === BEAR_ID)!.state;
  world.time = 900;
  world.exercises = [{ kind: "range", time: 800, met: 1, of: 3 }];
  const text = saveWorld(world, { time: 900, aircraft: world.aircraft, cruiser: world.cruiser!, theatre: createTheatreState(), measures: createMeasures(), radio: { known: [], reported: {} },
    soviet: createSovietState(3, bear.route.map(w => ({ ...w })), bear.waypoint, 0, 900), stocks: { fuelStockKg: 9000, storeStock: 5 },
    ships: (["alpha", "bravo", "charlie"] as const).map(id => ({ id, trackTime: 900, ...world.damage[id] })) });
  const next = liveOn(text, 0.5)!, before = JSON.parse(text), after = JSON.parse(next);
  assert.ok(restoreWorld(next));
  assert.ok(after.soviet.age > before.soviet.age + 3600 && after.soviet.leftAt === before.soviet.age);
  assert.deepEqual([after.time, after.stocks, after.exercises], [before.time, before.stocks, before.exercises]);
  assert.equal(liveOn(next, 0.9), undefined);
  assert.ok(worldSummary(next)!.room.signals.every(s => !s.ago || s.fresh));
  assert.equal(liveOn("{", 0.5), undefined);
});
