/**
 * Terrain regions. The default is Moray (OS Terrain 50, runway at the origin). `?region=glens` selects
 * a 40 km block of Perthshire glens at 10 m with Scottish public-sector LiDAR where it exists (see
 * scripts/build-glens.py). Later regions (e.g. the Cairngorms) follow the same recipe: a manifest JSON,
 * a public/terrain-<id>/ directory and one entry below.
 */
import morayManifest from "./terrainManifest.json" with { type: "json" };
import glensManifest from "./terrainManifestGlens.json" with { type: "json" };
import type { TerrainManifest } from "./terrain.ts";

export interface Region {
  id: "moray" | "glens";
  manifest: TerrainManifest;
  /** URL directory holding overview.bin and the chunk files. */
  path: string;
  /** Radius, in metres, within which chunks load at full resolution. Scaled to the post spacing. */
  detailRadius: number;
  hasAirfield: boolean;
  /** Hands-off start in the air: north and east metres from the region origin, heading in radians. */
  airStart: { northMetres: number; eastMetres: number; headingRadians: number; altitudeMetres: number };
  /** Fixed start of the benchmark flight (`?bench=`), above ground. */
  benchStart: { northMetres: number; eastMetres: number; headingRadians: number };
}

const REGIONS: Record<Region["id"], Region> = {
  moray: {
    id: "moray",
    manifest: morayManifest as TerrainManifest,
    path: "/terrain",
    detailRadius: 9_000,
    hasAirfield: true,
    airStart: { northMetres: 4_500, eastMetres: 6_000, headingRadians: 3 * Math.PI / 2, altitudeMetres: 145 },
    benchStart: { northMetres: -1_700, eastMetres: -3_400, headingRadians: 63 * Math.PI / 180 },
  },
  glens: {
    id: "glens",
    manifest: glensManifest as unknown as TerrainManifest,
    path: "/terrain-glens",
    detailRadius: 3_600,
    hasAirfield: false,
    // A glen floor about 360 m up with 180 m walls inside 900 m (found by scanning the built terrain).
    airStart: { northMetres: 4_338, eastMetres: -153, headingRadians: 2.5, altitudeMetres: 640 },
    benchStart: { northMetres: 4_338, eastMetres: -153, headingRadians: 2.5 },
  },
};

const requested = typeof location === "undefined" ? "" : new URLSearchParams(location.search).get("region");
export const region: Region = REGIONS[requested === "glens" ? "glens" : "moray"];
