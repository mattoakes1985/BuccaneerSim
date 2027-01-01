import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { Airfield } from "./airfieldGeometry.ts";
import { stepSortie } from "./aiSortie.ts";
import { type AutonomousAircraft, stepAutonomousAircraft } from "./autonomousAircraft.ts";
import { BADGER_ID } from "./badgerPatrol.ts";
import { isLightning, LIGHTNING_LEADER, LIGHTNING_WINGMAN } from "./lightningPatrol.ts";
import { BEAR_ID, bearVisit } from "./bearPatrol.ts";
import { createMorayAirTraffic } from "./morayAirTraffic.ts";
import { createMorayTheatre, type MorayTheatre } from "./morayTheatre.ts";
import { transmissionCaption } from "./radioStations.ts";
import { createFlightState, type FlightState } from "./simulation.ts";
import { createTheatreState, stepTheatre } from "./theatre.ts";

const field: Airfield = JSON.parse(readFileSync(new URL("./airfields/lossiemouth.json", import.meta.url), "utf8"));
const STEP = 1 / 30, NM = 1852;
const base = createFlightState("runway", 0);
interface Tick { t: number; leader: AutonomousAircraft; wingman: AutonomousAircraft; bear: AutonomousAircraft; theatre: MorayTheatre; flight?: FlightState }
const apart = (a: AutonomousAircraft, b: AutonomousAircraft) => Math.hypot(a.north - b.north, a.east - b.east, a.altitude - b.altitude);

/** Runs the whole Moray area. The player stays parked unless `player` says otherwise. */
function run(seconds: number, seed: number, observe: (tick: Tick) => void = () => {}, start: { sortie?: number; bear?: number; badger?: number; reserve?: boolean; trace?: (find: (id: string) => AutonomousAircraft | undefined) => void; player?: (t: number, bear: AutonomousAircraft) => Partial<FlightState> } = {}) {
  const aircraft = createMorayAirTraffic(start.sortie, start.bear, seed, 0, start.badger).filter(a => start.reserve || !isLightning(a.id)), theatre = createMorayTheatre(field, () => 0, seed);
  const find = (id: string) => aircraft.find(a => a.id === id)?.state;
  const leader = aircraft[0].state, wingman = aircraft[1].state, bear = find(BEAR_ID)!, lines: string[] = [];
  for (let i = 1; i <= seconds / STEP; i++) {
    const t = i * STEP, flight = { ...base, ...start.player?.(t, bear), simulationTime: t };
    const other = { north: flight.positionNed.x, east: flight.positionNed.y, altitude: flight.altitudeMeters, speed: Math.hypot(flight.velocityNed.x, flight.velocityNed.y),
      northMps: flight.velocityNed.x, eastMps: flight.velocityNed.y, climbMps: -flight.velocityNed.z };
    for (const { state } of aircraft) state.sortie ? stepSortie(state, STEP, start.player && other, find) : stepAutonomousAircraft(state, STEP);
    theatre.observe(flight, () => aircraft);
    const call = theatre.next(t, { busy: false, routine: true });
    if (call) lines.push(transmissionCaption(call));
    start.trace?.(find);
    observe({ t, leader, wingman, bear, theatre, flight: start.player && flight });
  }
  return { theatre, lines, leader, wingman, bear, find };
}

