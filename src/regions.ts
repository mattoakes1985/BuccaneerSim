/**
 * Terrain regions. The default is Moray (OS Terrain 50, runway at the origin). `?region=glens` selects
 * a 40 km block of Perthshire glens at 10 m with Scottish public-sector LiDAR where it exists (see
 * scripts/build-glens.py). Later regions (e.g. the Cairngorms) follow the same recipe: a manifest JSON,
 * a public/terrain-<id>/ directory and one entry below.
 */
import morayManifest from "./terrainManifest.json" with { type: "json" };
import glensManifest from "./terrainManifestGlens.json" with { type: "json" };
import type { TerrainManifest } from "./terrain.ts";

import type { Airfield } from "./airfieldGeometry.ts";
import lossiemouth from "./airfields/lossiemouth.json" with { type: "json" };
import kinloss from "./airfields/kinloss.json" with { type: "json" };

export interface Region {
  id: "moray" | "glens";
  /** Shown on the mission-area chooser. */
  label: string;
  blurb: string;
  manifest: TerrainManifest;
  /** URL directory holding overview.bin and the chunk files. */
  path: string;
  /** Radius, in metres, within which chunks load at full resolution. Scaled to the post spacing. */
  detailRadius: number;
  airfields: Airfield[];
  /** Ground colour comes from satellite tiles (i_<x>_<z>.jpg) instead of the procedural palette. */
  imagery: boolean;
  /** Chunks inside this range get textured middle-ring meshes; beyond it only cheap vertex-coloured ones. */
  middleRadius: number;
  /** Hands-off start in the air: north and east metres from the region origin, heading in radians. */
  airStart: { northMetres: number; eastMetres: number; headingRadians: number; altitudeMetres: number };
  /** Fixed start of the benchmark flight (`?bench=`), above ground. */
  benchStart: { northMetres: number; eastMetres: number; headingRadians: number };
}

const REGIONS: Record<Region["id"], Region> = {
  moray: {
    id: "moray",
    label: "MORAY",
    blurb: "Lossiemouth, Kinloss and the Moray Firth. Coast and farmland, with ships to attack. OS Terrain 50 over 160 km.",
    manifest: morayManifest as TerrainManifest,
    path: "/terrain",
    detailRadius: 9_000,
    airfields: [lossiemouth, kinloss] as Airfield[],
    imagery: true,
    middleRadius: 32_000,
    airStart: { northMetres: 4_500, eastMetres: 6_000, headingRadians: 3 * Math.PI / 2, altitudeMetres: 145 },
    benchStart: { northMetres: -1_700, eastMetres: -3_400, headingRadians: 63 * Math.PI / 180 },
  },
  glens: {
    id: "glens",
    label: "GLENS",
    blurb: "Southern Highland glens and lochs, Perthshire and the Trossachs. 10 m terrain, LiDAR in places. Air start, no airfield.",
    manifest: glensManifest as unknown as TerrainManifest,
    path: "/terrain-glens",
    detailRadius: 3_600,
    airfields: [],
    imagery: true,
    middleRadius: 14_000,
    // A glen floor about 360 m up with 180 m walls inside 900 m (found by scanning the built terrain).
    airStart: { northMetres: 4_338, eastMetres: -153, headingRadians: 2.5, altitudeMetres: 640 },
    benchStart: { northMetres: 4_338, eastMetres: -153, headingRadians: 2.5 },
  },
};

/** Areas listed on the chooser but not built yet. */
export const PLANNED_REGIONS = [{ label: "CAIRNGORMS", blurb: "Planned." }] as const;
export const REGION_LIST: readonly Region[] = Object.values(REGIONS);

const requested = typeof location === "undefined" ? "" : new URLSearchParams(location.search).get("region");
export const region: Region = REGIONS[requested === "glens" ? "glens" : "moray"];
