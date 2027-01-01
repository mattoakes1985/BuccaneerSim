/**
 * Phantom sorties from Lossiemouth's runway 28. Speeds, circuit, patrol line, stands and turnaround time are
 * provisional game values. RAF Phantoms are not known to have been based here; treat the pair as a detachment.
 */
import lossiemouth from "./airfields/lossiemouth.json" with { type: "json" };
import { type Airfield, type Point, offset } from "./airfieldGeometry.ts";
import { createFighterCircuit } from "./fighterCircuit.ts";
import type { SortiePlan } from "./aiSortie.ts";
import { type Track, buildTrack, nearestAlong, speedProfile } from "./sortiePath.ts";

const field = lossiemouth as unknown as Airfield;
const [main, cross] = field.runways;
const HEADING = cross.heading + Math.PI;
/** Metres past the runway 28 threshold, and to the right of the centreline. */
const onRunway = (along: number, right = 0): Point => offset(cross.centre, HEADING, along - cross.length / 2, right);
const ways = field.taxiways.map(t => t.points);
/** Taxiways that share an end point, by their mapped ends. */
const way = (from: Point, to: Point): Point[] => {
  const near = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1;
  for (const points of ways) {
    if (near(points[0], from) && near(points[points.length - 1], to)) return points;
    if (near(points[0], to) && near(points[points.length - 1], from)) return [...points].reverse();
  }
  throw new Error("Lossiemouth taxiway missing; check the sortie route after rebuilding the airfield");
};
const EAST_LANE_SOUTH: Point = [1034.5, 149], RUNWAY_28: Point = [1467.8, -168.3];
const NORTH_CORNER: Point = [985.2, 998.3], RUNWAY_28_END: Point = [-346.8, 72.4];
const STAND_HEADING = 1.45;
/** Free space on the main apron, south of the seven parked aircraft and at their spacing. */
export const PHANTOM_STANDS: readonly Point[] = [[974, 215], [970, 248]];
const VACATE = 1835, LINE_UP = 40;

function crossings(track: Track): number[] {
  // Hold short of the main runway wherever the taxi route crosses its strip.
  const result: number[] = [];
  let inside = true;
  for (let i = 0; i < track.east.length; i++) {
    const x = track.east[i] - main.centre[0], z = track.north[i] - main.centre[1];
    const across = Math.abs(x * Math.cos(main.heading) - z * Math.sin(main.heading));
    const along = Math.abs(x * Math.sin(main.heading) + z * Math.cos(main.heading));
    const now = across < main.width / 2 + 32 && along < main.length / 2 + 60;
    if (now && !inside) result.push(Math.max(0, i * track.spacing - 5));
    inside = now;
  }
  return result;
}

export function createLossiemouthSortie(stand: number, breakDelayMetres = 0): SortiePlan {
  const position = PHANTOM_STANDS[stand];
  const south = way(EAST_LANE_SOUTH, RUNWAY_28);
  const lane = way(NORTH_CORNER, EAST_LANE_SOUTH);
  const [lx, lz] = EAST_LANE_SOUTH, [mx, mz] = lane[lane.length - 2];
  const onLane = (z: number): Point => [lx + (mx - lx) * (z - lz) / (mz - lz), z];
  const laneAt = position[1] + (1022 - position[0]) / Math.tan(STAND_HEADING);
  const corners = (points: readonly Point[], radius = 60) => points.map(at => ({ at, radius }));

  const outTrack = buildTrack([...corners([position, onLane(laneAt)], 16), ...corners(south.slice(0, -1)), ...corners([onRunway(7), onRunway(LINE_UP)], 16)], 1, 16);
  const taxiOut = {
    track: outTrack, holds: crossings(outTrack), runwayHold: nearestAlong(outTrack, onRunway(7), 0) - 65,
    limits: speedProfile(outTrack, [{ from: 0, speed: 6 }, { from: 70, speed: 11 }], () => 0.8, 1.6),
  };

  const air = createFighterCircuit({ runway: cross, heading: HEADING, elevation: field.elevation, vacate: VACATE, breakDelayMetres });

  // Turn off at the far end, follow the northern perimeter, then enter the stand from behind.
  const [sx, sz] = position;
  const inTrack = buildTrack([...corners([onRunway(VACATE - 25), onRunway(VACATE)], 16), ...corners([...way(RUNWAY_28_END, NORTH_CORNER).slice(1),
    ...lane.slice(1, -1)]), ...corners([onLane(178), [932, 178], [908, sz - 16 - 14 * stand], [908, sz - 65 / Math.tan(STAND_HEADING)], [sx, sz]], 16)], 1, 16);
  const taxiIn = {
    track: inTrack, holds: crossings(inTrack),
    limits: speedProfile(inTrack, [{ from: 0, speed: 5 }, { from: 60, speed: 15 }, { from: inTrack.length - 260, speed: 7 },
      { from: inTrack.length - 40, speed: 4 }, { from: inTrack.length - 2, speed: 1 }], () => 0.7, 1.6),
  };
  return {
    elevation: field.elevation, runway: cross, crossingRunways: [main], taxiOut, taxiIn, turnaroundSeconds: 45,
    air,
  };
}