test("a radar contact scrambles the pair, which identifies it, sees it off, lands and is turned round, without the player", () => {
  const story: string[] = [];
  let nearest = Infinity, jump = 0, turn = 0, alongside = 0, pair = Infinity, last: AutonomousAircraft[] | undefined;
  const { theatre, lines } = run(3700, 1, ({ leader, wingman, bear, theatre: { state } }) => {
    if (story.at(-1) !== state.readiness) story.push(state.readiness);
    pair = Math.min(pair, apart(leader, wingman));
    if (leader.sortie!.leg === "away") {
      nearest = Math.min(nearest, apart(leader, bear), apart(wingman, bear));
      if (apart(leader, bear) < 500) alongside += STEP;
    }
    if (last) [leader, wingman].forEach((x, i) => {
      jump = Math.max(jump, apart(x, last![i]) / STEP);
      turn = Math.max(turn, Math.abs(Math.sin(x.heading - last![i].heading)) / STEP);
    });
    last = [leader, wingman].map(x => ({ ...x }));
  });
  assert.deepEqual(story.slice(0, 4), ["ready", "scrambling", "out", "turnround"]);
  assert.ok(theatre.state.scrambles >= 1);
  assert.ok(alongside > 300, `${alongside} s alongside`);
  assert.ok(nearest > 150 && pair > 18, `Bear ${nearest} m, pair ${pair} m`);
  assert.ok(jump < 300 && turn < 1.5, `${jump} m/s, ${turn} rad/s`);
  let at = -1;
  for (const text of ["Scramble, scramble", "Sabre, two Phantoms, taxi", "clear take-off", "Unidentified contact, bearing", "One Soviet Bear", "returning to base", "inbound to land", "Sabre One, clear to land", "runway vacated"]) {
    const next = lines.findIndex((l, i) => i > at && l.includes(text));
    assert.ok(next > at, `"${text}" missing or out of order in:\n${lines.join("\n")}`);
    at = next;
  }
  assert.ok(!lines.some(l => l.includes("on patrol")), "a scramble is not a patrol");
});

test("Kinloss reserve shares the radar picture and shadows the second inbound contact before both aircraft recover", () => {
  const assigned = new Map<string, string>();
  let shadowSeconds = 0, gearUp = false, landed = false;
  const traffic = createMorayAirTraffic(0, 250, 1, 0, 200);
  const lightnings = traffic.filter(a => [LIGHTNING_LEADER, LIGHTNING_WINGMAN].includes(a.id));
  assert.ok(lightnings.every(a => a.state.phase === "parked"));
  const { theatre, lines, find } = run(2200, 1, ({ theatre: { state } }) => {
    if (state.reserve?.target && state.target) assigned.set(state.target, state.reserve.target);
    landed ||= state.reserve?.readiness === "turnround";
  }, { bear: 250, badger: 200, reserve: true, trace: aircraft => {
    const lead = aircraft(LIGHTNING_LEADER)!, wing = aircraft(LIGHTNING_WINGMAN)!;
    const badger = aircraft(BADGER_ID)!;
    if (lead.sortie!.leg === "away" && !lead.sortie!.mission?.recall && apart(lead, badger) < 500) shadowSeconds += STEP;
    gearUp ||= lead.gear === 0 && wing.gear === 0;
  } });
  assert.equal(assigned.get(BEAR_ID), BADGER_ID);
  assert.ok(shadowSeconds > 60 && gearUp && landed);
  for (const id of [LIGHTNING_LEADER, LIGHTNING_WINGMAN]) {
    const aircraft = find(id)!;
    assert.equal(aircraft.sortie!.leg, "parked");
    assert.equal(aircraft.gear, 1);
    assert.equal(aircraft.sortie!.plan.elevation, aircraft.altitude);
  }
  assert.equal(theatre.state.reserve?.scrambles, 1);
  assert.deepEqual(lines.filter(line => line.includes("Lancer flight")).map(line => line.replace(/^.*Lancer flight/, "Lancer flight")), [
    "Lancer flight, scramble from Kinloss. Unidentified aircraft.",
    "Lancer flight, continue to the contact.",
    "Lancer flight reports visual on Soviet Badger. Shadowing.",
    "Lancer flight, break off and return to Kinloss.",
    "Lancer flight is back at Kinloss.",
  ]);
});

test("the pair is sent out only from readiness, one mission at a time, over many visits", () => {
  for (const seed of [3, 4]) {
    let was = "ready", landed = -Infinity, visits = 0, after: string | undefined, missions = 0;
    const { theatre } = run(6500, seed, ({ t, leader, wingman, theatre: { state, soviet } }) => {
      if (state.readiness === "turnround" && was === "out") landed = t;
      if (state.readiness === "scrambling" && was !== "scrambling") {
        assert.notEqual(was, "out");
        assert.ok(t - landed >= 480 && leader.sortie!.leg === "parked" && wingman.sortie!.leg === "parked");
      }
      was = state.readiness;
      if (state.target && state.target !== after) missions++;
      after = state.target;
      visits = soviet!.age;
    });
    assert.ok(visits > 6000 && theatre.state.scrambles >= 1 && missions >= 2, `${visits} s, ${theatre.state.scrambles} scrambles, ${missions} missions`);
  }
});

