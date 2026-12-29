import assert from "node:assert/strict";
import test from "node:test";
import { createReckoning, placeBelow, pressWatch, reckon, takeFix, watchSeconds, type Reckoning } from "./deadReckoning.ts";

const NM = 1852;
/** A dog-leg at 200 m/s. Returns the error and the allowance as it goes. */
function fly(seed: number, seconds: number, step = 1 / 30) {
  const truth = { north: 0, east: 0 }, r = createReckoning(truth, 0, seed), log: { error: number; doubt: number; flown: number }[] = [];
  for (let i = 1; i * step <= seconds; i++) {
    const heading = Math.floor(i * step / 200) * 1.3, north = Math.cos(heading) * 200 * step, east = Math.sin(heading) * 200 * step;
    truth.north += north; truth.east += east;
    reckon(r, north, east, i * step);
    log.push({ error: Math.hypot(r.north - truth.north, r.east - truth.east), doubt: r.doubt, flown: 200 * i * step });
  }
  return { r, truth, log };
}

test("the estimate drifts by a noticeable but usable amount, nearly always inside the navigator's own allowance", () => {
  const worst: number[] = [];
  let inside = 0, all = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const { log } = fly(seed, 900, 0.1);
    for (const l of log) { all++; inside += Number(l.error <= l.doubt); assert.ok(l.error <= l.doubt * 1.5, `seed ${seed}: ${l.error} m out after ${l.flown} m`); }
    worst.push(Math.max(...log.map(l => l.error)) / NM);
  }
  assert.ok(inside / all > 0.95, `inside ${inside / all}`);
  worst.sort((a, b) => a - b);
  assert.ok(worst[15] > 0.5 && worst[29] < 4, worst.map(w => w.toFixed(2)).join());
});

test("the same flight drifts the same way whatever the frame rate", () => {
  const a = fly(3, 600, 1 / 60).r, b = fly(3, 600, 1 / 10).r;
  assert.ok(Math.hypot(a.north - b.north, a.east - b.east) < 100);
});

test("a fix moves the estimate, restores confidence and leaves later errors to build again", () => {
  const { r, truth } = fly(5, 900, 0.1), error = Math.hypot(r.north - truth.north, r.east - truth.east) / NM;
  assert.ok(Math.abs(takeFix(r, truth, 900, "onTop") - error) < 1e-9);
  assert.deepEqual([r.north, r.east, r.fix.time, r.fix.kind], [truth.north, truth.east, 900, "onTop"]);
  const doubt = r.doubt;
  reckon(r, 10_000, 0, 950);
  assert.ok(r.doubt > doubt && r.north !== truth.north + 10_000);
});

test("on top means the point being steered for when it is within reach, or else the nearest place", () => {
  const r: Reckoning = createReckoning({ north: 0, east: 0 }, 0, 1);
  const places = [{ id: "a", north: 1000, east: 0 }, { id: "b", north: 0, east: 2500 }, { id: "far", north: 30_000, east: 0 }];
  assert.equal(placeBelow(r, places)?.id, "a");
  assert.equal(placeBelow(r, places, "b")?.id, "b");
  assert.equal(placeBelow(r, places, "far")?.id, "a");
  assert.equal(placeBelow(r, [places[2]]), undefined);
});

test("one button starts, stops and clears the watch", () => {
  let w = pressWatch({}, 100);
  assert.equal(watchSeconds(w, 160), 60);
  w = pressWatch(w, 190);
  assert.equal(watchSeconds(w, 500), 90);
  w = pressWatch(w, 500);
  assert.equal(watchSeconds(w, 501), undefined);
});
