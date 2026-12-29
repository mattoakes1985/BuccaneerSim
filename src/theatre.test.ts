import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { Airfield } from "./airfieldGeometry.ts";
import { stepSortie } from "./aiSortie.ts";
import { type AutonomousAircraft, stepAutonomousAircraft } from "./autonomousAircraft.ts";
import { BEAR_ID, bearVisit } from "./bearPatrol.ts";
import { createMorayAirTraffic } from "./morayAirTraffic.ts";
import { createMorayTheatre, type MorayTheatre } from "./morayTheatre.ts";
import { transmissionCaption } from "./radioStations.ts";
import { createFlightState, type FlightState } from "./simulation.ts";
import { createTheatreState, stepTheatre } from "./theatre.ts";

const field: Airfield = JSON.parse(readFileSync(new URL("./airfields/lossiemouth.json", import.meta.url), "utf8"));
const STEP = 1 / 30, NM = 1852;
const base = createFlightState("runway", 0);
interface Tick { t: number; leader: AutonomousAircraft; wingman: AutonomousAircraft; bear: AutonomousAircraft; theatre: MorayTheatre }
const apart = (a: AutonomousAircraft, b: AutonomousAircraft) => Math.hypot(a.north - b.north, a.east - b.east, a.altitude - b.altitude);

/** Runs the whole Moray area. The player stays parked unless `player` says otherwise. */
function run(seconds: number, seed: number, observe: (tick: Tick) => void = () => {}, start: { sortie?: number; bear?: number; player?: (t: number, bear: AutonomousAircraft) => Partial<FlightState> } = {}) {
  const aircraft = createMorayAirTraffic(start.sortie, start.bear, seed), theatre = createMorayTheatre(field, () => 0, seed);
  const find = (id: string) => aircraft.find(a => a.id === id)?.state;
  const leader = aircraft[0].state, wingman = aircraft[1].state, bear = find(BEAR_ID)!, lines: string[] = [];
  for (let i = 1; i <= seconds / STEP; i++) {
    const t = i * STEP, flight = { ...base, ...start.player?.(t, bear), simulationTime: t };
    const other = { north: flight.positionNed.x, east: flight.positionNed.y, altitude: flight.altitudeMeters, speed: 0 };
    for (const { state } of aircraft) state.sortie ? stepSortie(state, STEP, start.player && other, find) : stepAutonomousAircraft(state, STEP);
    theatre.observe(flight, () => aircraft);
    const call = theatre.next(t, { busy: false, routine: true });
    if (call) lines.push(transmissionCaption(call));
    observe({ t, leader, wingman, bear, theatre });
  }
  return { theatre, lines, leader, wingman, bear };
}

test("a radar contact scrambles the pair, which identifies it, sees it off, lands and is turned round, without the player", () => {
  const story: string[] = [];
  let nearest = Infinity, jump = 0, turn = 0, alongside = 0, pair = Infinity, last: AutonomousAircraft[] | undefined;
  const { theatre, lines } = run(2900, 1, ({ leader, wingman, bear, theatre: { state } }) => {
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

test("the pair is sent out only from readiness, one mission at a time, over many visits", () => {
  for (const seed of [3, 4]) {
    let was = "ready", landed = -Infinity, visits = 0;
    const { theatre } = run(6500, seed, ({ t, leader, wingman, theatre: { state } }) => {
      if (state.readiness === "turnround" && was === "out") landed = t;
      if (state.readiness === "scrambling" && was !== "scrambling") {
        assert.notEqual(was, "out");
        assert.ok(t - landed >= 480 && leader.sortie!.leg === "parked" && wingman.sortie!.leg === "parked");
      }
      was = state.readiness;
      visits = state.visit;
    });
    assert.ok(visits >= 2 && theatre.state.scrambles >= 2, `${visits} visits, ${theatre.state.scrambles} scrambles`);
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
  assert.ok(!lines.some(l => l.includes("Scramble")) && lines.some(l => l.includes("Sabre, Moray Radar. Unidentified contact, bearing")), lines.join("\n"));
});

test("the player can identify it first; the pair still comes, does not repeat the report and takes the other side", () => {
  // On the Bear's left from soon after radar first saw it, which hides it behind the player's own track.
  const player = (t: number, bear: AutonomousAircraft) => {
    if (t < 60) return {};
    const north = bear.north + 250 * Math.sin(bear.heading), east = bear.east - 250 * Math.cos(bear.heading);
    return { positionNed: { x: north, y: east, z: -bear.altitude }, altitudeMeters: bear.altitude, onGround: false,
      velocityNed: { x: Math.cos(bear.heading) * bear.speed, y: Math.sin(bear.heading) * bear.speed, z: 0 } };
  };
  const { lines, leader, bear } = run(640, 1, undefined, { bear: 0, player });
  const right = (leader.east - bear.east) * Math.cos(bear.heading) - (leader.north - bear.north) * Math.sin(bear.heading);
  assert.ok(lines.some(l => l.startsWith("Jackal One: Moray Radar, Jackal One, visual")), lines.join("\n"));
  assert.ok(!lines.some(l => l.startsWith("Sabre One") && l.includes("Soviet Bear")));
  assert.ok(right > 200 && right < 400 && apart(leader, bear) < 600, `${right} m right, ${apart(leader, bear)} m away`);
});
