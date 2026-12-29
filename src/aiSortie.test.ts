import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { type Airfield, distanceTo, rectangle } from "./airfieldGeometry.ts";
import { type OtherTraffic, stepSortie } from "./aiSortie.ts";
import type { AutonomousAircraft } from "./autonomousAircraft.ts";
import { createPhantomPair } from "./phantomPatrol.ts";
import { poseAt } from "./sortiePath.ts";

const field: Airfield = JSON.parse(readFileSync(new URL("./airfields/lossiemouth.json", import.meta.url), "utf8"));
const STEP = 1 / 30;
const separation = (a: AutonomousAircraft, b: AutonomousAircraft) => Math.hypot(a.north - b.north, a.east - b.east, a.altitude - b.altitude);
function fly(seconds: number, observe: (leader: AutonomousAircraft, wingman: AutonomousAircraft, t: number) => void,
  player: (t: number) => OtherTraffic | undefined = () => undefined, pair = createPhantomPair()) {
  const [leader, wingman] = pair;
  for (let i = 1; i <= seconds / STEP; i++) {
    stepSortie(leader, STEP, player(i * STEP), () => wingman);
    stepSortie(wingman, STEP, player(i * STEP), () => leader);
    observe(leader, wingman, i * STEP);
  }
  return pair;
}

test("a pair flies two complete sorties in phase order without a jump or a near miss", () => {
  const phases: string[][] = [[], []];
  let nearest = Infinity, jump = 0, turn = 0, formation = 0;
  let last: { north: number; east: number; altitude: number; heading: number }[] | undefined;
  const [leader, wingman] = fly(2300, (a, b) => {
    [a, b].forEach((x, i) => { if (phases[i].at(-1) !== x.phase) phases[i].push(x.phase!); });
    nearest = Math.min(nearest, separation(a, b));
    if (b.sortie!.joined === 1 && a.phase === "patrol") formation += STEP;
    if (last) [a, b].forEach((x, i) => {
      jump = Math.max(jump, Math.hypot(x.north - last![i].north, x.east - last![i].east, x.altitude - last![i].altitude) / STEP);
      turn = Math.max(turn, Math.abs(Math.sin(x.heading - last![i].heading)) / STEP);
    });
    last = [a, b].map(({ north, east, altitude, heading }) => ({ north, east, altitude, heading }));
  });
  const cycle = ["parked", "taxi", "takeoff", "climb", "patrol", "approach", "landing", "taxi"];
  for (const flown of phases) assert.deepEqual(flown.slice(0, 16), [...cycle, ...cycle]);
  assert.ok(leader.sortie!.sorties >= 2 && wingman.sortie!.sorties >= 2);
  assert.equal(leader.sortie!.goArounds + wingman.sortie!.goArounds, 0);
  assert.ok(nearest > 18, `closest approach ${nearest}`);
  assert.ok(formation > 300, `${formation} s in formation`);
  assert.ok(jump < 250, `fastest movement ${jump} m/s`);
  assert.ok(turn < 1.5, `fastest turn ${turn} rad/s`);
});

test("taxi routes stay on mapped pavement and clear of the parked aircraft", () => {
  const { plan } = createPhantomPair()[0].sortie!, wing = createPhantomPair()[1].sortie!.plan;
  const surfaces = [...field.aprons.map(points => ({ points, half: 0 })),
    ...field.runways.map(r => ({ points: rectangle(r.centre, r.heading, r.width, r.length), half: 0 })),
    ...field.taxiways.flatMap(t => t.points.slice(1).map((b, i) => ({ points: [t.points[i], b], half: t.width / 2 })))];
  for (const track of [plan.taxiOut.track, plan.taxiIn.track, wing.taxiOut.track, wing.taxiIn.track]) {
    for (let s = 0; s <= track.length; s += 4) {
      const p = poseAt(track, s);
      // Main wheels are 2.7 m either side of the track.
      for (const side of [-2.7, 2.7]) {
        const x = p.east + side * Math.cos(p.heading), z = p.north - side * Math.sin(p.heading);
        const off = Math.min(...surfaces.map(f => distanceTo(f.points, x, z) - f.half));
        assert.ok(off < 0.5, `wheel ${off.toFixed(1)} m off the pavement at ${x.toFixed(0)}, ${z.toFixed(0)}`);
      }
      for (const { position: [x, z] } of field.stands) assert.ok(Math.hypot(p.east - x, p.north - z) > 25);
    }
  }
});

test("wheels are on the ground and down whenever the aircraft is on the runway or taxiing", () => {
  let gearUp = false;
  fly(1050, a => {
    if (a.phase === "parked" || a.phase === "taxi" || a.phase === "landing") assert.ok(Math.abs(a.altitude - field.elevation) < 0.05);
    if (a.altitude < field.elevation + 8) assert.equal(a.gear, 1);
    gearUp ||= a.gear === 0;
  });
  assert.ok(gearUp);
});

test("the pair holds short while the player occupies the runway, then departs", () => {
  const [e, n] = field.runways[1].centre;
  const parked = { north: n, east: e, altitude: field.elevation, speed: 0 };
  const pair = fly(300, a => assert.notEqual(a.phase, "takeoff"), () => parked);
  assert.ok(pair[0].speed < 0.05 && pair[0].phase === "taxi");
  let tookOff = false;
  fly(60, a => { tookOff ||= a.phase === "takeoff"; }, undefined, pair);
  assert.ok(tookOff);
});

test("a blocked runway sends the pair around and they still land and park", () => {
  const [e, n] = field.runways[1].centre;
  const blocker = { north: n, east: e, altitude: field.elevation, speed: 0 };
  let drop = 0, previous = Infinity;
  const pair = fly(780, a => {
    if (a.phase !== "landing" && a.speed > 60) drop = Math.max(drop, (previous - a.altitude) / STEP);
    previous = a.altitude;
  }, t => t > 560 ? blocker : undefined);
  assert.ok(pair[0].sortie!.goArounds > 0 && pair[1].sortie!.goArounds > 0);
  assert.ok(drop < 60, `sank at ${drop} m/s`);
  let parked = false;
  fly(1000, (a, b) => { parked ||= a.sortie!.sorties > 0 && b.sortie!.sorties > 0; }, undefined, pair);
  assert.ok(parked);
});

test("a taxiing Phantom stops for the player on the taxiway", () => {
  const pair = fly(60, () => {});
  const a = pair[0], block = { east: a.east + 60 * Math.sin(a.heading), north: a.north + 60 * Math.cos(a.heading), altitude: field.elevation, speed: 0 };
  fly(60, () => {}, () => block, pair);
  assert.equal(a.speed, 0);
  assert.ok(Math.hypot(a.east - block.east, a.north - block.north) > 25);
});

test("the player can take off from runway 05 while the pair waits, and parked there does not block them", () => {
  const r = field.runways[0], at = (d: number) => ({ east: r.centre[0] + d * Math.sin(r.heading), north: r.centre[1] + d * Math.cos(r.heading), altitude: field.elevation });
  let departed = false;
  fly(200, a => { departed ||= a.phase === "takeoff"; }, () => ({ ...at(-1300), speed: 0 }));
  assert.ok(departed);
  fly(200, a => assert.notEqual(a.phase, "takeoff"), () => ({ ...at(-900), speed: 60 }));
});
