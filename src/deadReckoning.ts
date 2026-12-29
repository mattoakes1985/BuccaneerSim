/**
 * Where the navigator thinks the aircraft is. The instruments measure each stretch flown with a small error in distance
 * and direction, so the estimate wanders from the truth until something fixes it.
 * All error sizes are provisional game values, not figures for a particular navigation set.
 */
import type { Place } from "./navigation.ts";

const NM = 1852;
/** Largest errors in distance flown and in track. */
export const DISTANCE_ERROR = 0.035, TRACK_ERROR = 2.5 * Math.PI / 180;
/** What the navigator allows for error, as a share of distance flown. Nearly always enough, not a promise. */
const ALLOWANCE = 0.04;
/** How closely each kind of fix places the aircraft, metres. */
export const FIX_ACCURACY = { ground: 50, onTop: 400, radar: 1000 } as const;
export type FixKind = keyof typeof FIX_ACCURACY;

export interface Reckoning {
  /** The estimate. */
  north: number; east: number;
  /** The navigator's own idea of how wrong it could be, metres. */
  doubt: number;
  fix: Place & { time: number; kind: FixKind };
  /** Sets the pattern of errors for the flight. */
  seed: number;
}

export const createReckoning = (at: Place, time: number, seed: number): Reckoning =>
  ({ north: at.north, east: at.east, doubt: FIX_ACCURACY.ground, fix: { north: at.north, east: at.east, time, kind: "ground" }, seed });

/** A slow wander between -1 and 1. Never settles, so an error cannot be learnt once and allowed for. */
const wander = (seed: number, time: number, period: number) =>
  0.65 * Math.sin(seed * 12.9898 + time * 2 * Math.PI / period) + 0.35 * Math.sin(seed * 78.233 + time * 2 * Math.PI / (period * 0.37));

/** Adds the stretch flown since the last call, as the instruments measured it. */
export function reckon(r: Reckoning, north: number, east: number, time: number): void {
  const scale = 1 + DISTANCE_ERROR * wander(r.seed, time, 1500), turn = TRACK_ERROR * wander(r.seed + 0.5, time, 1100);
  const sin = Math.sin(turn), cos = Math.cos(turn);
  r.north += (north * cos - east * sin) * scale;
  r.east += (north * sin + east * cos) * scale;
  r.doubt += Math.hypot(north, east) * ALLOWANCE;
}

/** Starts again from a known place. Returns how far the estimate moved, NM. */
export function takeFix(r: Reckoning, at: Place, time: number, kind: FixKind): number {
  const moved = Math.hypot(at.north - r.north, at.east - r.east) / NM;
  r.north = at.north;
  r.east = at.east;
  r.doubt = FIX_ACCURACY[kind];
  r.fix = { north: at.north, east: at.east, time, kind };
  return moved;
}

/** The charted place the crew most likely means by "on top": the one being steered for if it is within reach, or else the nearest. */
export function placeBelow<T extends Place & { id?: string }>(r: Reckoning, places: readonly T[], selected?: string): T | undefined {
  const reach = Math.max(2 * NM, r.doubt * 1.5), away = (p: Place) => Math.hypot(p.north - r.north, p.east - r.east);
  const near = places.filter(p => away(p) <= reach).sort((a, b) => away(a) - away(b));
  return near.find(p => selected !== undefined && p.id === selected) ?? near[0];
}

/** One button starts, stops, then clears it. Counts simulation time, so pausing the game pauses the watch. */
export interface Stopwatch { startedAt?: number; held?: number }
export function pressWatch(w: Stopwatch, now: number): Stopwatch {
  return w.startedAt !== undefined ? { held: now - w.startedAt } : w.held !== undefined ? {} : { startedAt: now };
}
export const watchSeconds = (w: Stopwatch, now: number) => w.startedAt !== undefined ? now - w.startedAt : w.held;
