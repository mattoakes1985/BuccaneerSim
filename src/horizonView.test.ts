import test from "node:test";
import assert from "node:assert/strict";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector.js";
import { CreateDiscVertexData } from "@babylonjs/core/Meshes/Builders/discBuilder.js";
import { horizonView } from "./horizonView.ts";

const DEG = Math.PI / 180;

/** What the pilot sees: each rim point of the real dial disc, where it is on screen (x right, y up) and the pitch printed there. */
function dial(pitch: number, roll: number) {
  const view = horizonView(pitch * DEG, roll * DEG);
  const disc = CreateDiscVertexData({ radius: 1, tessellation: 360 });
  const turn = Matrix.RotationYawPitchRoll(Math.PI, 0, view.rotationZ); // as dials.ts turns the face
  return Array.from({ length: disc.positions!.length / 3 }, (_, i) => {
    const at = Vector3.TransformCoordinates(Vector3.FromArray(disc.positions as number[], i * 3), turn);
    const canvasFromTop = 1 - (disc.uvs![i * 2 + 1]! * view.vScale + view.vOffset);
    return { x: at.x, y: at.y, pitch: (0.5 - canvasFromTop) * 180 };
  });
}

for (const [name, pitch, roll] of [["level", 0, 0], ["climb", 15, 0], ["dive", -15, 0], ["right bank", 0, 30], ["left bank", 0, -30]] as const) {
  test(`artificial horizon, ${name}: sky up, and the horizon where the pilot would see it`, () => {
    const points = dial(pitch, roll);
    const centre = points[0]!;
    assert.ok(Math.abs(centre.pitch - pitch) < 0.01, "the aircraft symbol reads the current pitch");
    const highest = points.reduce((a, b) => (b.pitch > a.pitch ? b : a));
    // Banking right tips the real horizon anticlockwise, so the sky leans to the left.
    assert.ok(Math.hypot(highest.x + Math.sin(roll * DEG), highest.y - Math.cos(roll * DEG)) < 0.02, `sky points to ${highest.x}, ${highest.y}`);
    assert.ok(highest.pitch > pitch);
  });
}
