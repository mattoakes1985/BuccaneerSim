import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { Airfield } from "./airfieldGeometry.ts";
import { ARK_BUCCANEER_ID } from "./arkBuccaneer.ts";
import { stepAutonomousAircraft } from "./autonomousAircraft.ts";
import { reason, termsFor } from "./exerciseResults.ts";
import { GONE_SECONDS, lossesFromLink, lossSignals, missing, readLosses, type Loss } from "./losses.ts";
import { createMorayTheatre } from "./morayTheatre.ts";
import { liveBetweenFlights, newWorld, restoreWorld, saveWorld, type World } from "./morayWorld.ts";
import type { SentRadio } from "./radioNetwork.ts";
import { createFlightState } from "./simulation.ts";
import { CRUISER_ID, createCruiser, stepSurfaceShip } from "./sovietCruiser.ts";
import { readSignals } from "./sovietSignals.ts";
import { createSkirmish, stepSkirmish } from "./skirmish.ts";
import { createStores } from "./stores.ts";
import { isSceneLink, worldSummary } from "./worldStore.ts";

const NIMROD = "aircraft:nimrod-patrol-1", NM = 1852;
const field: Airfield = JSON.parse(readFileSync(new URL("./airfields/lossiemouth.json", import.meta.url), "utf8"));

/** She fires on the Nimrod with the player this far off. */
function chase(rangeNm: number, seed: number) {
  let n = seed;
  const luck = () => { n = Math.imul(n ^ n >>> 15, 0x2c1b3c6d) + 0x6d2b79f5 | 0; return ((n ^ n >>> 14) >>> 0) / 2 ** 32; };
  const s = createSkirmish(), ship = createCruiser(), heat = { tension: 85 } as Parameters<typeof stepSkirmish>[1]["heat"];
  s.startAt = 1;
  for (let t = 1; t < 700; t++) for (const e of stepSkirmish(s, { time: t, seconds: 1, age: t, ship, lost: false, inTouch: true, confidence: 0.5, trust: 0.5, heat, nerve: 0.5, luck, nimrod: { north: ship.motion.north + 9000, east: ship.motion.east, altitude: 900 },
    player: { north: ship.motion.north - rangeNm * NM, east: ship.motion.east, altitude: 600, northMps: 0, eastMps: 0, doors: false } })) if (e.type === "fightOver") return { how: e.how, at: t, heat };
  return assert.fail("it never ended");
}
test("left alone she sometimes shoots the Nimrod down, never at once, and a player within her reach prevents it", () => {
  const alone = Array.from({ length: 300 }, (_, i) => chase(20, i + 1)), down = alone.filter(r => r.how === "nimrod");
  assert.ok(down.length > 60 && down.length < 180, `${down.length} of 300`);
  assert.ok(down.every(r => r.at >= 90 && r.heat.tension === 100 && r.heat.losses?.[0].who === "nimrod"));
  assert.ok(Array.from({ length: 100 }, (_, i) => chase(4, i + 1)).every(r => r.how !== "nimrod"));
});

/** Flies with the player on the ground track of nothing in particular, and hands back what was heard. */
function fly(world: World, seconds: number, { down = false, ask = 0, losses }: { down?: boolean; ask?: number; losses?: Loss[] } = {}) {
  const theatre = createMorayTheatre(field, () => 0, world.seed, world.saved), ship = world.cruiser!, stores = createStores("free"), heard: SentRadio[] = [], start = world.time;
  if (losses) theatre.state.losses = losses;
  const aircraft = world.aircraft.filter(a => !missing(theatre.state.losses).has(a.id)), base = createFlightState("airborne", 0, { altitudeMetres: 900 });
  if (down) aircraft.find(a => a.id === NIMROD)!.state.down = true;
  let time = start;
  for (let t = 0.25; t <= seconds; t += 0.25) {
    time = start + t;
    for (const { state } of aircraft) if (!state.sortie) stepAutonomousAircraft(state, 0.25);
    stepSurfaceShip(ship, 0.25, time);
    theatre.observe({ ...base, simulationTime: time, altitudeMeters: 900, positionNed: { x: 5000, y: 5000, z: -900 } }, () => aircraft, () => [{ id: CRUISER_ID, state: ship }], undefined, false, stores);
    if (t === ask) assert.ok(theatre.ask({ position: NIMROD }, NIMROD));
    const call = theatre.next(time, { busy: false, routine: true });
    if (call) heard.push(call);
  }
  const text = saveWorld(world, { time, aircraft, ships: stores.ships, cruiser: ship, stocks: { fuelStockKg: 1000, storeStock: 4 }, theatre: theatre.state, soviet: theatre.soviet, measures: theatre.measures, radio: theatre.memory() });
  return { heard, theatre, text, clips: heard.flatMap(h => h.clips ?? []), aircraft };
}

