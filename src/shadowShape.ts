// Top-view outline of the shipped airframe model (buccaneer-rigged.glb as mounted in main.ts), in the
// aircraft node's frame: [x, z] metres, nose towards +z. Traced from the model's triangles, simplified to 6 cm.
export const OUTLINE: ReadonlyArray<readonly [number, number]> = [
  [0.22, 8.3], [0.1, 8.3], [-0.24, 7.46], [-0.38, 6.84], [-0.76, 3.62], [-1.5, 3.64],
  [-1.56, 3.56], [-1.78, 1.3], [-2.9, 0.22], [-3.96, -0.54], [-5.0, -1.14], [-5.04, -0.64],
  [-5.18, -0.64], [-5.28, -1.3], [-6.72, -2.1], [-7.12, -4.6], [-6.84, -4.58], [-2.2, -3.14],
  [-2.02, -3.2], [-1.88, -4.38], [-1.4, -4.46], [-1.3, -4.58], [-1.3, -5.44], [-0.98, -7.08],
  [-2.6, -7.92], [-2.62, -8.98], [-0.86, -8.84], [-0.82, -9.86], [-0.56, -10.76], [-0.44, -10.76],
  [-0.26, -10.38], [0.0, -8.86], [1.74, -9.12], [1.76, -8.06], [0.22, -7.12], [0.66, -5.5],
  [0.72, -4.66], [0.9, -4.52], [1.32, -4.5], [1.56, -3.34], [1.7, -3.28], [6.52, -5.08],
  [6.3, -2.56], [4.86, -1.62], [4.86, -0.96], [4.74, -0.96], [4.68, -1.5], [2.78, -0.08],
  [2.14, 0.52], [1.62, 1.18], [1.56, 3.46], [1.5, 3.54], [0.78, 3.56], [0.6, 6.82],
];

/** Ear-clipping triangulation of a simple counter-clockwise polygon. */
export function triangulate(points: ReadonlyArray<readonly [number, number]>): number[] {
  const left = points.map((_, i) => i);
  const out: number[] = [];
  const cross = (o: readonly [number, number], a: readonly [number, number], b: readonly [number, number]): number =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  let guard = 0;
  while (left.length > 3 && guard++ < 10_000) {
    for (let k = 0; k < left.length; k += 1) {
      const [ia, ib, ic] = [left[(k + left.length - 1) % left.length], left[k], left[(k + 1) % left.length]];
      const [a, b, c] = [points[ia], points[ib], points[ic]];
      if (cross(a, b, c) <= 0) continue;
      const inside = left.some(i => i !== ia && i !== ib && i !== ic
        && cross(a, b, points[i]) >= 0 && cross(b, c, points[i]) >= 0 && cross(c, a, points[i]) >= 0);
      if (inside) continue;
      out.push(ia, ib, ic);
      left.splice(k, 1);
      break;
    }
  }
  if (left.length === 3) out.push(...left);
  return out;
}
export const SHADOW_FADE_METRES = 350;

/** Opacity of the shadow for the aircraft's height above the ground beneath its shadow. */
export function shadowAlpha(heightMetres: number): number {
  return 0.75 * Math.max(0, Math.min(1, 1 - heightMetres / SHADOW_FADE_METRES));
}

/** Rise over run beyond which two ground samples are on different surfaces, such as a deck and the sea below it. */
const EDGE_SLOPE = 1.2;

/** Slope of the ground at a point, from samples `reach` metres either side. A side across a sheer edge is ignored. */
export function groundSlope(before: number, here: number, after: number, reach: number): number {
  const sides = [(here - before) / reach, (after - here) / reach].filter(slope => Math.abs(slope) <= EDGE_SLOPE);
  return sides.length ? sides.reduce((sum, slope) => sum + slope, 0) / sides.length : 0;
}
