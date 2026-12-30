import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { Airfield } from "./airfieldGeometry.ts";
import { stepAutonomousAircraft } from "./autonomousAircraft.ts";
import { FIGHT_FLOOR, readMeasures } from "./measures.ts";
import { createMorayAirTraffic } from "./morayAirTraffic.ts";
import { createMorayTheatre } from "./morayTheatre.ts";
import { newWorld, restoreWorld, saveWorld } from "./morayWorld.ts";
import type { SentRadio } from "./radioNetwork.ts";
import { needsDecision, radioReplies } from "./radioReplies.ts";
import { cruiserRadioStation } from "./radioStations.ts";
import { createShipGuns } from "./shipGuns.ts";
import { createFlightState } from "./simulation.ts";
import { createSkirmish, fireOdds, nearRange, skirmishStatus, stepSkirmish, type SkirmishEvent, type SkirmishInput } from "./skirmish.ts";
import { CRUISER_ID, createCruiser, stepSurfaceShip } from "./sovietCruiser.ts";
import { readSignals } from "./sovietSignals.ts";
import { createStores } from "./stores.ts";

const NM = 1852;
type At = { metres?: number; altitude?: number; mps?: number } & Partial<SkirmishInput>;
/** Steps once a second with the player `metres` north of her, moving away at `mps`. */
function play(seconds: number, at: (t: number, ship: ReturnType<typeof createCruiser>) => At, tension = 0, luck = 0.99) {
  const s = createSkirmish(), ship = createCruiser(), heat: SkirmishInput["heat"] = { tension }, events: (SkirmishEvent & { t: number })[] = [], fire: (string | undefined)[] = [];
  for (let t = 1; t <= seconds; t++) {
    const { metres = 30 * NM, altitude = 150, mps = 0, ...rest } = at(t, ship);
    events.push(...stepSkirmish(s, { time: t, seconds: 1, age: t, ship, lost: false, inTouch: true, confidence: 0.5, trust: 0.5, heat, nerve: 0.5, luck: () => luck,
      player: { north: ship.motion.north + metres, east: ship.motion.east, altitude, northMps: ship.motion.northMps + mps, eastMps: ship.motion.eastMps, doors: false }, ...rest }).map(e => ({ ...e, t })));
    fire[t] = ship.guns?.order;
  }
  return { s, ship, heat, events, fire, types: events.map(e => e.type) };
}

test("on a calm day she can be identified and shadowed without a word, however long it takes", () => {
  assert.deepEqual(play(1200, () => ({ metres: 1.5 * NM, altitude: 300 }), 0, 0).events, []);
  assert.deepEqual(play(1200, () => ({ metres: 4 * NM, altitude: 60 }), 100, 0.9).events.filter(e => e.type === "warned"), [], "even at the worst, shadowing distance is safe");
});

test("a low pass earns a warning, and turning away ends it", () => {
  const { types, events, heat, fire } = play(60, t => ({ metres: t < 5 ? 400 : 400 + 200 * (t - 4), mps: t < 5 ? 0 : 200 }));
  assert.deepEqual(types, ["warned", "heeded"]);
  assert.equal(events[0].type === "warned" && events[0].last, false);
  assert.equal(heat.tension, 0);
  assert.deepEqual([fire[2], fire[60]], ["track", "hold"]);
});

test("nobody is fired on without a last warning first, and tension only shifts the odds", () => {
  for (const tension of [0, 40, 70, 100]) for (const luck of [0, 0.5, 0.9]) {
    const { events } = play(400, () => ({ metres: 500, altitude: 100 }), tension, luck), shot = events.findIndex(e => e.type === "openedFire");
    if (shot >= 0) assert.ok(events.slice(0, shot).some(e => e.type === "warned" && e.last) && events[shot].t - events[0].t >= 30);
  }
  assert.equal(fireOdds(0.2, 0.5), 0);
  assert.ok(fireOdds(0.5, 0.5) < fireOdds(0.8, 0.5) && fireOdds(1, 0) < 1);
  assert.ok(fireOdds(0.8, 0.1) > fireOdds(0.8, 0.9), "unsure of herself, she is quicker to shoot");
  assert.ok(nearRange(0) < NM && nearRange(1) < 3 * NM);
  const patient = play(50, () => ({ metres: 500, altitude: 100 }), 0, 0);
  assert.ok(!patient.types.includes("openedFire"), "a calm day takes long pressing to spoil");
});

test("a player who pressed on is told to break off, waits longer for leave to shoot, and can end it by leaving", () => {
  const { events, heat, s } = play(200, t => ({ metres: t < 45 ? 500 : 6 * NM, altitude: 100 }), 60, 0), shot = events.find(e => e.type === "openedFire")!;
  assert.ok(shot.type === "openedFire" && shot.asked && !shot.bombed);
  const over = events.find(e => e.type === "fightOver")!;
  assert.ok(over.type === "fightOver" && over.how === "player");
  assert.ok(!events.some(e => e.type === "released"));
  assert.equal(heat.floor, FIGHT_FLOOR);
  assert.equal(s.fight, undefined);
});

