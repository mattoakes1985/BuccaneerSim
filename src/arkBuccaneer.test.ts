import assert from "node:assert/strict";
import test from "node:test";
import { stepSortie, type OtherTraffic } from "./aiSortie.ts";
import { ARK_BUCCANEER_ID, ARK_STAND, createArkBuccaneer, hookDown, wingFold } from "./arkBuccaneer.ts";
import type { AutonomousAircraft } from "./autonomousAircraft.ts";
import { CAT_START, CAT_X, DECK, SERVICE_BAY, carrierAction, carrierPose, deckPoint, deckVelocity, landingPoint, localPoint, overDeck } from "./carrier.ts";
import { DECK_ROOM, catapultFree, deckAdvice, deckBlocksStart, deckUse, foulDeck, inCatapultZone } from "./deckTraffic.ts";
import { carts, parking, stations, tractors } from "./deckLayout.ts";
import { clearTheStart, newWorld } from "./morayWorld.ts";
import { createCarrierFlight, flatFlightEnvironment, neutralControls, type FlightState } from "./simulation.ts";
import { createSimulationSession } from "./simulationSession.ts";
import { createStores } from "./stores.ts";

const STEP = 1 / 30;
const place = (s: AutonomousAircraft, t: number) => localPoint(carrierPose(t), { x: s.north, y: s.east });
const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));
type Where = (time: number, ark: AutonomousAircraft) => OtherTraffic | undefined;
function run(from: number, seconds: number, player: Where, each: (s: AutonomousAircraft, t: number) => boolean | void, state = createArkBuccaneer()) {
  for (let i = 0; i < seconds / STEP; i++) {
    const t = from + i * STEP;
    stepSortie(state, STEP, player(t, state), undefined, t);
    if (each(state, t)) break;
  }
  return state;
}
const nobody: Where = () => undefined;
/** Standing on the deck, carried along with it, at the given speed over it towards the bow. */
const standing = (x: number, z: number, speed = 0): Where => t => {
  const ship = carrierPose(t), p = deckPoint(ship, x, z), v = deckVelocity(ship, p);
  return { north: p.x, east: p.y, altitude: DECK + 2.5, speed: 12, northMps: v.x + speed * Math.cos(ship.heading), eastMps: v.y + speed * Math.sin(ship.heading) };
};
/** Flying the approach, always this far out. */
const onFinal = (range: number): Where => t => {
  const ship = carrierPose(t), at = landingPoint(0, -range), p = deckPoint(ship, at.x, at.z), h = ship.heading - 8.5 * Math.PI / 180;
  return { north: p.x, east: p.y, altitude: DECK + range * 0.06, speed: 67, northMps: ship.northMps + 55 * Math.cos(h), eastMps: ship.eastMps + 55 * Math.sin(h) };
};

test("one whole cycle on the moving ship: land, park, turn round, launch, fly and land again", () => {
  const legs: string[] = [];
  let last: { north: number; east: number; heading: number; altitude: number } | undefined, far = 0, folded = 0;
  const end = run(4000, 1500, nobody, (s, t) => {
    const { sortie } = s, { x, z } = place(s, t), ship = carrierPose(t);
    if (legs.at(-1) !== sortie!.leg) legs.push(sortie!.leg);
    if (last) {
      assert.ok(Math.hypot(s.north - last.north, s.east - last.east) < 205 * STEP, "no jump at " + t);
      assert.ok(Math.abs(s.altitude - last.altitude) < 14 * STEP, "no lurch at " + t);
      assert.ok(Math.abs(wrap(s.heading - last.heading)) < 0.8 * STEP, "no snap turn at " + t);
    }
    last = { north: s.north, east: s.east, heading: s.heading, altitude: s.altitude };
    far = Math.max(far, Math.hypot(x, z));
    const { along, plan: { air } } = sortie!;
    if (sortie!.leg !== "air" || along <= air.liftoff || along >= air.touchdown) {
      assert.ok(Math.abs(s.altitude - DECK) < 0.01);
      assert.ok(overDeck(ship, s.north, s.east), `on deck at ${x}, ${z}`);
      assert.equal(s.gear, 1);
      if (sortie!.wait === 0 && s.speed > 0.1 && sortie!.leg !== "air") { folded++; assert.equal(wingFold(sortie!), 1, "wings folded while taxiing"); }
    }
    if (sortie!.wait === 0 && s.speed > 0.1 && sortie!.leg === "air") assert.equal(wingFold(sortie!), 0);
    if (sortie!.leg === "air" && along > air.touchdown - 1000) assert.ok(s.gear === 1 && hookDown(sortie!));
    return sortie!.sorties === 2;
  });
  assert.deepEqual(legs, ["air", "taxiIn", "parked", "taxiOut", "air", "taxiIn", "parked"]);
  assert.ok(far > 12_000 && folded > 100);
  assert.equal(end.sortie!.goArounds, 0);
});

