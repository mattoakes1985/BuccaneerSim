import assert from "node:assert/strict";
import test from "node:test";
import { addCreviceDirt, addMottle, bodyLuma, normaliseToPaint, valueNoise } from "./weather.ts";

// Characterisation tests for the paint-ageing maths; whether it looks right is for the user to judge.
const fill = (w: number, h: number, r: number, g: number, b: number): Uint8ClampedArray => {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i += 1) d.set([r, g, b, 255], i * 4);
  return d;
};
const mean = (d: Uint8ClampedArray): number => { let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2]; return s / (d.length / 4) / 3; };

test("two textures of different brightness end with the same body colour", () => {
  const light = fill(32, 32, 200, 205, 210), dark = fill(32, 32, 90, 85, 80);
  normaliseToPaint(light, { r: 68, g: 75, b: 90 }); normaliseToPaint(dark, { r: 68, g: 75, b: 90 });
  for (const d of [light, dark]) { assert.ok(Math.abs(d[0] - 68) <= 2 && Math.abs(d[1] - 75) <= 2 && Math.abs(d[2] - 90) <= 2); }
});

test("strongly coloured print and near-black print survive normalising", () => {
  const d = fill(16, 16, 200, 200, 205);
  d.set([240, 190, 20, 255], 0); d.set([8, 8, 8, 255], 4);
  normaliseToPaint(d, { r: 68, g: 75, b: 90 });
  assert.ok(d[0] > 150 && d[2] < 60, "yellow stays yellow");
  assert.ok(d[4] < 20, "black stays black");
});

test("body brightness ignores transparent and extreme pixels", () => {
  const d = fill(8, 8, 100, 100, 100); d.set([255, 255, 255, 255], 0); d.set([0, 0, 0, 0], 4);
  assert.equal(bodyLuma(d), 100);
});

test("crease dirt darkens beside an edge more than on open flat paint", () => {
  const w = 64, h = 64, d = fill(w, h, 120, 120, 120);
  for (let y = 0; y < h; y += 1) for (let x = 32; x < w; x += 1) d.set([40, 40, 40, 255], (y * w + x) * 4);
  addCreviceDirt(d, w, h, 1);
  const near = d[(32 * w + 28) * 4], far = d[(32 * w + 2) * 4];
  assert.ok(near < far - 10, `near ${near} far ${far}`);
});

test("mottling is repeatable, varies the surface, and keeps the average close", () => {
  const a = fill(96, 96, 100, 100, 100), b = fill(96, 96, 100, 100, 100);
  addMottle(a, 96, 96, 5, 0.5); addMottle(b, 96, 96, 5, 0.5);
  assert.deepEqual(a, b);
  const values = new Set<number>(); for (let i = 0; i < a.length; i += 4) values.add(a[i]);
  assert.ok(values.size > 20);
  assert.ok(Math.abs(mean(a) - 100) < 25);
  assert.ok(valueNoise(3, 4, 10, 10, 1) >= 0 && valueNoise(3, 4, 10, 10, 1) <= 1);
});
