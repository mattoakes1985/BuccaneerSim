// Authoritative, deterministic metres. x is east and z is north in Babylon.
// The flight model queries this same surface that the moving terrain tiles sample.
export const TERRAIN_TILE_METRES = 4_000;
export const RUNWAY_HALF_WIDTH_METRES = 14;
export const RUNWAY_START_NORTH = -720;
export const RUNWAY_END_NORTH = 100;
export const RUNWAY_SURFACE_HEIGHT_METRES = 0.25;
const seaLevel = -11.8;

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function terrainHeight(x: number, z: number): number {
  if (Math.abs(x) <= RUNWAY_HALF_WIDTH_METRES + 22 && z >= RUNWAY_START_NORTH && z <= RUNWAY_END_NORTH) return 0;
  const airfieldPeninsula = Math.exp(-((x / 420) ** 2 + ((z + 300) / 720) ** 2));
  const coastalRidge = Math.exp(-(((x + 190) / 360) ** 2 + ((z - 115) / 620) ** 2));
  const recoveryHeadland = Math.exp(-(((x - 260) / 215) ** 2 + ((z - 295) / 300) ** 2));
  const rollingLand = (Math.sin(x * 0.011 + z * 0.004) + Math.cos(z * 0.013 - x * 0.003)) * 2.2 * airfieldPeninsula;
  const local = -11.2 + airfieldPeninsula * 15.8 + coastalRidge * 12.5 + recoveryHeadland * 29 + rollingLand;
  const apron = Math.exp(-((x / 380) ** 2 + ((z + 300) / 820) ** 6));
  const localHeight = local * (1 - apron);

  // Kilometre-scale coastline and inland relief give the fast aircraft somewhere
  // to fly. The local airfield shape blends into this region without an edge.
  const shoreEast = 1_750 + 880 * Math.sin(z / 8_500) + 430 * Math.sin(z / 2_900 + 0.8);
  const coast = (shoreEast - x) * 0.009 - 12;
  const inland = Math.max(0, (shoreEast - x) / 1_000);
  const westernHills = 110 * Math.exp(-(((x + 7_000) / 5_000) ** 2)) * (0.55 + 0.45 * Math.sin(z / 4_000) ** 2);
  const regional = coast + Math.min(80, inland * 5) * (0.55 + 0.45 * Math.sin(x / 3_200 + z / 4_100) ** 2)
    + 5 * Math.sin(x / 1_700) * Math.sin(z / 1_450) + westernHills;
  const blend = smoothstep(900, 2_800, Math.hypot(x, z));
  return localHeight * (1 - blend) + regional * blend;
}

export function worldGroundHeight(x: number, z: number): number {
  const runway = Math.abs(x) <= RUNWAY_HALF_WIDTH_METRES && z >= RUNWAY_START_NORTH && z <= RUNWAY_END_NORTH
    ? RUNWAY_SURFACE_HEIGHT_METRES : Number.NEGATIVE_INFINITY;
  return Math.max(terrainHeight(x, z), runway, seaLevel);
}
