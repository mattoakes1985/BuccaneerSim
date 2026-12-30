import assert from "node:assert/strict";
import test from "node:test";
import { COAMING_FACE_Z, RESTING_EYE, TOP_MOUNTS, coamingCase, coamingEdge } from "./shroud.ts";

const names = ["asi", "placard", "radar", "timer", "psi"] as const;
/** The canopy bow's inner edge beside the pressure gauges, from WINDSCREEN_ARCH and the bow's rear face. */
const BOW = [[.345, 1.002], [.372, .868]].map(([x, y]) => ({ x, y })), BOW_Z = -5.71;

test("every coaming dial is clear of the coaming and the canopy frame from the resting eye", () => {
  for (const name of names) {
    const box = coamingCase(name);
    for (const [key, along] of Object.entries(box.dials)) {
      const r = TOP_MOUNTS[key as keyof typeof TOP_MOUNTS].r + .0025;
      const x = box.x + along! * Math.cos(box.tilt), y = box.y + along! * Math.sin(box.tilt);
      for (let a = 0; a < 2 * Math.PI; a += .1) {
        const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
        assert.ok(py - coamingEdge(px) > .002, `${key} is cut by the coaming at ${px.toFixed(3)}`);
        const k = (RESTING_EYE.z - BOW_Z) / (RESTING_EYE.z - COAMING_FACE_Z);
        const bx = RESTING_EYE.x + (px - RESTING_EYE.x) * k, by = RESTING_EYE.y + (py - RESTING_EYE.y) * k;
        const edge = BOW[0].x + (BOW[1].x - BOW[0].x) * (by - BOW[0].y) / (BOW[1].y - BOW[0].y);
        assert.ok(edge - bx > .03, `${key} is close to the canopy bow`);
      }
    }
  }
});

test("coaming cases do not overlap and the starboard gaps match", () => {
  const span = names.map(name => {
    const c = coamingCase(name), foot = { x: c.x + Math.sin(c.tilt) * c.halfH, half: Math.cos(c.tilt) * c.halfW };
    return [foot.x - foot.half, foot.x + foot.half];
  });
  const gaps = span.slice(1).map(([left], i) => left - span[i][1]);
  for (const gap of gaps) assert.ok(gap > .008, gaps.join());
  assert.ok(Math.abs(gaps[2] - gaps[3]) < .006, gaps.join());
});
