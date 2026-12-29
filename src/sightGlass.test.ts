import assert from "node:assert/strict";
import test from "node:test";
import { SIGHT_GLASS_ALPHA, SIGHT_GLASS_BEVEL, SIGHT_GLASS_THICKNESS, sightGlassSlab } from "./sightGlass.ts";

const outline = [[-1, 0, 0], [1, 0, 0], [1, 1, 0], [-1, 1, 0]];
const slab = sightGlassSlab(outline, [0, 0, 1]);
const vertices = Array.from({ length: slab.positions.length / 3 }, (_, i) => ({
  position: slab.positions.slice(i * 3, i * 3 + 3),
  normal: slab.normals.slice(i * 3, i * 3 + 3),
  alpha: slab.colors[i * 4 + 3] * SIGHT_GLASS_ALPHA,
}));
const faces = vertices.filter(v => Math.abs(v.normal[2]) > .99);
const edge = vertices.filter(v => Math.abs(v.normal[2]) <= .99);

test("the sight glass is a closed slab of the stated thickness", () => {
  const depths = vertices.map(v => v.position[2]);
  assert.ok(Math.abs(Math.max(...depths) - Math.min(...depths) - SIGHT_GLASS_THICKNESS) < 1e-12);
  assert.equal(slab.indices.length / 3, 2 * (outline.length - 2) + 2 * outline.length);
  assert.equal(faces.length + edge.length, vertices.length);
});

test("the cut edge has its own outward normals", () => {
  for (const { position: [x, y], normal: [nx, ny] } of edge) assert.ok(x * nx + (y - .5) * ny > 0);
});

test("the bevel turns every edge away from the pilot and only the far face shrinks", () => {
  for (const { normal } of edge) assert.ok(normal[2] < 0 && Math.abs(Math.hypot(...normal) - 1) < 1e-12);
  const right = (side: number): number => Math.max(...faces.filter(v => v.normal[2] * side > 0).map(v => v.position[0]));
  assert.equal(right(1), 1);
  assert.ok(Math.abs(right(-1) - (1 - SIGHT_GLASS_BEVEL)) < 1e-12);
});

test("the edge is far denser than the faces, which stay clear", () => {
  assert.ok(Math.max(...faces.map(v => v.alpha)) <= .066);
  assert.ok(Math.min(...edge.map(v => v.alpha)) >= .4);
});
