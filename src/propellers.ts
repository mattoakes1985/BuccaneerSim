/** Spins the propellers of any model whose nodes are named prop_front_* and prop_rear_*, with the shaft along the node's z. */
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector.js";
import { CreateDisc } from "@babylonjs/core/Meshes/Builders/discBuilder.js";
import type { Material } from "@babylonjs/core/Materials/material.js";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh.js";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode.js";
import type { Scene } from "@babylonjs/core/scene.js";

const SHAFT = new Vector3(0, 0, 1);
/** About 750 rpm, provisional. */
const RATE = 750 * 2 * Math.PI / 60;
/** Largest turn between two frames. Anything near half the blade spacing would look frozen or backwards on screen. */
const MAX_STEP = 20 * Math.PI / 180;

/** Returns a function to call once per frame, or undefined when the model has no propellers. Seconds are display time: the simulation never reads the angle. */
export function createPropellers(body: TransformNode, scene: Scene, blur: () => Material): ((seconds: number) => void) | undefined {
  const nodes = body.getChildTransformNodes();
  // Cloning prefixes each part with its parent's name.
  const props = nodes.flatMap(node => {
    const row = /(?:^|\.)prop_(front|rear)_\w+$/.exec(node.name)?.[1];
    return row ? [{ node, row, hand: row === "front" ? 1 : -1 }] : [];
  });
  if (!props.length) return undefined;
  // The Bear model carries its own blur discs.
  if (!nodes.some(node => node.name.includes("prop-disc"))) for (const { node, row } of props) {
    if (row !== "front") continue;
    const { minimum: a, maximum: b } = (node as AbstractMesh).getBoundingInfo();
    const radius = Math.max(-a.x, -a.y, b.x, b.y);
    const disc = CreateDisc(node.name + "-blur", { radius, tessellation: 48 }, scene);
    disc.material = blur();
    disc.isPickable = false;
    disc.parent = node;
  }
  let angle = 0, last: number | undefined;
  return seconds => {
    angle = (angle + Math.min(MAX_STEP, Math.max(0, seconds - (last ?? seconds)) * RATE)) % (2 * Math.PI);
    last = seconds;
    for (const { node, hand } of props) node.rotationQuaternion = Quaternion.RotationAxis(SHAFT, hand * angle);
  };
}
