/** Smooth ground tracks for AI sorties. Local metres [east, north]; headings clockwise from north in radians. */
import type { Point } from "./airfieldGeometry.ts";

export interface TrackCorner { at: Point; radius?: number }
export interface TrackPose { east: number; north: number; heading: number; curvature: number }
export interface Track { length: number; spacing: number; east: number[]; north: number[]; heading: number[]; curvature: number[] }

const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));

/** Join the corners with straights and tangent arcs, then resample at an even spacing. Curvature is positive to the right. */
export function buildTrack(corners: readonly TrackCorner[], spacing: number, defaultRadius: number): Track {
  const p = corners.map(c => c.at);
  const leg = p.slice(1).map((b, i) => Math.hypot(b[0] - p[i][0], b[1] - p[i][1]));
  const bearing = p.slice(1).map((b, i) => Math.atan2(b[0] - p[i][0], b[1] - p[i][1]));
  // Pieces: straight or arc, each with a start pose, length and constant curvature.
  const pieces: { start: number; length: number; at: Point; heading: number; curvature: number }[] = [];
  let length = 0, trimmed = 0;
  const add = (at: Point, heading: number, run: number, curvature: number) => {
    if (run <= 1e-6) return;
    pieces.push({ start: length, length: run, at, heading, curvature });
    length += run;
  };
  for (let i = 0; i < leg.length; i++) {
    const s = Math.sin(bearing[i]), c = Math.cos(bearing[i]);
    const from: Point = [p[i][0] + s * trimmed, p[i][1] + c * trimmed];
    const turn = i + 1 < leg.length ? wrap(bearing[i + 1] - bearing[i]) : 0;
    const half = Math.tan(Math.abs(turn) / 2);
    const cut = Math.min((corners[i + 1].radius ?? defaultRadius) * half,
      leg[i] - trimmed, (leg[i + 1] ?? 0) * (i + 2 < leg.length ? 0.5 : 1));
    add(from, bearing[i], leg[i] - trimmed - cut, 0);
    if (cut > 1e-6) {
      const radius = cut / half;
      add([p[i + 1][0] - s * cut, p[i + 1][1] - c * cut], bearing[i], Math.abs(turn) * radius, Math.sign(turn) / radius);
    }
    trimmed = cut;
  }
  const count = Math.max(1, Math.ceil(length / spacing)), step = length / count;
  const track: Track = { length, spacing: step, east: [], north: [], heading: [], curvature: [] };
  let k = 0;
  for (let i = 0; i <= count; i++) {
    const s = i * step;
    while (k < pieces.length - 1 && s > pieces[k].start + pieces[k].length) k++;
    const { start, at, heading, curvature } = pieces[k], d = s - start;
    const end = heading + d * curvature;
    if (curvature) {
      track.east.push(at[0] + (Math.cos(heading) - Math.cos(end)) / curvature);
      track.north.push(at[1] + (Math.sin(end) - Math.sin(heading)) / curvature);
    } else {
      track.east.push(at[0] + Math.sin(heading) * d);
      track.north.push(at[1] + Math.cos(heading) * d);
    }
    track.heading.push(wrap(end));
    track.curvature.push(curvature);
  }
  return track;
}

export function sample(values: readonly number[], spacing: number, s: number): number {
  const x = Math.max(0, Math.min(values.length - 1, s / spacing)), i = Math.min(values.length - 2, Math.floor(x));
  return values[i] + (values[i + 1] - values[i]) * (x - i);
}

export function poseAt(track: Track, s: number): TrackPose {
  const x = Math.max(0, Math.min(track.heading.length - 1, s / track.spacing)), i = Math.min(track.heading.length - 2, Math.floor(x));
  return {
    east: sample(track.east, track.spacing, s), north: sample(track.north, track.spacing, s),
    heading: wrap(track.heading[i] + wrap(track.heading[i + 1] - track.heading[i]) * (x - i)),
    curvature: sample(track.curvature, track.spacing, s),
  };
}

/** Distance along the track of the closest sample to a point, optionally only looking beyond `after`. */
export function nearestAlong(track: Track, [east, north]: Point, after = 0, before = track.length): number {
  let best = after, squared = Infinity;
  for (let i = Math.ceil(after / track.spacing); i < track.east.length && i * track.spacing <= before; i++) {
    const d = (track.east[i] - east) ** 2 + (track.north[i] - north) ** 2;
    if (d < squared) { squared = d; best = i * track.spacing; }
  }
  return best;
}

export interface HeightKnot { s: number; height: number; slope: number }

/** Cubic Hermite height profile, level outside its first and last knots. */
export function heightProfile(knots: readonly HeightKnot[], count: number, spacing: number): number[] {
  let k = 0;
  return Array.from({ length: count }, (_, i) => {
    const s = i * spacing;
    if (s <= knots[0].s) return knots[0].height;
    while (k < knots.length - 2 && s > knots[k + 1].s) k++;
    const a = knots[k], b = knots[k + 1];
    if (s >= b.s) return b.height;
    const h = b.s - a.s, t = (s - a.s) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * a.height + (t3 - 2 * t2 + t) * h * a.slope
      + (3 * t2 - 2 * t3) * b.height + (t3 - t2) * h * b.slope;
  });
}

export interface SpeedZone { from: number; speed: number }

/** Highest speed at each sample that still allows braking in time for every later limit. */
export function speedProfile(track: Track, zones: readonly SpeedZone[], brake: (s: number) => number, sideways = Infinity): number[] {
  let k = 0;
  const limits = track.curvature.map((curvature, i) => {
    while (k < zones.length - 1 && i * track.spacing >= zones[k + 1].from) k++;
    return Math.min(zones[k].speed, Math.sqrt(sideways / Math.max(1e-9, Math.abs(curvature))));
  });
  for (let i = limits.length - 2; i >= 0; i--) {
    limits[i] = Math.min(limits[i], Math.sqrt(limits[i + 1] ** 2 + 2 * brake(i * track.spacing) * track.spacing));
  }
  return limits;
}
