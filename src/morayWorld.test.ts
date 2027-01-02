import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { Airfield } from "./airfieldGeometry.ts";
import { runwayBusy } from "./aiSortie.ts";
import type { AutonomousAircraft } from "./autonomousAircraft.ts";
import { BEAR_ID } from "./bearPatrol.ts";
import { carrierPose, localPoint } from "./carrier.ts";
import { createDeckService } from "./deckService.ts";
import { createMorayTheatre } from "./morayTheatre.ts";
import { clearTheStart, newWorld, placeShips, restoreWorld, saveWorld, type World } from "./morayWorld.ts";
import { PHANTOM_PATROL_ID } from "./phantomPatrol.ts";
import { transmissionCaption } from "./radioStations.ts";
import { createSimulationSession } from "./simulationSession.ts";
import { createFlightState, flatFlightEnvironment, neutralControls } from "./simulation.ts";
import { startMoray } from "./sortie.ts";
import { CRUISER_ID, type SurfaceShip } from "./sovietCruiser.ts";
import { createStores } from "./stores.ts";
import { forgetWorld, isSceneLink, readWorld, takeForgotten, worldAge, worldSummary, writeWorld } from "./worldStore.ts";

const field: Airfield = JSON.parse(readFileSync(new URL("./airfields/lossiemouth.json", import.meta.url), "utf8"));
const runway = (time: number) => startMoray("runway", field, { northMetres: 0, eastMetres: 0, headingRadians: 0 }, 300, time);

/** One flight in a world, joined up as main.ts does it. The player sits far out of the way. */
function fly(world: World) {
  const stores = createStores(), service = createDeckService(world.stocks.fuelKg, Math.floor(world.stocks.stores));
  placeShips(world, stores);
  const parked = createFlightState("runway", 0, { simulationTime: world.time, northMetres: -60_000 });
  const session = createSimulationSession(parked, stores, true, service);
  for (const a of world.aircraft) session.addAircraft(a.id, a.state);
  session.addShip(CRUISER_ID, world.cruiser!);
  const theatre = createMorayTheatre(field, () => 0, world.seed, world.saved);
  const aircraft = () => world.aircraft.map(({ id }) => ({ id, state: session.registry.get(id)!.state as AutonomousAircraft }));
  const cruiser = () => session.registry.get(CRUISER_ID)!.state as SurfaceShip;
  return {
    stores, service, session, theatre, aircraft, cruiser,
    run(seconds: number) {
      for (let i = 0; i < seconds * 10; i++) session.advance(neutralControls, 0.1, flatFlightEnvironment, () => 0,
        state => theatre.observe(state, aircraft, () => [{ id: CRUISER_ID, state: cruiser() }]));
    },
    save: () => saveWorld(world, { time: session.flight.simulationTime, aircraft: aircraft(), ships: stores.ships, cruiser: cruiser(), stocks: service, theatre: theatre.state, soviet: theatre.soviet, measures: theatre.measures, radio: theatre.memory() }),
  };
}
const quiet = <T>(work: () => T): T => { const { warn } = console; console.warn = () => {}; try { return work(); } finally { console.warn = warn; } };

// One long flight from a Bear close at hand, saved every four minutes: scramble, intercept, shadowing, recovery and turn-round.
const longFlight = fly(newWorld(1, { bear: 200 }));
const saves: { text: string; leg: string }[] = [];
for (let i = 0; i < 14; i++) {
  longFlight.run(i ? 240 : 30);
  saves.push({ text: longFlight.save(), leg: longFlight.aircraft()[0].state.sortie!.leg });
}

test("a saved world opens exactly as it was left, at every stage of a mission", () => {
  assert.ok(new Set(saves.map(s => s.leg)).size >= 3, saves.map(s => s.leg).join());
  for (const { text } of saves) {
    const next = fly(restoreWorld(text)!);
    assert.deepEqual(JSON.parse(next.save()), JSON.parse(text));
    assert.equal(next.session.clock.seconds.toFixed(3), next.session.flight.simulationTime.toFixed(3));
  }
});

