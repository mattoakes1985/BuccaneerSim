/** Shape and tint of the detailed sight's combining glass, as plain vertex data in model metres. */

type Point = readonly number[];

/** Fitted by eye to the bright cut edge in the museum cockpit photograph, not a measured thickness. */
export const SIGHT_GLASS_THICKNESS = .010;
/**
 * Ground bevel on the far side. Without it the cut corners lie edge-on to the eye and break into dots.
 * On the pilot's side it would cancel the perspective of the upright sides and hide them instead.
 */
export const SIGHT_GLASS_BEVEL = .0012;
/** Vertex tints multiply the material, so one mesh carries both the clear faces and the denser cut edge. */
const FACE_TINT = [.44, .66, .61, .13];
const EDGE_TINT = [.30, .78, .58, 1];
/** Shared by faces and edge: faces end up at .065, as clear as before the edge was added. */
export const SIGHT_GLASS_ALPHA = .5;

/**
 * A slab around a flat convex outline. Every face has its own vertices: normals shared round the rim
 * would shade the edge like the faces and hide it. Faces are listed far to near, so they blend in that
 * order from the pilot's side. `towardPilot` is the outline's unit normal on the pilot's side.
 */
export function sightGlassSlab(outline: readonly Point[], towardPilot: Point, thickness = SIGHT_GLASS_THICKNESS):
  { positions: number[]; normals: number[]; colors: number[]; indices: number[] } {
  const positions: number[] = [], normals: number[] = [], colors: number[] = [], indices: number[] = [];
  const add = (points: readonly Point[], normal: Point, tint: readonly number[]): void => {
    const first = positions.length / 3;
    for (const p of points) { positions.push(...p); normals.push(...normal); colors.push(...tint); }
    for (let i = 1; i < points.length - 1; i += 1) indices.push(first, first + i, first + i + 1);
  };
  const [nx, ny, nz] = towardPilot, count = outline.length;
  const outward = outline.map((p, i) => {
    const [dx, dy, dz] = outline[(i + 1) % count].map((v, axis) => v - p[axis]);
    const length = Math.hypot(dx, dy, dz);
    return [(dy * nz - dz * ny) / length, (dz * nx - dx * nz) / length, (dx * ny - dy * nx) / length];
  });
  const near = outline.map(p => p.map((v, axis) => v + towardPilot[axis] * thickness / 2));
  const far = outline.map((p, i) => {
    const a = outward[(i + count - 1) % count], b = outward[i];
    const inset = SIGHT_GLASS_BEVEL / (1 + a[0] * b[0] + a[1] * b[1] + a[2] * b[2]);
    return p.map((v, axis) => v - towardPilot[axis] * thickness / 2 - (a[axis] + b[axis]) * inset);
  });
  add([...far].reverse(), towardPilot.map(v => -v), FACE_TINT);
  const slope = Math.hypot(thickness, SIGHT_GLASS_BEVEL);
  for (let i = 0; i < count; i += 1) {
    const j = (i + 1) % count;
    add([near[i], far[i], far[j], near[j]],
      outward[i].map((v, axis) => (v * thickness - towardPilot[axis] * SIGHT_GLASS_BEVEL) / slope), EDGE_TINT);
  }
  add(near, towardPilot, FACE_TINT);
  return { positions, normals, colors, indices };
}
