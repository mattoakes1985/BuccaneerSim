import { offset, type Point, type Runway } from "./airfieldGeometry.ts";
import type { SortiePlan } from "./aiSortie.ts";
import { buildTrack, heightProfile, nearestAlong, speedProfile } from "./sortiePath.ts";

const CIRCUIT_HEIGHT = 300, PATROL_ALTITUDE = 1500, TOUCHDOWN = 300, LINE_UP = 40;

/** Shared fighter departure and overhead recovery, expressed relative to the active runway. */
export function createFighterCircuit({ runway, heading, elevation, vacate, breakDelayMetres }: {
  runway: Runway; heading: number; elevation: number; vacate: number; breakDelayMetres: number;
}): SortiePlan["air"] {
  const onRunway = (along: number, right = 0): Point => offset(runway.centre, heading, along - runway.length / 2, right);
  const breakAt = 600 + breakDelayMetres, offsetRight = 2800;
  const air = buildTrack([
    { at: onRunway(LINE_UP) }, { at: onRunway(8500), radius: 4000 },
    { at: onRunway(8500, 13_500), radius: 5000 }, { at: onRunway(-15_500, 13_500), radius: 5000 },
    { at: onRunway(-15_500), radius: 4500 },
    { at: onRunway(breakAt), radius: 1400 }, { at: onRunway(breakAt, offsetRight), radius: 1400 },
    { at: onRunway(-4300, offsetRight), radius: 1400 }, { at: onRunway(-4300), radius: 1400 },
    { at: onRunway(vacate - 25) },
  ], 5, 1400);
  const L = air.length, e = elevation, half = L / 2;
  const liftoff = 950;
  const overhead = nearestAlong(air, onRunway(TOUCHDOWN), half, L - 9000);
  const breakTurn = nearestAlong(air, onRunway(breakAt - 1400), half, L - 8000);
  const downwind = nearestAlong(air, onRunway(0, offsetRight), half);
  const touchdown = nearestAlong(air, onRunway(TOUCHDOWN), L - 3000);
  const glide = Math.tan(3 * Math.PI / 180);
  const heights = heightProfile([
    { s: liftoff, height: e, slope: 0 },
    { s: liftoff + 900, height: e + 55, slope: 0.11 },
    { s: liftoff + 13_000, height: PATROL_ALTITUDE, slope: 0 },
    { s: overhead - 17_000, height: PATROL_ALTITUDE, slope: 0 },
    { s: overhead - 4500, height: e + CIRCUIT_HEIGHT, slope: 0 },
    { s: touchdown - 6200, height: e + CIRCUIT_HEIGHT, slope: 0 },
    { s: touchdown - 2600, height: e + 8 + 2400 * glide, slope: -glide },
    { s: touchdown - 200, height: e + 8, slope: -glide },
    { s: touchdown, height: e, slope: -0.008 },
    { s: touchdown + 1, height: e, slope: 0 },
  ], air.heading.length, air.spacing);
  const limits = speedProfile(air, [
    { from: 0, speed: 140 }, { from: liftoff + 14_000, speed: 190 }, { from: overhead - 7000, speed: 160 },
    { from: breakTurn + 1500, speed: 130 }, { from: downwind + 2500, speed: 90 }, { from: touchdown - 2800, speed: 74 },
    { from: touchdown, speed: 71 }, { from: touchdown + 1000, speed: 20 }, { from: L - 60, speed: 5 },
  ], s => s > touchdown ? 2.4 : 1.4);

  return { track: air, limits, heights, liftoff, overhead, breakTurn, downwind, touchdown, decision: touchdown - 900,
    divert: overhead - 17_000, rejoin: overhead - 10_500 };
}