test("the same seed repeats exactly, other seeds differ, and the controller's state survives being saved", () => {
  const events = (seed: number) => {
    const times: number[] = [];
    run(700, seed, ({ t, leader }) => { if (times.length < 1 && leader.sortie!.leg === "away") times.push(t, leader.north); });
    return times;
  };
  assert.deepEqual(events(2), events(2));
  assert.notDeepEqual(events(2), events(3));
  assert.deepEqual(bearVisit(7, 3), bearVisit(7, 3));
  assert.notDeepEqual(bearVisit(7, 3), bearVisit(7, 4));
  const { state } = run(700, 2).theatre;
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
});

test("nothing happens until radar has a lasting track, and a contact on its way out is left alone", () => {
  const options = { base: { north: 0, east: 0 }, leader: "a", wingman: "b", intruder: "x", friendly: () => false };
  const scrambled = (north: number, northMps: number, seen: (t: number) => boolean) => {
    const [leader, wingman] = createMorayAirTraffic().map(a => a.state), state = createTheatreState(0);
    for (let time = 1; time <= 60; time++) {
      const tracks = seen(time) ? [{ id: "x", north: north + northMps * time, east: 0, altitude: 3000, northMps, eastMps: 0, seenAt: time, live: true }] : [];
      if (stepTheatre(state, options, { time, tracks, aircraft: id => id === "a" ? leader : id === "b" ? wingman : undefined, identified: () => false }).some(e => e.type === "scramble")) return time;
    }
    return undefined;
  };
  assert.equal(scrambled(50 * NM, -150, () => false), undefined);
  assert.equal(scrambled(50 * NM, -150, t => t < 8), undefined);
  assert.equal(scrambled(50 * NM, -150, () => true), 13);
  assert.equal(scrambled(50 * NM, 150, () => true), undefined);
});

test("a pair already on patrol is turned towards the contact", () => {
  const { lines, leader } = run(150, 0, undefined, { sortie: 180, bear: 200 });
  assert.equal(leader.sortie!.leg, "away");
  assert.ok(!lines.some(l => l.includes("Scramble")) && lines.some(l => l.includes("Sabre, Watchman One. Unidentified contact, bearing")), lines.join("\n"));
});

test("the player can identify it first; the pair still comes, does not repeat the report and takes the other side", () => {
  // On the Bear's left from soon after radar first saw it, which hides it behind the player's own track.
  const player = (t: number, bear: AutonomousAircraft) => {
    if (t < 60) return {};
    const north = bear.north + 250 * Math.sin(bear.heading), east = bear.east - 250 * Math.cos(bear.heading);
    return { positionNed: { x: north, y: east, z: -bear.altitude }, altitudeMeters: bear.altitude, onGround: false,
      velocityNed: { x: Math.cos(bear.heading) * bear.speed, y: Math.sin(bear.heading) * bear.speed, z: 0 } };
  };
  const { lines, leader, bear } = run(640, 2, undefined, { bear: 0, player });
  const right = (leader.east - bear.east) * Math.cos(bear.heading) - (leader.north - bear.north) * Math.sin(bear.heading);
  assert.ok(lines.some(l => l.startsWith("Jackal One: Moray Radar, Jackal One, visual")), lines.join("\n"));
  assert.ok(!lines.some(l => l.startsWith("Sabre One") && l.includes("Soviet Bear")));
  assert.ok(right > 200 && right < 400 && apart(leader, bear) < 600, `${right} m right, ${apart(leader, bear)} m away`);
});

