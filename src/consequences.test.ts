import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { Airfield } from "./airfieldGeometry.ts";
import type { AutonomousAircraft } from "./autonomousAircraft.ts";
import { createDeckService } from "./deckService.ts";
import { CRUISER_TARGET, type StrikeId } from "./fleet.ts";
import { readPlan } from "./missions.ts";
import { createMorayTheatre } from "./morayTheatre.ts";
import { newWorld, placeShips, repairShips, restoreWorld, saveWorld, strikeTarget, type World } from "./morayWorld.ts";
import { createNavRadio } from "./navRadio.ts";
import { transmissionCaption } from "./radioStations.ts";
import { createFlightState, neutralControls, type FlightState } from "./simulation.ts";
import { createSimulationSession } from "./simulationSession.ts";
import { CRUISER_ID, type SurfaceShip } from "./sovietCruiser.ts";
import { attitude, stepDamage, strikeHit, undamaged } from "./shipDamage.ts";
import { createStores, selectedShip, strikeGuide, strikeShips } from "./stores.ts";
import { createTheatreState, stepTheatre, type Attacks } from "./theatre.ts";
import { REPAIR_SECONDS, worldSummary } from "./worldStore.ts";

const field: Airfield = JSON.parse(readFileSync(new URL("./airfields/lossiemouth.json", import.meta.url), "utf8"));

/** A flight circling nowhere in particular at 600 m off the coast, joined up as main.ts does it. */
function fly(world: World, target: StrikeId = CRUISER_TARGET) {
  const stores = createStores("target", target), service = createDeckService(world.stocks.fuelKg, Math.floor(world.stocks.stores));
  placeShips(world, stores);
  const start = createFlightState("airborne", 0, { simulationTime: world.time, northMetres: 4500, eastMetres: 6000, altitudeMetres: 600 });
  const session = createSimulationSession(start, stores, true, service);
  for (const a of world.aircraft) session.addAircraft(a.id, a.state);
  session.addShip(CRUISER_ID, world.cruiser!);
  const theatre = createMorayTheatre(field, () => 0, world.seed, world.saved), lines: string[] = [];
  const aircraft = () => world.aircraft.map(({ id }) => ({ id, state: session.registry.get(id)!.state as AutonomousAircraft }));
  const cruiser = session.registry.get(CRUISER_ID)!.state as SurfaceShip;
  const run = (seconds: number) => {
    for (let i = 0; i < seconds * 10; i++) {
      session.flight = { ...start, simulationTime: session.flight.simulationTime };
      session.advance(neutralControls, 0.1, { groundHeightMetres: () => 0 }, () => 0, state => theatre.observe(state, aircraft, () => [{ id: CRUISER_ID, state: cruiser }]));
      const call = theatre.next(session.flight.simulationTime, { busy: false, routine: true });
      if (call) lines.push(transmissionCaption(call));
    }
  };
  /** Drops the next bomb so that it lands this far ahead of the ship's middle and to her right. */
  const bomb = (id: StrikeId, ahead: number, right: number) => {
    const { motion: m } = strikeShips(stores).find(s => s.id === id)!, s = Math.sin(m.heading), c = Math.cos(m.heading);
    stores.rounds[stores.rounds.length - stores.remaining--] = { phase: "falling", impactNed: null, missDistanceMetres: null,
      bomb: { positionNed: { x: m.north + ahead * c - right * s, y: m.east + ahead * s + right * c, z: -0.5 }, velocityNed: { x: 0, y: 0, z: 100 } } };
    run(0.1);
  };
  return { stores, session, theatre, cruiser, lines, run, bomb,
    save: () => saveWorld(world, { time: session.flight.simulationTime, aircraft: aircraft(), ships: stores.ships, cruiser, stocks: service, theatre: theatre.state, radio: theatre.memory() }) };
}

test("bombs hit the cruiser anywhere along her hull, slow her, and four stop her", () => {
  const { stores, cruiser, bomb, run } = fly(newWorld(1));
  bomb(CRUISER_TARGET, 0, 700);
  assert.deepEqual([cruiser.hits, cruiser.nearMisses], [0, 0]);
  bomb(CRUISER_TARGET, 0, 120);
  assert.deepEqual([cruiser.hits, cruiser.nearMisses], [0, 1]);
  bomb(CRUISER_TARGET, 95, 0);
  assert.equal(cruiser.hits, 1);
  run(30);
  const before = cruiser.trackTime;
  run(10);
  assert.ok(Math.abs(cruiser.trackTime - before - 3.5) < 0.1);
  for (const ahead of [-95, 40]) bomb(CRUISER_TARGET, ahead, 0);
  assert.ok(!isFinite(cruiser.disabledAt));
  bomb(CRUISER_TARGET, 0, 0);
  assert.ok(isFinite(cruiser.disabledAt));
  run(15);
  const { north, east } = cruiser.motion;
  run(5);
  assert.deepEqual([cruiser.motion.north, cruiser.motion.east], [north, east]);
  assert.ok(stores.ships.every(s => !s.hits));
});