test("she may fire on the Nimrod when things are very tense, and then trust decides how soon weapons are released", () => {
  const nimrod = (ship: ReturnType<typeof createCruiser>) => ({ north: ship.motion.north + 10_000, east: ship.motion.east, altitude: 900 });
  const run = (tension: number, trust: number, luck = 0) => play(120, (_t, ship) => ({ nimrod: nimrod(ship), trust }), tension, luck);
  assert.deepEqual(run(50, 0.5).events, []);
  assert.deepEqual(run(90, 0.5, 0.5).events, [], "likely never to happen on any one flight");
  const when = (trust: number) => { const { events } = run(90, trust); return events.find(e => e.type === "released")!.t - events[0].t; };
  assert.ok(when(0.6) < 10 && when(0.1) >= 38);
  const first = run(90, 0.5).events[0];
  assert.ok(first.type === "openedFire" && first.at === "nimrod" && !first.asked);
});

test("bombing without leave starts a fight at once and is never given leave; hits help her to give up", () => {
  const { events } = play(120, (t, ship) => { if (t === 5) ship.nearMisses++; return { metres: 3 * NM, altitude: 300 }; });
  assert.ok(events[0].type === "openedFire" && events[0].bombed && events[0].asked && events[0].t === 5);
  assert.ok(!events.some(e => e.type === "released"));
  const hit = play(120, (t, ship) => { if (t === 5) ship.nearMisses++; if (t === 20) ship.hits++; return { metres: 3 * NM }; }, 0, 0.3);
  assert.ok(hit.events.some(e => e.type === "fightOver" && e.how === "ship" && e.t === 20));
  assert.equal(hit.fire[20], "hold");
});

test("a fight never runs on for ever, and losing the aircraft in one is remembered", () => {
  const long = play(400, t => ({ metres: t < 60 ? 500 : 4 * NM, altitude: 100 }), 60, 0.2);
  assert.ok(long.events.some(e => e.type === "fightOver"));
  const lost = play(80, (t, ship) => { if (t === 5) ship.nearMisses++; return { metres: 2 * NM, ...(t === 30 ? { lost: true, player: undefined } : {}) }; });
  assert.ok(lost.events.some(e => e.type === "fightOver" && e.how === "lost"));
  assert.deepEqual(lost.heat.losses, [{ who: "buccaneer", at: 30 }]);
  assert.match(readSignals({ age: 40, notes: [] }, undefined, 3, lost.heat.losses).map(s => s.text).join(" "), /one Buccaneer short/);
});

test("every line of advice fits on the screen", () => {
  const base = createSkirmish(), fight = { at: "player", asked: true, bombed: false, seconds: 1, released: false, declined: false, joined: true, away: 0, thinks: 45, aims: 90 } as const;
  for (const s of [{ ...base, fight }, { ...base, fight: { ...fight, released: true } }, { ...base, fight: { ...fight, joined: false } }, { ...base, fight: { ...fight, released: true, joined: false } }, { ...base, warning: { pressed: 0, ignored: 0, clear: 0 } }, { ...base, warning: { pressed: 0, ignored: 1, clear: 0 } },
    ...(["ship", "player", "stopped", "lost", "order", "nimrod"] as const).map(how => ({ ...base, over: { how, asked: true, at: 0 } }))]) {
    const status = skirmishStatus(s, 100)!;
    assert.ok(status.todo.length <= 58 && status.mark!.id === CRUISER_ID, status.todo);
  }
  assert.equal(cruiserRadioStation.ship, CRUISER_ID);
});

test("her guns obey: warning shots fall harmlessly ahead, and a cease fire stops her", () => {
  const ship = createCruiser(), guns = createShipGuns(ship, 1), base = createFlightState("airborne", 0, { altitudeMetres: 600 });
  const at = (t: number) => ({ ...base, simulationTime: t, positionNed: { x: ship.motion.north + 3000, y: ship.motion.east, z: -600 } });
  const step = (from: number, to: number) => { for (let t = from; t < to; t += 0.1) guns.step(at(t)); };
  step(0, 5);
  assert.equal(guns.bursts.length, 0);
  ship.guns = { order: "warn", since: 5 };
  assert.ok(guns.tracking(5));
  step(5, 7);
  assert.ok(guns.bursts.length === 4 && guns.bursts.every(b => b.splash));
  ship.guns = { order: "free", since: 20 };
  step(20, 40);
  assert.ok(guns.bursts.some(b => !b.splash) && guns.firing(40));
  ship.guns = { order: "hold", since: 40 };
  assert.ok(!guns.firing(41) && !guns.tracking(41));
});

