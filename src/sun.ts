/**
 * One sun for the whole scene: a Scottish winter sun, low in the south-south-west.
 * Around midday in December it stands about 10 degrees up at 57 N; 16 degrees keeps the
 * glens readable while still throwing long shadows. World axes: x east, y up, z north.
 */
export const SUN_ELEVATION_DEGREES = 16;
export const SUN_AZIMUTH_DEGREES = 200;

const e = SUN_ELEVATION_DEGREES * Math.PI / 180;
const a = SUN_AZIMUTH_DEGREES * Math.PI / 180;
/** Unit vector from the ground towards the sun. */
export const SUN_TOWARD = Object.freeze([Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)] as const);
/** Horizontal distance a shadow reaches per metre of height. */
export const SHADOW_REACH = 1 / Math.tan(e);

/**
 * Light reaching the ground at (x, z) from the sun, 0 (in a hill's shadow) to 1, by marching towards the sun
 * over the height field. Softened near the edge so the shadow line is not stair-stepped.
 */
export function sunlight(height: (x: number, z: number) => number, x: number, z: number, ground: number, maxMetres = 4_000): number {
  const [sx, , sz] = SUN_TOWARD;
  const horizontal = Math.hypot(sx, sz);
  const dx = sx / horizontal, dz = sz / horizontal;
  const rise = Math.tan(e);
  let worst = -Infinity;
  for (let d = 15; d < maxMetres; d *= 1.18) {
    const over = height(x + dx * d, z + dz * d) - (ground + d * rise);
    // Angle-like measure: how far above the sun ray the terrain stands, relative to distance.
    worst = Math.max(worst, over / d);
    if (worst > 0.05) break;
  }
  return 1 - Math.max(0, Math.min(1, (worst + 0.01) / 0.04));
}
