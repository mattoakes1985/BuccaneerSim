import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine.js";
import { Scene } from "@babylonjs/core/scene.js";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader.js";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial.js";
import { Vector3 } from "@babylonjs/core/Maths/math.vector.js";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode.js";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh.js";
import "@babylonjs/loaders/glTF/2.0/index.js";
import { createPropellers } from "./propellers.ts";

const engine = new NullEngine();
const scene = new Scene(engine);
const blur = new StandardMaterial("blur", scene);
test.after(() => { scene.dispose(); engine.dispose(); });

/** Placed the way the game places it: a clone of the shared model under its own body. */
async function place(file: string) {
  const data = readFileSync(new URL(`../public/models/${file}.glb`, import.meta.url));
  const container = await LoadAssetContainerAsync(new Uint8Array(data), scene, { pluginExtension: ".glb" });
  const body = new TransformNode(file, scene);
  for (const root of container.rootNodes) (root as TransformNode).clone(`${root.name}-${file}`, body);
  return { body, props: body.getChildTransformNodes().filter(n => /prop_(front|rear)/.test(n.name)) as AbstractMesh[] };
}
const angle = (node: TransformNode) => 2 * Math.atan2(node.rotationQuaternion!.z, node.rotationQuaternion!.w);

for (const [file, blades, discs] of [["shackleton-mr3", 3, 4], ["bear-d", 4, 0]] as const) {
  test(`${file}: four engines turn two rows in opposite directions about their own shafts`, async () => {
    const { body, props } = await place(file);
    assert.equal(props.length, 8);
    const turn = createPropellers(body, scene, () => blur)!;
    assert.equal(body.getChildMeshes().filter(m => m.name.endsWith("-blur")).length, discs);
    for (const prop of props) {
      // The origin is on the shaft: blades reach equally far each way, and sit in a thin slice along it.
      const p = prop.getVerticesData("position")!;
      const reach = new Array<number>(blades).fill(0);
      let tip = 0, phase = 0;
      for (let i = 0; i < p.length; i += 3) if (Math.hypot(p[i], p[i + 1]) > tip) { tip = Math.hypot(p[i], p[i + 1]); phase = Math.atan2(p[i + 1], p[i]); }
      for (let i = 0; i < p.length; i += 3) {
        const k = Math.round((Math.atan2(p[i + 1], p[i]) - phase) * blades / (2 * Math.PI));
        const blade = (k % blades + blades) % blades;
        reach[blade] = Math.max(reach[blade], Math.hypot(p[i], p[i + 1]));
      }
      assert.ok(Math.max(...reach) - Math.min(...reach) < .03, `${prop.name} ${reach}`);
    }
    turn(0);
    const centres = props.map(p => { p.computeWorldMatrix(true); return p.getAbsolutePosition().clone(); });
    turn(.01);
    props.forEach((prop, i) => {
      const expected = 750 * 2 * Math.PI / 60 * .01 * (prop.name.includes("front") ? 1 : -1);
      assert.ok(Math.abs(angle(prop) - Math.sign(expected) * Math.min(Math.abs(expected), 20 * Math.PI / 180)) < 1e-6);
      prop.computeWorldMatrix(true);
      assert.ok(Vector3.Distance(prop.getAbsolutePosition(), centres[i]) < 1e-6);
    });
    // Slow frames never turn a blade far enough to look like the next one.
    const before = angle(props[0]);
    turn(5);
    assert.ok(Math.abs(angle(props[0]) - before) < Math.PI / blades);
  });
}

// Lowest point without wheels: propeller tips on the Shackleton, open bomb doors on the Nimrod.
for (const [file, clear] of [["shackleton-mr3", .6], ["nimrod-mr2", .15]] as const) {
  test(`${file}: wheels and doors come off as three legs, leaving a clear underside`, async () => {
    const { body } = await place(file);
    const lowest = () => Math.min(...body.getChildMeshes().filter(m => m.isEnabled() && m.getTotalVertices()).map(m => { m.computeWorldMatrix(true); return m.getBoundingInfo().boundingBox.minimumWorld.y; }));
    assert.ok(Math.abs(lowest()) < .01);
    const legs = body.getChildTransformNodes().filter(n => /(?:^|\.)gear_(left|right|nose)$/.test(n.name));
    assert.equal(legs.length, 3);
    for (const leg of legs) leg.setEnabled(false);
    assert.ok(lowest() > clear);
  });
}

test("aircraft without propellers are left alone", async () => {
  assert.equal(createPropellers((await place("nimrod-mr2")).body, scene, () => blur), undefined);
});
