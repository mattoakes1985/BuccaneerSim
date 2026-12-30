import type { Airfield } from "./airfieldGeometry.ts";

/**
 * Ground beyond the edge of a region's terrain data, so the world no longer stops at a cliff of sea.
 * Near the edge it carries on the height of the nearest mapped edge point; further out it eases into
 * generated hills of the same character. Land stays land and sea stays sea. Babylon-free so it can be
 * tested and used by the flight model's ground height as well as the outer ring mesh.
 */

export interface OuterTerrainStyle {
  /** Typical ground height of the generated hills, metres. */
  baseMetres: number;
  /** Peak-to-trough range of the generated hills, metres. */
  rangeMetres: number;
  /** Distance over which the mapped edge height gives way to the generated hills, metres. */
  blendMetres: number;
  trainingCoast?: boolean;
}

export const OUTER_STYLES: Record<"moray" | "glens", OuterTerrainStyle> = {
  moray: { baseMetres: 140, rangeMetres: 420, blendMetres: 9_000 },
  glens: { baseMetres: 330, rangeMetres: 620, blendMetres: 5_000, trainingCoast: true },
};

/** How far past the mapped edge the outer ring reaches, metres. */
export const OUTER_REACH_METRES = 70_000;

const hash = (x: number, z: number): number => {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};

const valueNoise = (x: number, z: number): number => {
  const i = Math.floor(x), j = Math.floor(z);
  const fx = x - i, fz = z - j;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
};

/** Ridged multi-scale noise in 0..1: broad hills with sharper crests. */
export function hills(x: number, z: number): number {
  let total = 0, weight = 0, amplitude = 1, scale = 1 / 9_000;
  for (let octave = 0; octave < 4; octave += 1) {
    const n = 1 - Math.abs(valueNoise(x * scale + octave * 17.3, z * scale - octave * 9.1) * 2 - 1);
    total += n * n * amplitude;
    weight += amplitude;
    amplitude *= 0.5;
    scale *= 2.1;
  }
  return total / weight;
}

function smooth(from: number, to: number, value: number) {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

export function trainingShore(east: number) {
  return 1750 + 350 * Math.sin(east / 3400) + 160 * Math.sin(east / 950);
}

function trainingHeight(east: number, north: number, hillsHeight: number, mappedNorth: number, airfields: readonly Airfield[]) {
  const shore = trainingShore(east);
  const coastalLowland = 12 + 18 * hills(east, north);
  let lowland = coastalLowland;
  for (const field of airfields) {
    const [fieldEast, fieldNorth] = field.runways[0].centre;
    const distance = Math.hypot(east - fieldEast, north - fieldNorth);
    const weight = 1 - smooth(2600, 4400, distance);
    lowland += (field.elevation - lowland) * weight;
  }
  const coast = smooth(shore - 750, shore + 650, north);
  const height = lowland + (-4 - lowland) * coast;
  const blend = smooth(mappedNorth, mappedNorth + 5500, north);
  return hillsHeight + (height - hillsHeight) * blend;
}

export interface MappedBox { west: number; south: number; east: number; north: number }

/**
 * Height outside the mapped box. `edgeHeight` reads the mapped terrain at a point on (or just inside) the box edge.
 * Returns the edge height exactly at the box, so the ring meets the mapped terrain without a step.
 */
export function outerHeight(x: number, z: number, box: MappedBox, style: OuterTerrainStyle, edgeHeight: (x: number, z: number) => number, airfields: readonly Airfield[] = []): number {
  const inset = 1;
  const ex = Math.min(Math.max(x, box.west + inset), box.east - inset);
  const ez = Math.min(Math.max(z, box.south + inset), box.north - inset);
  const edge = edgeHeight(ex, ez);
  const outside = Math.hypot(x - ex, z - ez);
  const keep = Math.exp(-outside / style.blendMetres);
  // Land carries on as hills; sea (edge at or below sea level) stays open water.
  const landness = Math.min(1, Math.max(0, edge / 25));
  const generated = (style.baseMetres + style.rangeMetres * (hills(x, z) - 0.45)) * landness;
  const height = edge * keep + Math.max(generated, landness > 0 ? 2 : -4) * (1 - keep);
  if (style.trainingCoast && z > box.north) return trainingHeight(x, z, height, box.north, airfields);
  return landness === 0 ? Math.min(height, 0) : height;
}

/** Depth given to every open-sea post, metres. Far enough down that a shore slopes cleanly through the surface. */
const SEABED_METRES = -4;

/**
 * Posts and triangles of the ground from the mapped edge out to OUTER_REACH_METRES past it. It overlaps the mapped
 * area by one cell, well below it, so the mapped chunks cover the join. Open sea has no triangles: a bed only metres
 * down cannot be told apart from the sea surface at a distance, and the two flicker through each other.
 */
export function outerGrid(box: MappedBox, height: (x: number, z: number) => number) {
  const cell = 1_000;
  const west = box.west - OUTER_REACH_METRES, south = box.south - OUTER_REACH_METRES;
  const side = Math.ceil((box.east - box.west + 2 * OUTER_REACH_METRES) / cell) + 1;
  const inner = { west: box.west + cell, south: box.south + cell, east: box.east - cell, north: box.north - cell };
  const heights = new Float32Array(side * side), indices: number[] = [];
  for (let j = 0; j < side; j += 1) for (let i = 0; i < side; i += 1) {
    const x = west + i * cell, z = south + j * cell;
    const inside = x > box.west && x < box.east && z > box.south && z < box.north;
    const h = height(x, z) - (inside ? 60 : 0);
    heights[j * side + i] = h > 0 ? h : SEABED_METRES;
  }
  for (let j = 0; j < side - 1; j += 1) for (let i = 0; i < side - 1; i += 1) {
    const x0 = west + i * cell, z0 = south + j * cell;
    if (x0 >= inner.west && x0 + cell <= inner.east && z0 >= inner.south && z0 + cell <= inner.north) continue;
    const a = j * side + i;
    for (const triangle of [[a, a + 1, a + side], [a + 1, a + side + 1, a + side]])
      if (triangle.some(post => heights[post] > 0)) indices.push(...triangle);
  }
  return { cell, west, south, side, heights, indices };
}
