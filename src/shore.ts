import type { TerrainStore } from "./terrain.ts";

/**
 * How freely the swell may lift the sea, on the terrain's own 50 m posts around the aircraft.
 * The coast is drawn where the ground crosses the sea surface, so on a shallow beach a metre of
 * swell sweeps the water's edge tens of metres in and out. Hold the surface level at the edge.
 */
export const shoreSide = 32;
/** The window moves in whole steps of this many posts, so a post keeps its value as it moves. */
const shoreStep = 4;
const reach = 5;
/** Every corner of a cell that touches land is within one cell diagonal of it. */
export const levelPosts = Math.SQRT2 + .01;

type Ground = Pick<TerrainStore, "manifest" | "isLand">;

/** World position of the window's south-west post, for a window centred near the aircraft. */
export function shoreOrigin(store: Ground, x: number, z: number): [number, number] {
  const { cellMetres, westMetres, southMetres } = store.manifest, step = shoreStep * cellMetres;
  const snap = (value: number, from: number): number =>
    from + Math.round((value - from) / step) * step - shoreSide / 2 * cellMetres;
  return [snap(x, westMetres), snap(z, southMetres)];
}

/** 0 where the sea must stay level, rising to 255 in open water. */
export function shoreSwell(store: Ground, [west, south]: [number, number]): Uint8Array {
  const cell = store.manifest.cellMetres, wide = shoreSide + 2 * reach;
  const land = Array.from({ length: wide * wide }, (_, n) =>
    store.isLand(west + (n % wide - reach) * cell, south + (Math.floor(n / wide) - reach) * cell));
  return Uint8Array.from({ length: shoreSide * shoreSide }, (_, n) => {
    const i = n % shoreSide + reach, j = Math.floor(n / shoreSide) + reach;
    let nearest = reach;
    for (let dj = -reach; dj <= reach; dj++) for (let di = -reach; di <= reach; di++) {
      if (land[(j + dj) * wide + i + di]) nearest = Math.min(nearest, Math.hypot(di, dj));
    }
    const t = Math.max(0, (nearest - levelPosts) / (reach - levelPosts));
    return Math.round(255 * t * t * (3 - 2 * t));
  });
}