test("a parked aircraft stays on its stand while the ship steams and turns", () => {
  const parked = createArkBuccaneer(200);
  assert.equal(parked.sortie!.leg, "parked");
  parked.sortie!.hold = true;
  const start = carrierPose(1000);
  run(1000, 1200, nobody, (s, t) => {
    const { x, z } = place(s, t);
    assert.ok(Math.hypot(x - ARK_STAND.x, z - ARK_STAND.z) < 0.01);
    assert.ok(Math.abs(wrap(s.heading - carrierPose(t).heading - ARK_STAND.yaw)) < 0.01);
  }, parked);
  assert.ok(Math.hypot(parked.north - start.north, parked.east - start.east) > 10_000, "she has gone a long way");
});

test("its routes keep clear of parked aircraft, vehicles, crew and the player on the shuttle", () => {
  const state = createArkBuccaneer(), { taxiIn, taxiOut } = state.sortie!.plan;
  for (const track of [taxiOut.track, taxiIn.track]) for (let i = 0; i < track.east.length; i++) {
    const h = track.heading[i];
    // Fuselage, folded wings and tailplane, as measured on the deck model.
    const gap = (x: number, z: number) => {
      const dx = x - track.east[i], dz = z - track.north[i], a = dx * Math.cos(h) - dz * Math.sin(h), b = dx * Math.sin(h) + dz * Math.cos(h);
      return Math.min(...[[0, 1.6, 9.6], [-1, 3.1, 3], [-7.6, 2.2, 1.8]].map(([at, w, l]) => Math.hypot(Math.max(0, Math.abs(a) - w), Math.max(0, Math.abs(b - at) - l))));
    };
    for (const [x, z, , , , travel = 0] of stations) for (let d = -travel; d <= travel; d++) assert.ok(gap(x, z + d) > 0.8, `crew at ${x}, ${z + d}`);
    for (const [x, z] of carts) assert.ok(gap(x, z) > 1.2);
    for (const [x, z] of tractors) assert.ok(gap(x, z) > 2);
    for (const p of parking) for (let d = -9; d <= 9; d++) assert.ok(gap(p.x + d * Math.sin(p.yaw), p.z + d * Math.cos(p.yaw)) > 1.5, `parked at ${p.z}`);
    if (track === taxiIn.track) assert.ok(gap(CAT_X - 6.7, CAT_START) > 3, "passes the player's wing");
  }
});

test("it stays parked while the player needs the deck and goes once they have finished", () => {
  const ready = () => { const s = createArkBuccaneer(200); s.sortie!.wait = 0; return s; };
  const cases: [string, Where, boolean][] = [
    ["on the shuttle", standing(CAT_X, CAT_START), false],
    ["in the service bay", standing(SERVICE_BAY.x, SERVICE_BAY.z), false],
    ["stopped in the wires", standing(-11, 12), false],
    ["on final", onFinal(3000), false],
    ["taxiing", standing(12, -100, 3), false],
    ["parked aft, off the routes", standing(25, -85), true],
    ["on a long final", onFinal(9000), true],
    ["elsewhere", () => ({ north: -30_000, east: 0, altitude: 500, speed: 200, northMps: 200, eastMps: 0, climbMps: 0 }), true],
  ];
  for (const [name, where, goes] of cases) assert.equal(run(0, 20, where, () => {}, ready()).sortie!.leg, goes ? "taxiOut" : "parked", name);
  let released = 0;
  const s = run(0, 90, t => t < 60 ? standing(CAT_X, CAT_START)(t, s0) : undefined, (a, t) => { if (!released && a.sortie!.leg === "taxiOut") released = t; }, ready());
  assert.ok(Math.abs(released - 60) < 0.1 && s.sortie!.leg === "taxiOut");
});
const s0 = createArkBuccaneer();

test("a player who reaches the catapult first is left alone, and followed on afterwards", () => {
  const state = createArkBuccaneer(200);
  state.sortie!.wait = 0;
  // The player turns up on the shuttle just after it has left its stand, and stays two minutes.
  const there = standing(CAT_X, CAT_START);
  let on = false;
  run(0, 300, (t, ark) => t > 25 && t < 145 ? there(t, ark) : undefined, (s, t) => {
    const { x, z } = place(s, t);
    if (t > 25 && t < 145) assert.ok(Math.hypot(x - CAT_X, z - CAT_START) > DECK_ROOM && (z > 45 || !inCatapultZone(x, z)));
    if (s.sortie!.leg === "air") { on = true; return true; }
  }, state);
  assert.ok(on, "launches once the player has gone");
});

test("it goes round again rather than land on the player, and lands when the deck is clear", () => {
  for (const [name, where] of [["in the wires", standing(-11, 12)], ["on its stand", standing(ARK_STAND.x, ARK_STAND.z)], ["just ahead on final", onFinal(500)]] as const) {
    const s = run(0, 120, where, a => { const { sortie } = a; assert.ok(sortie!.leg === "air" && (sortie!.along < sortie!.plan.air.touchdown)); });
    assert.equal(s.sortie!.goArounds, 1, name);
    const down = run(120, 500, nobody, a => a.sortie!.leg === "taxiIn", s);
    assert.equal(down.sortie!.leg, "taxiIn", name);
  }
  // Waiting on the shuttle is no obstacle: it lands alongside and taxies past.
  const past = run(0, 200, standing(CAT_X, CAT_START), s => s.sortie!.leg === "parked");
  assert.ok(past.sortie!.leg === "parked" && past.sortie!.goArounds === 0);
});

