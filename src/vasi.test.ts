import assert from "node:assert/strict";
import test from "node:test";
import { VASI_BARS, vasiIsWhite } from "./vasi.ts";

test("VASI shows red over white on a 3 degree approach, all white high and all red low", () => {
  // Aiming midway between the bars, 255 m in from the threshold.
  const show = (glide: number, range: number): boolean[] => VASI_BARS.map(bar => {
    const toBar = range + bar.fromThreshold;
    return vasiIsWhite(Math.tan(glide * Math.PI / 180) * (range + 255), toBar, bar.degrees);
  });
  assert.deepEqual(show(3, 2_000), [true, false]);
  assert.deepEqual(show(4.5, 2_000), [true, true]);
  assert.deepEqual(show(1.8, 2_000), [false, false]);
});