test("with the Nimrod lost a Shackleton finds the cruiser, and the radio says why when she is called", () => {
  const { heard, clips } = fly(newWorld(3, { closeCruiser: true }), 240, { losses: [{ who: "nimrod", at: 0 }], ask: 150 });
  assert.equal(heard.find(h => h.clips?.includes("surface") && h.stationId.startsWith("aircraft:"))?.stationId, "aircraft:shackleton-patrol-1");
  assert.ok(clips.includes("marinerGone") && !heard.some(h => h.stationId === NIMROD));
});

test("a Nimrod that is hit glides into the sea in about a minute and says nothing routine on the way", () => {
  const { aircraft, heard } = fly(newWorld(3), 60, { down: true });
  const nimrod = aircraft.find(a => a.id === NIMROD)!.state;
  assert.ok(nimrod.altitude < 100 && nimrod.altitude > -20, `${nimrod.altitude}`);
  assert.ok(!heard.some(h => h.stationId === NIMROD));
});

test("losses last for whole flights in the saved world, the menu and the flight agree, and then they are made good", () => {
  const world = newWorld(3);
  let { text } = fly(world, 200, { losses: [{ who: "nimrod", at: 0 }, { who: "buccaneer", at: 0 }] });
  assert.deepEqual([JSON.parse(text).aircraft[NIMROD], JSON.parse(text).aircraft[ARK_BUCCANEER_ID]], [undefined, undefined]);
  const without: Record<string, number> = { [NIMROD]: 0, [ARK_BUCCANEER_ID]: 0 };
  let backs = 0;
  for (let flight = 0; flight < 14; flight++) {
    const said = worldSummary(text)!.room.signals.map(s => s.text).join(" "), next = restoreWorld(text);
    assert.ok(next, "the save is usable");
    liveBetweenFlights(next, 0.5);
    const gone = missing(next.saved!.theatre.losses);
    assert.equal(gone.has(NIMROD), said.includes("We have lost our Nimrod"));
    assert.equal(gone.has(ARK_BUCCANEER_ID), said.includes("Buccaneer short"));
    backs += Number(said.includes("A new Nimrod has arrived"));
    for (const id of gone) without[id]++;
    text = fly(next, 200).text;
  }
  assert.equal(backs, 1, "said once");
  assert.ok(without[NIMROD] >= 3 && without[NIMROD] <= 5 && without[ARK_BUCCANEER_ID] >= 5 && without[ARK_BUCCANEER_ID] <= 7, JSON.stringify(without));
  assert.ok(JSON.parse(text).aircraft[NIMROD] && JSON.parse(text).aircraft[ARK_BUCCANEER_ID]);
});

test("a cruiser put out of action is gone by the next flight without anyone calling it news", () => {
  const world = newWorld(3), ship = world.cruiser!;
  Object.assign(ship, { hits: 3, hitAt: 100, disabledAt: 110, way: 0 });
  const { text } = fly(world, 200), next = restoreWorld(text)!;
  assert.match(worldSummary(text)!.room.signals.map(s => s.text).join(" "), /not replaced their cruiser/);
  assert.ok(!isFinite(next.cruiser!.sunkAt));
  liveBetweenFlights(next, 0.5);
  assert.ok(isFinite(next.cruiser!.sunkAt));
  const tension = next.saved!.theatre.tension, after = fly(next, 60);
  assert.ok(!after.clips.includes("sunk") && after.theatre.state.tension <= tension);
  assert.ok(restoreWorld(after.text));
});

test("an old count of losses is read as fresh ones, and damaged ones are left off", () => {
  const { text } = fly(newWorld(3), 30), save = JSON.parse(text);
  save.theatre.lost = 2;
  assert.deepEqual(restoreWorld(JSON.stringify(save))!.saved!.theatre.losses!.map(l => l.who), ["buccaneer", "buccaneer"]);
  assert.deepEqual(readLosses([{ who: "nimrod", at: 5 }, { who: "nimrod", at: 50 }, { who: "bear", at: 1 }, null], 10), [{ who: "nimrod", at: 5 }]);
  assert.deepEqual(readLosses("nonsense", 10), []);
});

test("exercises stay close to home while the squadron is short, and the menu still has room for the news", () => {
  const terms = termsFor({ confidence: 0.5, tension: 0, trust: 0.5 }, true);
  assert.ok(terms.near && reason(terms).includes("an aircraft short"));
  const losses: Loss[] = [{ who: "nimrod", at: 0 }, { who: "buccaneer", at: 0 }];
  const lines = readSignals({ age: 60, notes: [{ at: 1, note: "passed" }, { at: 2, note: "nimrodDowned" }] }, undefined, 3, losses, true);
  assert.equal(lines.length, 4);
  assert.match(lines[3].text, /shot down our Nimrod/);
  assert.deepEqual(lossSignals(losses, GONE_SECONDS.buccaneer).length, 2);
  assert.deepEqual(lossesFromLink("nimrod,tank").map(l => l.who), ["nimrod"]);
  assert.ok(isSceneLink(new URLSearchParams("lost=nimrod")));
});