test("the cruiser can be aimed at and asked about like a practice ship", () => {
  assert.equal(readPlan(new URLSearchParams("target=cruiser")).target, CRUISER_TARGET);
  const { stores, session, cruiser, bomb } = fly(newWorld(1, { closeCruiser: true })), radio = createNavRadio([]);
  assert.equal(selectedShip(stores), cruiser);
  const { motion: m } = cruiser;
  // Level at 200 m/s and 300 m, a bomb takes 7.8 s and 1,560 m.
  const flight: FlightState = { ...session.flight, positionNed: { x: m.north - 1560, y: m.east, z: -300 }, velocityNed: { x: 200, y: 0, z: 0 }, altitudeMeters: 300, heightAboveGroundMeters: 300, headingRadians: 0 };
  assert.ok(strikeGuide(stores, flight, () => 0).onTarget);
  assert.ok(!strikeGuide(stores, { ...flight, positionNed: { ...flight.positionNed, x: m.north - 2500 } }, () => 0).onTarget);
  assert.match(radio.ask("target", flight, stores).caption, /^Cruiser · 0\d\d° · 0\.8 NM/);
  assert.match(radio.ask("damage", flight, stores).caption, /^Cruiser · Still moving/);
  bomb(CRUISER_TARGET, 0, 0);
  assert.match(radio.ask("damage", flight, stores).caption, /^Cruiser · She's on fire/);
  radio.ask("nextShip", flight, stores);
  assert.equal(stores.selected, CRUISER_TARGET, "practice ships are never suggested outside training");
});

test("hits and tension last between flights, and older saves open undamaged and calm", () => {
  const first = fly(newWorld(1));
  first.bomb(CRUISER_TARGET, 0, 0);
  first.bomb("alpha", 0, 0);
  first.bomb("alpha", 0, 0);
  first.run(5);
  const text = first.save(), world = restoreWorld(text)!, next = fly(world);
  assert.deepEqual(JSON.parse(next.save()), JSON.parse(text));
  assert.ok(next.cruiser.hits === 1 && isFinite(next.cruiser.hitAt) && isFinite(next.stores.ships[0].disabledAt));
  assert.deepEqual([next.theatre.state.alert, worldSummary(text)!.stopped], ["high", ["alpha"]]);
  assert.equal(strikeTarget(world), "bravo", "a stopped ship is not offered as the first target");
  next.run(30);
  assert.ok(!next.lines.some(l => /Cease|Alert/.test(l)), "old attacks are not answered again");

  const { damage: _damage, ...old } = JSON.parse(text);
  for (const key of ["tension", "alert", "answered"]) delete old.theatre[key];
  const calm = fly(restoreWorld(JSON.stringify(old))!);
  assert.ok(!calm.cruiser.hits && calm.theatre.state.alert === "normal");
  const { warn } = console;
  console.warn = () => {};
  for (const alpha of [{ hits: 1, nearMisses: 0 }, { hits: 0, nearMisses: 0, disabledAt: 1 }, { hits: 1, nearMisses: 0, hitAt: 1e7 }])
    assert.equal(restoreWorld(JSON.stringify({ ...JSON.parse(text), damage: { alpha } })), undefined);
  console.warn = warn;
});

test("practice ships are repaired between flights after half an hour; another cruiser takes two hours", () => {
  const { bomb, save } = fly(newWorld(1));
  bomb(CRUISER_TARGET, 0, 0);
  bomb("alpha", 0, 0);
  const world = restoreWorld(save())!;
  repairShips(world);
  assert.equal(world.damage.alpha.hits, 1);
  world.time += REPAIR_SECONDS;
  repairShips(world);
  assert.equal(world.damage.alpha.hits, 0);
  assert.equal(world.cruiser!.hits, 1);
  world.time += 6000;
  repairShips(world);
  assert.equal(world.cruiser!.hits, 0);
  // The controller does not take a new ship for another attack.
  const next = fly(world);
  next.run(5);
  assert.ok(!next.lines.some(l => l.includes("Cease")));
  next.bomb(CRUISER_TARGET, 0, 0);
  next.run(15);
  assert.ok(next.lines.some(l => l.includes("Cease")), next.lines.join("\n"));
});

/** The controller on its own, with nothing on radar. */
function tension(attacks: (time: number) => Attacks, seconds: number) {
  const state = createTheatreState(0), story: string[] = [];
  for (let time = 0; time <= seconds; time++)
    for (const e of stepTheatre(state, { base: { north: 0, east: 0 }, leader: "a", wingman: "b", intruder: "x", friendly: () => true }, { time, tracks: [], aircraft: () => undefined, identified: () => true, attacks: attacks(time) }))
      story.push(e.type === "alert" ? `${Math.round(time / 60)} ${e.alert}` : e.type);
  return { state, story };
}

test("shadowing changes nothing, a near miss unsettles everyone, a hit does so sharply, and it all eases", () => {
  assert.deepEqual(tension(() => ({ hits: 0, nearMisses: 0 }), 3600).story, []);
  assert.deepEqual(tension(t => ({ hits: 0, nearMisses: Number(t >= 60) }), 3600).story, ["attack", "1 raised", "14 normal"]);
  const { story, state } = tension(t => ({ hits: t >= 60 ? 1 : 0, nearMisses: 0 }), 7200);
  assert.deepEqual(story, ["attack", "1 high", "11 raised", "33 normal"]);
  assert.ok(state.tension < 1);
  assert.equal(tension(t => ({ hits: t >= 1 ? 8 : 0, nearMisses: 0 }), 1).state.tension, 100);
});

test("an attack is answered on the radio and sends the Phantoms up early", () => {
  const airborneAt = (attack: boolean) => {
    const flight = fly(newWorld(1, { bear: -3000 }));
    flight.run(20);
    if (attack) flight.bomb(CRUISER_TARGET, 0, 0);
    let at = 20;
    while (flight.theatre.state.readiness !== "out" && at < 440) { flight.run(5); at += 5; }
    return { at, ...flight };
  };
  const calm = airborneAt(false), tense = airborneAt(true);
  assert.ok(!calm.lines.some(l => /Cease|Alert/.test(l)));
  assert.match(calm.theatre.picture(), /^Alert state: normal\./);
  assert.ok(tense.at <= 70 && calm.at >= 415, `${tense.at} s, ${calm.at} s`);
  const cease = tense.lines.findIndex(l => l.endsWith("Cease attack, cease attack. You are not cleared to engage."));
  assert.ok(cease >= 0 && tense.lines.indexOf("Moray Radar: All stations, Moray Radar. Alert state high.") > cease, tense.lines.join("\n"));
  assert.match(tense.theatre.picture(), /^Alert state: high\./);
});

/** Lets a damaged ship lie for some minutes. */
function lie(id: StrikeId, hits: [ahead: number, right: number][], minutes: number) {
  const ship = { id, ...undamaged() };
  for (const [ahead, right] of hits) strikeHit(ship, 0, ahead, right);
  for (let t = 1; t <= minutes * 60; t++) stepDamage(ship, 1, t);
  return ship;
}

test("damage decides how a ship lies: she lists towards the hits, floats if the pumps cope and sinks if they do not", () => {
  const once = lie("alpha", [[0, 1]], 60), twice = lie("alpha", [[0.5, -1], [0.5, -1]], 60);
  assert.ok(once.way === 0.35 && once.fire === 0 && once.flood < twice.flood && !isFinite(twice.sunkAt) && twice.way === 0);
  assert.ok(attitude(once, 3600).list > 0.05 && attitude(twice, 3600).list < -0.1 && attitude(twice, 3600).bowDown > 0);
  const lost = lie("alpha", [[0, 1], [0, 1], [-1, 1]], 10);
  assert.ok(lost.sunkAt > 300 && lost.sunkAt < 480, `${lost.sunkAt} s`);
  assert.ok(attitude(lost, lost.sunkAt).visible && !attitude(lost, lost.sunkAt + 61).visible);
  const cruiser = (hits: number) => lie(CRUISER_TARGET, Array.from({ length: hits }, () => [0, 1]), 20).sunkAt;
  assert.ok(!isFinite(cruiser(4)) && cruiser(5) > 600 && cruiser(8) < 300);
});

test("a sunk cruiser is reported, leaves the picture, cannot be hit again and is still gone in the next flight", () => {
  const { cruiser, bomb, run, stores, lines, theatre, save } = fly(newWorld(1));
  run(60);
  assert.match(theatre.picture(), /on the surface/);
  for (let i = 0; i < 8; i++) bomb(CRUISER_TARGET, 20 * i - 70, 5);
  run(240);
  assert.ok(isFinite(cruiser.sunkAt));
  assert.ok(lines.includes("Mariner One: Moray Radar, Mariner One. Surface contact has gone down."), lines.join("\n"));
  // The last plot fades, as any lost contact does.
  run(120);
  assert.doesNotMatch(theatre.picture(), /on the surface/);
  assert.equal(theatre.state.alert, "high");
  assert.match(createNavRadio([]).ask("damage", createFlightState("airborne", 0), stores).caption, /Cruiser · Sunk/);
  const text = save(), next = fly(restoreWorld(text)!);
  assert.deepEqual(JSON.parse(next.save()), JSON.parse(text));
  next.bomb(CRUISER_TARGET, 0, 0);
  assert.equal(next.cruiser.hits, 8);
  next.run(30);
  assert.ok(!next.lines.some(l => /gone down|Cease/.test(l)));
});
