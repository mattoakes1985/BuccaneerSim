/** Front station in the player model's metres, +X starboard, +Y up, +Z forward. */
import type { AssetContainer } from "@babylonjs/core/assetContainer.js";
import { Mesh } from "@babylonjs/core/Meshes/mesh.js";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode.js";
import type { CockpitPoint } from "./phantomWindscreen.ts";

export const PHANTOM_PANEL_Z = 6.755;
/** Usable circular opening. Mount origin is on the screen plane, local -Z faces the pilot. */
export const PHANTOM_RADAR_BAY = {
  center: [0, 2.657, PHANTOM_PANEL_Z + .014] as CockpitPoint,
  diameter: .164,
  depth: .095,
} as const;

export function mountPhantomCockpitModel(body: TransformNode, cabin: AssetContainer) {
  const mount = (name: string, position: CockpitPoint) => {
    const node = new TransformNode(name, body.getScene());
    node.parent = body;
    node.position.copyFromFloats(...position);
    return node;
  };

  cabin.addAllToScene();
  for (const node of cabin.rootNodes) node.parent = body;
  const meshes = cabin.meshes.filter((mesh): mesh is Mesh => mesh instanceof Mesh && mesh.getTotalVertices() > 0);
  const control = (name: string, pivot: CockpitPoint) => {
    const mesh = meshes.find(part => part.name === name);
    if (!mesh) throw new Error(`Missing Phantom cockpit mesh: ${name}`);
    const node = mount(`phantom-${name}`, pivot);
    // Keep the authored pose while moving under a pilot-space pivot. The
    // importer supplies a handedness conversion on the GLB root.
    mesh.setParent(node, true, true);
    return node;
  };

  return {
    meshes,
    radarMount: mount("phantom-radar-mount", PHANTOM_RADAR_BAY.center),
    stick: control("control-stick", [0, 2.037, 6.347]),
    throttles: [
      control("port-throttle", [-.331, 2.306, 6.179]),
      control("starboard-throttle", [-.278, 2.306, 6.179]),
    ],
  };
}