/** A player who flies to the Bear at `speed`, then holds a place beside it (`side` metres right) or, with none, keeps flying through. */
function visitor(speed: number, side?: number) {
  const at = { north: 4500, east: 6000, altitude: 600, heading: 0.6, speed };
  return (_t: number, bear: AutonomousAircraft): Partial<FlightState> => {
    const s = Math.sin(bear.heading), c = Math.cos(bear.heading), north = bear.north - (side ?? 0) * s, east = bear.east + (side ?? 0) * c;
    const n = north - at.north, e = east - at.east, along = n * c + e * s, range = Math.hypot(n, e);
    const beside = side !== undefined && range < 2500 && Math.cos(at.heading - bear.heading) > 0.5, lead = side === undefined ? 0 : range / at.speed * 0.7;
    const course = beside ? Math.atan2(e + s * (1200 - along), n + c * (1200 - along)) : Math.atan2(e + s * bear.speed * lead, n + c * bear.speed * lead);
    const wanted = beside ? bear.speed + Math.sign(along) * Math.min(speed - bear.speed, 0.08 * Math.abs(along)) : speed;
    at.speed += Math.max(-8, Math.min(8, (wanted - at.speed) / STEP)) * STEP;
    at.heading += Math.max(-0.08, Math.min(0.08, 2.4 * Math.atan2(Math.sin(course - at.heading), Math.cos(course - at.heading)))) * STEP;
    const climb = Math.max(-40, Math.min(40, (bear.altitude - at.altitude) * 0.15));
    at.north += Math.cos(at.heading) * at.speed * STEP;
    at.east += Math.sin(at.heading) * at.speed * STEP;
    at.altitude += climb * STEP;
    return { positionNed: { x: at.north, y: at.east, z: -at.altitude }, altitudeMeters: at.altitude, onGround: false,
      velocityNed: { x: Math.cos(at.heading) * at.speed, y: Math.sin(at.heading) * at.speed, z: -climb } };
  };
}

test("the pair joins from astern and settles, well clear of the Bear and of a player who gets there too", () => {
  const KNOTS = 0.5144;
  const players: [string, (() => ReturnType<typeof visitor>) | undefined][] = [["nobody", undefined], ["on the left", () => visitor(450 * KNOTS, -200)],
    ["on the right", () => visitor(450 * KNOTS, 200)], ["fast, on the left", () => visitor(640 * KNOTS, -200)], ["flying through", () => visitor(640 * KNOTS)]];
  for (const [who, player] of players) for (const seed of [1, 4, 5, 10]) {
    let bearGap = Infinity, playerGap = Infinity, wingGap = 0, near = 0, good = 0, settled = Infinity;
    run(600, seed, ({ t, leader, wingman, bear, flight }) => {
      if (leader.sortie!.leg !== "away") return;
      const gap = apart(leader, bear);
      bearGap = Math.min(bearGap, gap, apart(wingman, bear));
      if (flight) for (const a of [leader, wingman]) playerGap = Math.min(playerGap, Math.hypot(a.north - flight.positionNed.x, a.east - flight.positionNed.y, a.altitude - flight.altitudeMeters));
      if (gap < 5000) near ||= t;
      if (!near) return;
      wingGap = Math.max(wingGap, apart(leader, wingman));
      good = gap < 450 && Math.abs(leader.altitude - bear.altitude) < 50 ? good + STEP : 0;
      if (good > 10) settled = Math.min(settled, t - 10 - near);
    }, { sortie: 200, bear: 250, player: player?.() });
    const what = `player ${who}, seed ${seed}: Bear ${bearGap.toFixed(0)} m, player ${playerGap.toFixed(0)} m, wingman ${wingGap.toFixed(0)} m, settled after ${settled.toFixed(0)} s`;
    // Characterisation limits: the Bear is about 50 m across.
    assert.ok(bearGap > 250 && playerGap > 300 && wingGap < 60 && settled < 270, what);
  }
});

test("turning in too soon, when radar confuses the Bear with a player flying through it, does not strand the pair in front", () => {
  for (const seed of [11, 21]) {
    let good = 0, settled = false;
    run(620, seed, ({ leader, bear }) => {
      good = leader.sortie!.leg === "away" && apart(leader, bear) < 450 && Math.abs(leader.altitude - bear.altitude) < 50 ? good + STEP : 0;
      settled ||= good > 10;
    }, { sortie: 200, bear: 50, player: visitor(640 * 0.5144) });
    assert.ok(settled, `seed ${seed} never got alongside`);
  }
});
