/**
 * What the navigator's chart knows about the ground, free of the DOM so it can be tested. The coast, lochs and heights
 * come from the region's own overview data, so the chart always matches the world being flown over.
 * Contains OS data (c) Crown copyright and database right 2026 (Open Government Licence).
 */
import { OVERVIEW_STRIDE, sampleHeightMetres, sampleIsWater, type TerrainStore } from "./terrain.ts";

/** Distance between sampled points, metres. A multiple of every region's overview spacing. */
export const CHART_CELL = 200;
/** Cells along each side: 140 km. */
export const CHART_CELLS = 700;
const WEST = -70_000, NORTH = 95_000;

/** Corner of the chart in metres, moved to the nearest terrain post so that coastlines are read exactly. */
export function chartCorner({ box }: Pick<TerrainStore, "box">) {
  const snap = (value: number, from: number) => from + Math.round((value - from) / CHART_CELL) * CHART_CELL;
  return { west: snap(WEST, box.west), north: snap(NORTH, box.south) };
}

/** One west-to-east line of points, `row` cells south of the northern edge: height in metres, and 1 for water. */
export function chartRow(store: TerrainStore, row: number): { height: Float32Array; water: Uint8Array } {
  const { box, manifest, overview, overviewSide } = store, corner = chartCorner(store);
  const post = manifest.cellMetres * OVERVIEW_STRIDE, z = corner.north - row * CHART_CELL;
  const height = new Float32Array(CHART_CELLS + 1), water = new Uint8Array(CHART_CELLS + 1);
  for (let i = 0; i <= CHART_CELLS; i++) {
    const x = corner.west + i * CHART_CELL;
    if (x >= box.west && x <= box.east && z >= box.south && z <= box.north) {
      const sample = overview[Math.round((z - box.south) / post) * overviewSide + Math.round((x - box.west) / post)];
      height[i] = Math.max(0, sampleHeightMetres(sample));
      water[i] = Number(sampleIsWater(sample));
    } else {
      height[i] = store.coarseHeight(x, z);
      water[i] = Number(height[i] <= 0);
    }
  }
  return { height, water };
}

/** British National Grid position of the mission origin, the midpoint of Lossiemouth's main runway. */
export const GRID_ORIGIN = { east: 320_350.8, north: 869_302.6 };
export interface Town { name: string; north: number; east: number; major: boolean }
const town = (name: string, east: number, north: number, major = false): Town =>
  ({ name, east: east * 100 - GRID_ORIGIN.east, north: north * 100 - GRID_ORIGIN.north, major });
/** Town centres from their National Grid references, in hundreds of metres. */
export const morayTowns: readonly Town[] = [
  town("Elgin", 3215, 8628, true), town("Forres", 3035, 8588), town("Nairn", 2885, 8565, true), town("Inverness", 2666, 8452, true),
  town("Burghead", 3115, 8688), town("Buckie", 3425, 8655, true), town("Cullen", 3512, 8671), town("Banff", 3688, 8640, true),
  town("Keith", 3430, 8506), town("Huntly", 3530, 8400, true), town("Dufftown", 3323, 8399), town("Rothes", 3278, 8492),
  town("Grantown", 3033, 8278), town("Aviemore", 2895, 8125), town("Cromarty", 2786, 8673), town("Invergordon", 2708, 8686),
  town("Tain", 2780, 8820, true), town("Dornoch", 2797, 8896), town("Golspie", 2832, 8998), town("Dingwall", 2549, 8587, true),
  town("Helmsdale", 3028, 9153, true),
];