test("the pair, the Bear and the ships carry on as if the flight had not ended", () => {
  const from = saves.findIndex(s => s.leg === "away"), next = fly(restoreWorld(saves[from].text)!);
  next.run(240);
  const unbroken = JSON.parse(saves[from + 1].text), restored = JSON.parse(next.save());
  assert.equal(restored.theatre.readiness, unbroken.theatre.readiness);
  assert.equal(restored.theatre.contacts[BEAR_ID].identified, unbroken.theatre.contacts[BEAR_ID].identified);
  for (const id of Object.keys(unbroken.aircraft)) {
    const a = unbroken.aircraft[id], b = restored.aircraft[id], room = id.includes("phantom") ? 1500 : 5;
    assert.ok(Math.hypot(a.north - b.north, a.east - b.east) < room, `${id} ${Math.hypot(a.north - b.north, a.east - b.east)} m apart`);
  }
  for (const id of ["alpha", "bravo", "charlie"]) assert.ok(Math.abs(unbroken.ships[id] - restored.ships[id]) < 0.1);
});

test("contacts already reported are not announced again in the next flight, even one that starts on the ground", () => {
  /** Listens for new contacts: airborne near the coast, after `ground` seconds on the runway. */
  const listen = (world: World, seconds: number, ground: number) => {
    const { theatre, ...flight } = fly(world), base = flight.session.flight, called: string[] = [];
    const aircraft = flight.aircraft(), from = world.time;
    for (let i = 1; i <= seconds * 10; i++) {
      const time = from + i / 10, up = i > ground * 10, altitudeMeters = up ? 1500 : 10;
      theatre.observe({ ...base, simulationTime: time, onGround: !up, altitudeMeters, heightAboveGroundMeters: altitudeMeters,
        positionNed: { x: up ? 12_000 : 0, y: up ? 6000 : 0, z: -altitudeMeters }, velocityNed: { x: up ? 150 : 0, y: 0, z: 0 } }, () => aircraft, () => [{ id: CRUISER_ID, state: flight.cruiser() }]);
      const call = theatre.next(time, { busy: false, routine: true });
      for (const line of call ? [transmissionCaption(call)] : []) if (/New (surface )?contact/.test(line)) called.push(line);
    }
    return { called, text: saveWorld(world, { time: from + seconds, aircraft, ships: flight.stores.ships, cruiser: flight.cruiser(), stocks: flight.service, theatre: theatre.state, soviet: theatre.soviet, measures: theatre.measures, radio: theatre.memory() }) };
  };
  const first = listen(newWorld(1, { bear: 100 }), 300, 0);
  assert.ok(first.called.length >= 1 && first.called.every(line => line.includes("surface")), first.called.join("\n"));
  for (const ground of [0, 200]) assert.deepEqual(listen(restoreWorld(first.text)!, ground + 150, ground).called, []);
  // Without the lists, as in an older save, the world still opens and everything is new again.
  const { reported: _reported, ...older } = JSON.parse(first.text);
  assert.ok(listen(restoreWorld(JSON.stringify(older))!, 150, 0).called.length > 0);
});

test("a damaged, foreign or later save gives no world instead of an error", () => quiet(() => {
  const { text } = saves.find(s => s.leg === "away")!, whole = JSON.parse(text);
  for (const bad of [undefined, "", "{", "null", "[]", "7", "{}", text.slice(0, -40), JSON.stringify({ ...whole, version: 2 }),
    JSON.stringify({ ...whole, aircraft: {} }), JSON.stringify({ ...whole, time: -1 })]) assert.equal(restoreWorld(bad), undefined);
  // Spoil every value in turn. Whatever is still accepted must run.
  const paths: string[][] = [];
  const walk = (value: unknown, path: string[]) => {
    if (path.length) paths.push(path);
    if (value && typeof value === "object") for (const key of Object.keys(value)) walk((value as Record<string, unknown>)[key], [...path, key]);
  };
  walk(whole, []);
  assert.ok(paths.length > 100);
  let refused = 0, accepted = 0;
  for (const path of paths) for (const spoiled of [null, "x", -1e9, 1e9, {}, undefined]) {
    const copy = structuredClone(whole);
    let at = copy;
    for (const key of path.slice(0, -1)) at = at[key];
    if (spoiled === undefined) delete at[path.at(-1)!]; else at[path.at(-1)!] = spoiled;
    const world = restoreWorld(JSON.stringify(copy));
    if (!world) { refused++; continue; }
    accepted++;
    const flight = fly(world);
    flight.run(1);
    for (const { id, state } of flight.aircraft()) assert.ok(Number.isFinite(state.north + state.east + state.altitude + state.speed), `${path.join(".")} = ${spoiled} broke ${id}`);
  }
  assert.ok(refused > accepted, `${refused} refused, ${accepted} accepted`);
}));