test("it breaks off early when the player closes from behind on final", () => {
  let least = Infinity;
  // The player closes at 75 m/s over the deck, from 800 m further out.
  const where: Where = t => { const range = 6300 - 75 * t; return range > 0 ? onFinal(range)(t, s0) : undefined; };
  const s = run(0, 84, where, (a, t) => {
    const p = where(t, a);
    if (p) least = Math.min(least, Math.hypot(p.north - a.north, p.east - a.east, p.altitude - a.altitude));
  });
  assert.equal(s.sortie!.goArounds, 1);
  assert.ok(least > 500, `${least} m apart`);
});

/** The player's aircraft and the ship's, in the real session. */
function together(flight: FlightState, ark: AutonomousAircraft) {
  const session = createSimulationSession(flight, createStores("ark"), true);
  session.addAircraft(ARK_BUCCANEER_ID, ark);
  const state = session.registry.get(ARK_BUCCANEER_ID)!.state as AutonomousAircraft;
  return { session, state, use: () => deckUse(state, session.flight.simulationTime), run(seconds: number, each: () => void = () => {}) {
    for (let i = 0; i < seconds * 20; i++) { session.advance(neutralControls, 0.05, flatFlightEnvironment, () => 0); each(); }
  } };
}

test("the player never shares the catapult, the landing area or its stand with it over whole flights", () => {
  // Launch as soon as allowed at different points of its cycle, then keep flying ahead.
  for (const elapsed of [0, 80, 100, 360, 375, 400, 420, 430]) {
    const { session, state, use, run } = together(createCarrierFlight("deck"), createArkBuccaneer(elapsed));
    if (deckBlocksStart(session.flight, state)) continue;
    let launched = 0;
    run(150, () => {
      const { flight } = session, u = use()!, me = localPoint(carrierPose(flight.simulationTime), flight.positionNed);
      if (flight.carrier!.phase === "ready" && flight.simulationTime > 20 && catapultFree(flight, u)) { session.flight = carrierAction(flight); launched = flight.simulationTime; }
      if (flight.altitudeMeters < DECK + 8) assert.ok(state.altitude > DECK + 8 || Math.hypot(u.x - me.x, u.z - me.z) > DECK_ROOM, `${elapsed}: ${u.x},${u.z} and ${me.x},${me.z}`);
    });
    assert.ok(launched > 0 && launched < 120, String(launched));
  }
  // The scripted hands-off approach, landing and stopping in the wires.
  const { session, state, use, run } = together(createCarrierFlight("approach"), createArkBuccaneer(350));
  assert.equal(state.sortie!.leg, "parked");
  run(120, () => assert.ok(!use()!.moving, "it waits for the whole recovery"));
  assert.equal(session.flight.carrier!.phase, "stopped");
});

test("the player is told when the deck is in use, and waved off only when it matters", () => {
  const landing = createArkBuccaneer(100), away = createArkBuccaneer(500), final = createCarrierFlight("approach");
  for (const s of [landing, away]) stepSortie(s, STEP, undefined, undefined, final.simulationTime);
  assert.equal(landing.sortie!.leg, "taxiIn");
  assert.ok(foulDeck(final, deckUse(landing, final.simulationTime)));
  assert.match(deckAdvice(final, deckUse(landing, final.simulationTime)), /GO AROUND/);
  assert.equal(foulDeck(final, deckUse(away, final.simulationTime)), false);
  assert.equal(deckAdvice(final, deckUse(away, final.simulationTime)), "");
  const deck = createCarrierFlight("deck"), out = createArkBuccaneer(200);
  Object.assign(out.sortie!, { leg: "taxiOut", along: 22 });
  stepSortie(out, STEP, undefined, undefined, deck.simulationTime);
  assert.equal(catapultFree(deck, deckUse(out, deck.simulationTime)), false);
  assert.match(deckAdvice(deck, deckUse(out, deck.simulationTime)), /HOLD/);
});

test("carrier starts wait for the deck, and a parked aircraft does not hold them up", () => {
  for (const [make, ark, waits] of [[createCarrierFlight, 200, false], [createCarrierFlight, 380, true], [createCarrierFlight, 0, false]] as const) {
    const world = newWorld(1, { ark });
    clearTheStart(world, t => make("deck", t));
    assert.equal(world.time > 0, waits, String(ark));
    assert.equal(deckBlocksStart(make("deck", world.time), world.aircraft.find(a => a.id === ARK_BUCCANEER_ID)!.state), false);
  }
  const world = newWorld(1, {});
  clearTheStart(world, t => createCarrierFlight("approach", t));
  assert.ok(world.time > 60 && world.time < 300, String(world.time));
});
