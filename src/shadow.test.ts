import assert from "node:assert/strict";
import test from "node:test";
import { shadowAlpha, triangulate } from "./shadowShape.ts";

test("shadow outline triangulates to its full area", () => {
  const square = [[0, 0], [2, 0], [2, 2], [1, 1], [0, 2]] as const;
  const tris = triangulate(square);
  let area = 0;
  for (let i = 0; i < tris.length; i += 3) {
    const [a, b, c] = [square[tris[i]], square[tris[i + 1]], square[tris[i + 2]]];
    area += ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
  }
  assert.equal(tris.length, 9);
  assert.ok(Math.abs(area - 3) < 1e-9);
});

test("shadow fades out with height", () => {
  assert.ok(shadowAlpha(0) > shadowAlpha(400));
  assert.equal(shadowAlpha(2000), 0);
});
