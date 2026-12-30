import assert from "node:assert/strict";
import test from "node:test";
import { Curve3 } from "@babylonjs/core/Maths/math.path.js";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector.js";
import { CASE, TOP_MOUNTS, coamingCase, coamingEdge, windscreenWing } from "./shroud.ts";
import { WINDSCREEN_PROFILE } from "./windscreenProfile.ts";

const names = ["asi", "radar", "timer", "psi"] as const;
const spline = (points: readonly (readonly number[])[]) =>
  Curve3.CreateCatmullRomSpline(points.map(p => Vector3.FromArray([...p])), 6, false).getPoints();

/** Distance outboard to the side glass at a point's height and depth: positive while the point is inside. */
function clearance(point: Vector3): number {
  const side = point.x < -0.033 ? -1 : 1, seam = WINDSCREEN_PROFILE[side < 0 ? 0 : 1];
  const outer = spline(windscreenWing(side, seam[seam.length - 1])), inner = spline(seam);
  let best = Infinity, glass = 0;
  for (let i = 0; i < Math.min(outer.length, inner.length) - 1; i++) for (let f = 0; f < 1; f += .25) for (let t = 0; t <= 1; t += .01) {
    const at = Vector3.Lerp(Vector3.Lerp(outer[i], outer[i + 1], f), Vector3.Lerp(inner[i], inner[i + 1], f), t);
    const miss = Math.hypot(at.y - point.y, at.z - point.z);
    if (miss < best) { best = miss; glass = at.x; }
  }
  // Points abaft the glass are inside the canopy bow, which starts where the glass ends.
  return side * (glass - point.x);
}
const corners = (name: typeof names[number]): Vector3[] => {
  const c = coamingCase(name), turn = Matrix.RotationYawPitchRoll(c.yaw, CASE.pitch, c.tilt);
  return [-1, 1].flatMap(w => [-1, 1].flatMap(h => [c.back, CASE.rim].map(z =>
    Vector3.TransformCoordinates(new Vector3(w * c.halfW, h * c.halfH, z), turn).addInPlaceFromFloats(c.x, c.y, c.z))));
};

test("every coaming case stands wholly inside the windscreen", () => {
  for (const name of names) for (const corner of corners(name)) {
    const gap = clearance(corner);
    assert.ok(gap > .004, `${name} corner ${corner.asArray().map(v => v.toFixed(3))} is ${(gap * 1000).toFixed(0)} mm inside the glass`);
  }
});

test("every coaming dial is clear of the coaming from the resting eye", () => {
  for (const name of names) {
    const box = coamingCase(name);
    for (const [key, along] of Object.entries(box.dials)) {
      const r = TOP_MOUNTS[key as keyof typeof TOP_MOUNTS].r + .0025;
      const x = box.x + along! * Math.cos(box.tilt), y = box.y + along! * Math.sin(box.tilt);
      for (let a = 0; a < 2 * Math.PI; a += .1) {
        const px = x + Math.cos(a) * r;
        assert.ok(y + Math.sin(a) * r > coamingEdge(px, box.z + CASE.face), `${key} is cut by the coaming at ${px.toFixed(3)}`);
      }
    }
  }
});

test("neighbouring coaming cases do not touch", () => {
  const span = (["asi", "placard", "radar", "timer", "psi"] as const).map(name => {
    const c = coamingCase(name), foot = c.x + Math.sin(c.tilt) * c.halfH, half = Math.cos(c.tilt) * c.halfW;
    return [foot - half, foot + half];
  });
  for (let i = 1; i < span.length; i++) assert.ok(span[i][0] - span[i - 1][1] > .004, span.join(" | "));
});