const field: Airfield = JSON.parse(readFileSync(new URL("./airfields/lossiemouth.json", import.meta.url), "utf8"));
/** The whole theatre at four steps a second, answering the first call that offers `reply`. */
function fly(seconds: number, where: (t: number, ship: ReturnType<typeof createCruiser>) => { metres: number; altitude?: number }, { reply, start, tension = 0, bomb }: { reply?: string; start?: number; tension?: number; bomb?: (t: number) => boolean } = {}) {
  const world = newWorld(3, { closeCruiser: true }), theatre = createMorayTheatre(field, () => 0, 3), ship = world.cruiser!, stores = createStores("free"), heard: SentRadio[] = [], status = new Set<string>();
  const aircraft = world.aircraft, base = createFlightState("airborne", 0, { altitudeMetres: 600 });
  theatre.state.tension = tension;
  if (start) theatre.startFight(start);
  let fought = false;
  for (let t = 0.25; t <= seconds; t += 0.25) {
    for (const { state } of aircraft) if (!state.sortie) stepAutonomousAircraft(state, 0.25);
    stepSurfaceShip(ship, 0.25, t);
    if (bomb?.(t)) ship.nearMisses++;
    const { metres, altitude = 600 } = where(t, ship);
    theatre.observe({ ...base, simulationTime: t, altitudeMeters: altitude, positionNed: { x: ship.motion.north - metres, y: ship.motion.east, z: -altitude }, velocityNed: { x: ship.motion.northMps, y: ship.motion.eastMps, z: 0 } },
      () => aircraft, () => [{ id: CRUISER_ID, state: ship }], undefined, false, stores);
    fought ||= theatre.fighting;
    if (theatre.danger) status.add(theatre.danger.todo.replace(/\d+/g, "#"));
    const call = theatre.next(t, { busy: false, routine: true });
    if (!call) continue;
    heard.push(call);
    const chosen = reply && needsDecision(call) ? radioReplies(call).find(r => r.clip === reply) : undefined;
    if (chosen) { assert.ok(theatre.ask({ reply: chosen, to: call }, call.stationId)); reply = undefined; }
  }
  return { theatre, world, ship, heard, status, fought, clips: heard.flatMap(h => h.clips ?? []), stores, time: seconds };
}

test("in the running theatre the Nimrod is fired on, weapons are released by radio, and an attack with leave is not held against the player", () => {
  const { clips, theatre, status, ship } = fly(420, t => ({ metres: t < 80 ? 6 * NM : t < 200 ? 3 * NM : 7 * NM }), { reply: "engaging", start: 10, bomb: t => t === 100 });
  const order = ["firedOn", "firedOnMariner", "engaging", "ceaseFire"].map(c => clips.indexOf(c));
  assert.deepEqual([...order].sort((a, b) => a - b), order, clips.join(" "));
  assert.ok(order.every(i => i >= 0) && !clips.includes("ceaseAttack") && !clips.includes("shadow"));
  assert.ok([...status].some(s => s.startsWith("CLEARED TO ATTACK")) && [...status].some(s => s.startsWith("FIGHT OVER")));
  assert.equal(ship.guns?.order, "hold");
  assert.equal(theatre.measures.encounters.at(-1)?.verdict, "defended");
  assert.ok(theatre.measures.trust > 0.5 && theatre.state.tension >= FIGHT_FLOOR - 1);
});

test("bombing her without leave still brings the old answer, and costs trust", () => {
  const { clips, theatre } = fly(400, t => ({ metres: t < 60 ? 3 * NM : 8 * NM }), { bomb: t => t === 40 });
  assert.ok(clips.includes("ceaseAttack") && !clips.includes("cleared") && !clips.includes("underFire"));
  assert.equal(theatre.measures.encounters.at(-1)?.verdict, "attacked");
  assert.ok(theatre.measures.trust < 0.25);
});

test("the ship speaks for herself, and what a fight leaves behind outlasts the flight", () => {
  const { heard, theatre, world, ship, stores, time } = fly(400, t => ({ metres: t < 150 ? 400 : 8 * NM, altitude: 100 }), { tension: 75 });
  assert.equal(heard.find(h => h.clips?.includes("warnOff"))?.stationId, cruiserRadioStation.id);
  assert.ok(theatre.state.floor && theatre.state.peaceUntil, "she fired");
  assert.equal(theatre.measures.encounters.at(-1)?.verdict, "provoked");
  const saved = saveWorld(world, { time, aircraft: createMorayAirTraffic().map(({ id, state }) => ({ id, state })), ships: stores.ships, cruiser: ship, stocks: { fuelStockKg: 1000, storeStock: 4 }, theatre: { ...theatre.state, losses: [{ who: "buccaneer", at: 0 }] }, soviet: theatre.soviet, measures: theatre.measures, radio: theatre.memory() });
  const back = restoreWorld(saved)!;
  assert.deepEqual([back.saved!.theatre.floor, back.saved!.theatre.losses, back.saved!.theatre.peaceUntil], [theatre.state.floor, [{ who: "buccaneer", at: 0 }], theatre.state.peaceUntil]);
  assert.ok(readMeasures(back.saved).tension >= 0.45);
});