test("ship stocks are used up across flights and slowly made good, part-deliveries included", () => {
  const world = newWorld(3), first = fly(world);
  first.service.fuelStockKg -= 8000;
  first.service.storeStock -= 8;
  first.run(60);
  let next = restoreWorld(first.save())!;
  assert.ok(Math.abs(next.stocks.fuelKg - (12_000 + 10_000 / 60)) < 1 && Math.abs(next.stocks.stores - 16.2) < 0.01);
  // Ten one-minute flights bring two whole stores.
  for (let i = 0; i < 9; i++) { const flight = fly(next); flight.run(60); next = restoreWorld(flight.save())!; }
  assert.ok(Math.abs(next.stocks.stores - 18) < 0.01, `${next.stocks.stores}`);
});

test("the player starts in the saved world: on the moving ship, and never on an occupied runway", () => {
  const time = 5000;
  const deck = startMoray("deck", field, { northMetres: 0, eastMetres: 0, headingRadians: 0 }, 300, time), first = startMoray("deck", field, { northMetres: 0, eastMetres: 0, headingRadians: 0 });
  const now = localPoint(carrierPose(time), deck.positionNed), then = localPoint(carrierPose(0), first.positionNed);
  assert.ok(Math.hypot(now.x - then.x, now.z - then.z) < 0.01 && deck.simulationTime === time);

  const untouched = newWorld(5);
  clearTheStart(untouched, runway);
  assert.equal(untouched.time, 0);
  // Find the pair on the runway, taking off, and start there.
  let busy: World | undefined;
  for (let sortie = 60; sortie < 400 && !busy; sortie += 10) {
    const world = newWorld(5, { sortie }), { state } = world.aircraft[0], { plan } = state.sortie!;
    if (runwayBusy(plan.runway, plan.elevation, state)) busy = world;
  }
  assert.ok(busy);
  clearTheStart(busy, runway);
  assert.ok(busy.time > 5 && busy.time < 300, `waited ${busy.time} s`);
  for (const id of [PHANTOM_PATROL_ID]) {
    const { sortie, ...state } = busy.aircraft.find(a => a.id === id)!.state;
    assert.ok(!runwayBusy(sortie!.plan.runway, sortie!.plan.elevation, state));
  }
  assert.ok(Math.abs(busy.ships.alpha - busy.time) < 1e-6 && Math.abs(busy.cruiser!.trackTime - busy.time) < 1e-6);
});

test("the store survives a browser that refuses storage, and forgetting it starts afresh once", () => {
  assert.equal(readWorld(), undefined);
  writeWorld(saves[2].text);
  assert.equal(readWorld(), saves[2].text);
  assert.ok(Math.abs(worldSummary(readWorld())!.time - 510) < 1);
  assert.equal(worldSummary("{\"version\":9}"), undefined);
  forgetWorld();
  assert.equal(readWorld(), undefined);
  assert.deepEqual([takeForgotten(), takeForgotten()], [true, false]);
  assert.deepEqual([20, 150, 4380].map(worldAge), ["just begun", "2 min", "1 h 13 min"]);
  assert.ok(isSceneLink(new URLSearchParams("region=moray&bear=200")) && !isSceneLink(new URLSearchParams("region=moray&start=runway&objective=free")));
});

test("a world saved before Ark Royal had her own aircraft keeps everything else and gains one", () => {
  const old = JSON.parse(saves[3].text);
  delete old.aircraft["aircraft:ark-buccaneer-1"];
  const world = restoreWorld(JSON.stringify(old))!;
  assert.equal(world.time, old.time);
  assert.ok(world.aircraft.find(a => a.id === "aircraft:ark-buccaneer-1")!.state.sortie);
});
