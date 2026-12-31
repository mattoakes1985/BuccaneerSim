import assert from "node:assert/strict";
import test from "node:test";
import { Ray } from "@babylonjs/core/Culling/ray.js";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine.js";
import { Vector3 } from "@babylonjs/core/Maths/math.vector.js";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode.js";
import { Scene } from "@babylonjs/core/scene.js";
import { buildPhantomCockpitModel, PHANTOM_RADAR_BAY } from "./phantomCockpitModel.ts";

test("the front station leaves the radar's mounting volume clear", () => {
  const engine = new NullEngine();
  try {
    const scene = new Scene(engine);
    const model = buildPhantomCockpitModel(scene, new TransformNode("station", scene));
    const [x, y, z] = PHANTOM_RADAR_BAY.center;
    assert.deepEqual(model.radarMount.position.asArray(), [x, y, z]);
    assert.equal(model.radarMount.getChildren().length, 0);
    const spread = PHANTOM_RADAR_BAY.diameter * .42;
    for (const [dx, dy] of [[0, 0], [spread, 0], [-spread, 0], [0, spread], [0, -spread]]) {
      const ray = new Ray(new Vector3(x + dx, y + dy, z - .1), Vector3.Forward(), .3);
      const intersections = model.meshes.map(mesh => {
        mesh.computeWorldMatrix(true);
        return mesh.intersects(ray);
      }).filter(hit => hit.hit);
      assert.ok(intersections.length, "recess has a backing plate");
      assert.ok(Math.min(...intersections.map(hit => hit.distance)) >= .1 + PHANTOM_RADAR_BAY.depth - 1e-5,
        "nothing occupies the radar mount volume");
    }
  } finally {
    engine.dispose();
  }
});
