import { readFile } from "node:fs/promises";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader.js";
import "@babylonjs/loaders/glTF/index.js";
import assert from "node:assert/strict";
import test from "node:test";
import { Ray } from "@babylonjs/core/Culling/ray.js";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine.js";
import { Vector3 } from "@babylonjs/core/Maths/math.vector.js";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode.js";
import { Scene } from "@babylonjs/core/scene.js";
import { mountPhantomCockpitModel, PHANTOM_RADAR_BAY } from "./phantomCockpitModel.ts";
import { reflectorOutline, SIGHT_CRADLE } from "./phantomWindscreen.ts";

test("the front station encloses the pilot and leaves the sightline and radar volume clear", async () => {
  const engine = new NullEngine();
  try {
    const scene = new Scene(engine);
    const station = new TransformNode("station", scene);
    const load = async (file: string) => LoadAssetContainerAsync(
      await readFile(new URL(`../public/cockpit/${file}`, import.meta.url)), scene, {
        pluginExtension: ".glb",
        pluginOptions: { gltf: { skipMaterials: true } },
      },
    );
    const model = mountPhantomCockpitModel(station, await load("phantom-front-cabin.glb"));
    const panel = await load("phantom-main-panel.glb");
    panel.addAllToScene();
    for (const node of panel.rootNodes) node.parent = station;
    const meshes = new Set([...model.meshes, ...panel.meshes]);
    for (const mesh of meshes) mesh.computeWorldMatrix(true);
    const [x, y, z] = PHANTOM_RADAR_BAY.center;
    assert.deepEqual(model.radarMount.position.asArray(), [x, y, z]);
    assert.equal(model.radarMount.getChildren().length, 0);
    const nearest = (origin: Vector3, direction: Vector3, length: number): number => {
      const ray = new Ray(origin, direction.normalize(), length);
      const hit = scene.pickWithRay(ray, mesh => meshes.has(mesh));
      return hit?.hit ? hit.distance : Infinity;
    };
    const spread = PHANTOM_RADAR_BAY.diameter * .495;
    const rays = [[0, 0], ...Array.from({ length: 24 }, (_, i) => {
      const angle = i * Math.PI / 12;
      return [spread * Math.cos(angle), spread * Math.sin(angle)];
    })];
    for (const [dx, dy] of rays) {
      const distance = nearest(new Vector3(x + dx, y + dy, z - .1), Vector3.Forward(), .3);
      assert.ok(Number.isFinite(distance), "recess has a backing plate");
      assert.ok(distance >= .1 + PHANTOM_RADAR_BAY.depth - 1e-5, "nothing occupies the radar mount volume");
    }

    for (const [x, y, z] of reflectorOutline().slice(0, 2)) {
      const distance = nearest(new Vector3(x, y + .060, z), Vector3.Down(), .08);
      assert.ok(distance < .060, "each bottom corner of the reflector is seated in a physical bracket");
    }
    assert.ok(nearest(new Vector3(0, SIGHT_CRADLE.y + .060, SIGHT_CRADLE.z), Vector3.Down(), .08) < .060,
      "the reflector base is supported between the brackets");

    // A level centreline looks through the windscreen. The downward
    // side and aft rays meet the sill liners and the pressure bulkhead.
    const eye = new Vector3(0, 2.96, 6.06);
    assert.equal(nearest(eye, Vector3.Forward(), 2), Infinity, "clear forward sightline");
    // Shell coverage across footwell, floor and sidewalls for all downward
    // viewing azimuths. The old open seams let rays escape around the pedals.
    for (const pitch of [.67, 1.1, 1.5]) {
      for (let i = 0; i < 72; i++) {
        const yaw = i * Math.PI / 36;
        const direction = new Vector3(Math.sin(yaw), -pitch, Math.cos(yaw));
        assert.ok(nearest(eye, direction, 2) < 2, `opaque tub at yaw ${i * 5}°, slope ${pitch}`);
      }
    }
    for (const side of [-1, 1]) {
      assert.ok(nearest(eye, new Vector3(side, -.65, 0), .85) < .7, "sill and sidewall close the cabin");
      assert.ok(nearest(new Vector3(side * .28, 2.84, 6.06), new Vector3(0, -.11, -1), 1.4) < 1.1,
        "aft bulkhead closes the foot of the canopy");
    }
  } finally {
    engine.dispose();
  }
});
