import test from "node:test";
import assert from "node:assert/strict";
import { renderDensity } from "./framePacing.ts";

test("normal desktop sizes keep native detail and WebGL2 never gains extra pixels", () => {
  for (const weather of ["mist", "broken", "clear"] as const) {
    assert.equal(renderDensity(2560, 1440, 1, false, true, weather), 1);
    assert.equal(renderDensity(1920, 1080, 2, false, false, weather), 1);
  }
});

test("high-density cloudy views have a bounded pixel count regardless of aspect", () => {
  for (const [w,h] of [[1920,1080], [5120,1440], [2160,3840]]) {
    for (const weather of ["mist", "broken"] as const) {
      const ratio = renderDensity(w, h, 2, false, true, weather);
      const pixels = Math.round(w * h * ratio ** 2);
      assert.equal(pixels, weather === "mist" ? 2880 * 1620 : 3200 * 1800);
    }
    assert.equal(renderDensity(w, h, 2, false, true, "clear"), 2);
  }
});

test("phone rotation preserves density and Clear restores the original phone cap", () => {
  for (const gpu of [true, false]) {
    assert.equal(renderDensity(844, 390, 3, true, gpu, "mist"), 1.25);
    assert.equal(renderDensity(390, 844, 3, true, gpu, "mist"), 1.25);
    assert.equal(renderDensity(844, 390, 3, true, gpu, "clear"), 1.5);
    assert.equal(renderDensity(0, 0, 1, true, gpu, "broken"), 1);
  }
});
