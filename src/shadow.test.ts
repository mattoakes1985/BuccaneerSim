import assert from "node:assert/strict";
import test from "node:test";
import { ARK_STAND } from "./arkBuccaneer.ts";
import { CARRIER_ROUTE, carrierPose, DECK, deckPoint, overDeck } from "./carrier.ts";
import { groundSlope, shadowAlpha, triangulate } from "./shadowShape.ts";
import { SUN_TOWARD } from "./sun.ts";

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
  assert.ok(shadowAlpha(0) > shadowAlpha(200));
  assert.equal(shadowAlpha(400), 0);
});

test("a shadow follows a hillside but not the drop at a sheer edge", () => {
  assert.equal(groundSlope(10, 12, 16, 8), (16 - 10) / 16);
  assert.equal(groundSlope(0, DECK, DECK, 8), 0);
  assert.equal(groundSlope(DECK, DECK, 0, 8), 0);
  assert.equal(groundSlope(0, DECK, 0, 8), 0);
});

test("a shadow at the edge of Ark Royal's deck stays flat whichever way she is heading", () => {
  const lap = 2 * Math.PI * CARRIER_ROUTE.radiusMetres / CARRIER_ROUTE.speedMps;
  let edges = 0;
  for (let degrees = 0; degrees < 360; degrees += 5) {
    const ship = carrierPose(lap * degrees / 360), stand = deckPoint(ship, ARK_STAND.x, ARK_STAND.z);
    const ground = (x: number, z: number) => overDeck(ship, z, x) ? DECK : 0;
    const down = 2.48 / SUN_TOWARD[1], x = stand.y - SUN_TOWARD[0] * down, z = stand.x - SUN_TOWARD[2] * down, e = 8;
    const here = ground(x, z), sides = [ground(x - e, z), ground(x + e, z), ground(x, z - e), ground(x, z + e)];
    if (sides.some(side => side !== here)) edges += 1;
    assert.equal(groundSlope(sides[0], here, sides[1], e), 0);
    assert.equal(groundSlope(sides[2], here, sides[3], e), 0);
  }
  assert.ok(edges > 0, "some headings put the shadow beside the edge");
});
