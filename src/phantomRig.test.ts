import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine.js";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode.js";
import { Scene } from "@babylonjs/core/scene.js";
import { configurationForPhase } from "./aiAircraftConfiguration.ts";
import { bindPhantomRig } from "./phantomRig.ts";

test("the patrol rig binds the shipped joints and sequences the gear doors", () => {
  const asset = readFileSync(new URL("../public/models/phantom-patrol.glb", import.meta.url));
  const document = JSON.parse(asset.toString("utf8", 20, 20 + asset.readUInt32LE(12))) as {
    nodes: { name: string; children?: number[]; mesh?: number }[];
    meshes: { primitives: { material: number }[] }[];
    materials: { name: string; pbrMetallicRoughness?: { baseColorTexture?: { index: number } } }[];
  };
  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    const nodes = document.nodes.map(node => new TransformNode(node.name, scene));
    const joint = (name: string) => {
      const node = nodes.find(node => node.name === name);
      assert.ok(node);
      return node;
    };
    const drive = bindPhantomRig(nodes);
    const neutral = { roll: 0, pitch: 0, yaw: 0, hookDown: false, speedBrake: false, wingsFolded: false };
    const patrol = configurationForPhase("patrol");
    const approach = configurationForPhase("approach");
    const angle = (name: string) => joint(name).rotationQuaternion!.toEulerAngles().length();

    const fold = document.nodes.find(node => node.name === "foldL");
    assert.ok(fold?.children?.some(index => document.nodes[index].name === "tipFlapL"));
    const navyPaint = document.materials.findIndex(material =>
      material.name.includes("XT869") && material.pbrMetallicRoughness?.baseColorTexture);
    assert.ok(navyPaint >= 0);
    for (const name of ["phantom", "foldL", "flapR", "noseDoorL"]) {
      const skin = document.nodes.find(node => node.name === name + "-skin-" + navyPaint);
      assert.notEqual(skin?.mesh, undefined, name);
      assert.equal(document.meshes[skin!.mesh!].primitives[0].material, navyPaint);
    }
    assert.ok(document.nodes.find(node => node.name === "mainGearL")?.children?.every(index =>
      document.nodes[index].mesh !== undefined));

    drive(patrol, neutral, 0);
    const stowed = joint("mainGearL").rotationQuaternion!.clone();
    assert.ok(angle("mainGearL") > 1.5);
    assert.equal(angle("noseDoorL"), 0);
    drive(approach, neutral, .3);
    assert.ok(joint("mainGearL").rotationQuaternion!.equals(stowed));
    assert.ok(angle("noseDoorL") > .5);
    drive(approach, { ...neutral, roll: 1, pitch: .5, yaw: -.4, hookDown: true, speedBrake: true }, 4);
    assert.equal(angle("mainGearL"), 0);
    assert.equal(angle("noseGear"), 0);
    for (const name of ["flapL", "leadingFlapR", "tipFlapL", "aileronL", "spoilerR", "stabilator", "rudder", "hook", "brakeR"]) {
      assert.ok(angle(name) > 0, name);
    }
    assert.equal(angle("spoilerL"), 0);
    drive(patrol, neutral, 4);
    assert.ok(joint("mainGearL").rotationQuaternion!.equals(stowed));
    assert.equal(angle("noseDoorL"), 0);
    assert.equal(angle("hook"), 0);
  } finally {
    engine.dispose();
  }
});
