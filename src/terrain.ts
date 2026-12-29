import { createAirfieldGround } from "./airfieldGround.ts";
import type { Airfield } from "./airfieldGeometry.ts";
import { outerHeight, type MappedBox, type OuterTerrainStyle } from "./outerTerrain.ts";
/**
 * OS Terrain 50 heightfield around Moray. x is east and z north, in metres from the
 * midpoint of Lossiemouth runway 05/23. Sea level is y = 0.
 * Contains OS data (c) Crown copyright and database right 2026 (Open Government Licence).
 */
export interface TerrainManifest {
  cellMetres: number; chunkCells: number; chunksPerSide: number;
  westMetres: number; southMetres: number;
  chunks: number[];
  buildingChunks: number[];
  mapChunks?: number[];
}

export const OVERVIEW_STRIDE = 4;
export const SEABED_METRES = -4;

export const sampleHeightMetres = (value: number): number => (value >> 2) / 5;
export const sampleIsWood = (value: number): boolean => (value & 2) === 2;
export const sampleIsWater = (value: number): boolean => (value & 1) === 1;
/** Surface the aircraft or a weapon meets: the sea is solid at y = 0. */
const surface = (value: number): number => Math.max(0, sampleHeightMetres(value));

export function createTerrainStore(manifest: TerrainManifest, overview: Int16Array, outer?: OuterTerrainStyle, fields: Airfield[] = []) {
  const { cellMetres, chunkCells, chunksPerSide, westMetres, southMetres } = manifest;
  const land = new Set(manifest.chunks);
  const detail = new Map<number, Int16Array>();
  const overviewSide = chunksPerSide * chunkCells / OVERVIEW_STRIDE + 1;
  const airfields = createAirfieldGround(manifest, fields, OVERVIEW_STRIDE);

  const interpolate = (data: Int16Array, side: number, u: number, v: number, x0 = 0, z0 = 0): number => {
    const i = Math.min(Math.floor(u), side - 2);
    const j = Math.min(Math.floor(v), side - 2);
    const fu = u - i;
    const fv = v - j;
    const coarse = data === overview, stride = coarse ? OVERVIEW_STRIDE : 1;
    const at = (di: number, dj: number): number =>
      airfields.level(x0 + (i + di) * stride, z0 + (j + dj) * stride, coarse)
      ?? surface(data[(j + dj) * side + i + di]);
    // Same diagonal as the rendered triangles.
    return fu + fv <= 1
      ? at(0, 0) + fu * (at(1, 0) - at(0, 0)) + fv * (at(0, 1) - at(0, 0))
      : at(1, 1) + (1 - fu) * (at(0, 1) - at(1, 1)) + (1 - fv) * (at(1, 0) - at(1, 1));
  };

  const span = chunksPerSide * chunkCells * cellMetres;
  const box: MappedBox = { west: westMetres, south: southMetres, east: westMetres + span, north: southMetres + span };
  /** Coarse mapped height near the edge, from the overview only, so the outer ground never depends on what has loaded. */
  const edgeHeight = (x: number, z: number): number => {
    const u = (x - westMetres) / cellMetres, v = (z - southMetres) / cellMetres;
    const key = Math.floor(v / chunkCells) * chunksPerSide + Math.floor(u / chunkCells);
    return land.has(key) ? interpolate(overview, overviewSide, u / OVERVIEW_STRIDE, v / OVERVIEW_STRIDE) : 0;
  };

  /** Ground from the overview alone, about 200 m apart. Same answer whatever has loaded, so sensors can use it. */
  const coarseHeight = (x: number, z: number): number => Math.max(0, x < box.west || z < box.south || x >= box.east || z >= box.north
    ? outer ? outerHeight(x, z, box, outer, edgeHeight, fields) : 0
    : edgeHeight(x, z));

  const terrainHeight = (x: number, z: number): number => {
    const u = (x - westMetres) / cellMetres;
    const v = (z - southMetres) / cellMetres;
    const extent = chunksPerSide * chunkCells;
    if (u < 0 || v < 0 || u >= extent || v >= extent) return outer ? outerHeight(x, z, box, outer, edgeHeight, fields) : 0;
    const cx = Math.floor(u / chunkCells);
    const cz = Math.floor(v / chunkCells);
    const key = cz * chunksPerSide + cx;
    if (!land.has(key)) return 0;
    const chunk = detail.get(key);
    return chunk
      ? interpolate(chunk, chunkCells + 1, u - cx * chunkCells, v - cz * chunkCells, cx * chunkCells, cz * chunkCells)
      : interpolate(overview, overviewSide, u / OVERVIEW_STRIDE, v / OVERVIEW_STRIDE);
  };

  /** The detail sample nearest a point, where that chunk has loaded. */
  const nearestSample = (x: number, z: number): number | undefined => {
    const i = Math.round((x - westMetres) / cellMetres);
    const j = Math.round((z - southMetres) / cellMetres);
    const cx = Math.floor(i / chunkCells);
    const cz = Math.floor(j / chunkCells);
    if (cx < 0 || cz < 0 || cx >= chunksPerSide || cz >= chunksPerSide) return undefined;
    return detail.get(cz * chunksPerSide + cx)?.[(j - cz * chunkCells) * (chunkCells + 1) + i - cx * chunkCells];
  };

  /** Whether the nearest sample is mapped woodland (OS OpenMap Local, NH and NJ squares only). */
  const isWood = (x: number, z: number): boolean => {
    const sample = nearestSample(x, z);
    return sample !== undefined && sampleIsWood(sample);
  };

  /** Whether a terrain post stands clear of the sea. Shore posts can be land at a height of zero. */
  const isLand = (x: number, z: number): boolean => {
    if (terrainHeight(x, z) > 0) return true;
    const sample = nearestSample(x, z);
    return sample !== undefined && !sampleIsWater(sample);
  };

  return {
    manifest, overview, overviewSide, detail, land, terrainHeight, coarseHeight, isWood, isLand, box, airfields,
    groundHeight: (x: number, z: number) => Math.max(0, terrainHeight(x, z)),
  };
}

export type TerrainStore = ReturnType<typeof createTerrainStore>;
