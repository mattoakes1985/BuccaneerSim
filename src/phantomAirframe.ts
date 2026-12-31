/**
 * The player's Phantom, seen from outside. Everything that depends on the model file is in this block, so another
 * model can take its place: see docs/phantom.md. Positions are in the file's own metres: ground at 0, nose +Z.
 */
import { loadAsset } from "./assetUrls";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import type { Scene } from "@babylonjs/core/scene";
import type { Rails } from "./fighter";
import { bindPhantomPose, phantomPose } from "./phantomRig";
import type { FlightState } from "./simulation";

/** The computer-flown pair's model: andertan's Phantom, CC BY 4.0, as an FG.1 of 892 NAS. See public/models/CREDITS.md. */
const MODEL_URL = "/models/phantom-patrol.glb";
/** From the model's origin, on the ground 0.75 m ahead of the main wheels, to the aircraft's centre of gravity with the legs loaded. */
const MOUNT = new Vector3(0, -2.2, -0.1);
const at = (x: number, y: number, z: number) => new Vector3(x, y, z).addInPlace(MOUNT);
/** Drop tanks are left off: the fuel figure is for the internal tanks. */
const UNUSED = ["tanks"];
/** Missiles that are part of the model, if it has any. The game hangs rounds of its own, which can be fired. */
const MODEL_MISSILES = ["sidewinders", "sparrows"];
const hang = (x: number, y: number, z: number) => { const p = at(x, y, z); return { x: p.z, y: p.x, z: -p.y }; };
/** Where each missile hangs, in the order they are fired: Sidewinders in pairs under the wings, Sparrows half sunk in the belly. */
export const PHANTOM_RAILS: Rails = {
  sidewinder: [hang(-2.44, 1.25, 2), hang(2.44, 1.25, 2), hang(-1.77, 1.25, 2), hang(1.77, 1.25, 2)],
  sparrow: [hang(-0.5, 1.44, 3.1), hang(0.5, 1.44, 3.1), hang(-0.92, 1.43, -1.35), hang(0.92, 1.43, -1.35)],
};
const NOZZLES = [at(-0.66, 1.9, -4.62), at(0.66, 1.9, -4.62)], NOZZLE_RADIUS = 0.37;
export const PHANTOM_NOZZLES = { port: NOZZLES[0], starboard: NOZZLES[1], aft: new Vector3(0, 0, -1) };
export const PHANTOM_WING_TIPS = [at(-5.88, 2.05, -3.55), at(5.88, 2.05, -3.55)];
/** The pilot's eye in the cockpit's own metres. The cockpit is a model of its own, drawn about this point. */
export const PHANTOM_EYE = new Vector3(0, 2.96, 6.06);
/** The same eye in the exterior, above its front seat. */
export const PHANTOM_EXTERIOR_EYE = new Vector3(0, 2.96, 5.5);
export const PHANTOM_EYE_IN_FLIGHT = PHANTOM_EXTERIOR_EYE.add(MOUNT);
/** Half of the outline from above, tail to nose: distance along and half width. Traced from the model. */
const HALF_OUTLINE = [[-8.4, 0.06], [-8.2, 2.5], [-7.6, 2.56], [-5.4, 0.55], [-4.7, 0.6], [-4.6, 1.08], [-3.4, 1.15], [-3.2, 4.1], [-3.6, 5.88], [-2.1, 5.88], [-0.3, 4.1], [2.4, 1.85], [2.9, 1.36], [4.7, 1.3], [4.8, 0.78], [6, 0.6], [7.8, 0.5], [8.6, 0.32], [9.3, 0.03]];
const flank = HALF_OUTLINE.map(([z, x]) => [x, z + MOUNT.z] as const);
export const PHANTOM_OUTLINE: readonly (readonly [number, number])[] = [...flank, ...flank.map(([x, z]) => [-x, z] as const).reverse()];

export const loadPhantomModel = (scene: Scene): Promise<AssetContainer> => loadAsset(MODEL_URL, url => LoadAssetContainerAsync(url, scene));

export async function loadPhantomAirframe(scene: Scene): Promise<TransformNode> {
  const aircraft = new TransformNode("phantom-exterior", scene), mount = new TransformNode("phantom-model-mount", scene);
  const container = await loadPhantomModel(scene);
  container.addAllToScene();
  for (const node of container.rootNodes) node.parent = mount;
  mount.position.copyFrom(MOUNT);
  mount.parent = aircraft;
  aircraft.metadata = { container };
  return aircraft;
}

/** A tapering flame, brightest at the nozzle and gone at the tip. One metre long and one across. */
function flame(scene: Scene, name: string, colour: Color3, strength: number): Mesh {
  const rings = 14, sides = 20, data = new VertexData(), positions: number[] = [], colors: number[] = [], indices: number[] = [];
  for (let i = 0; i <= rings; i++) for (let j = 0; j <= sides; j++) {
    const t = i / rings, a = j / sides * 2 * Math.PI, r = 0.5 * (1 + 0.35 * Math.sin(Math.PI * Math.min(1, t * 2.2))) * (1 - t) ** 0.7;
    positions.push(Math.cos(a) * r, Math.sin(a) * r, -t);
    // Shock diamonds: a faint beat along the length.
    colors.push(1, 1, 1, strength * (1 - t) ** 1.5 * (0.8 + 0.2 * Math.cos(t * 28)));
    if (i < rings && j < sides) { const n = i * (sides + 1) + j; indices.push(n, n + 1, n + sides + 1, n + 1, n + sides + 2, n + sides + 1); }
  }
  data.positions = positions; data.colors = colors; data.indices = indices;
  const mesh = new Mesh(name, scene), material = new StandardMaterial(name, scene);
  data.applyToMesh(mesh);
  material.disableLighting = true;
  material.emissiveColor = colour;
  material.alphaMode = Constants.ALPHA_ADD;
  material.backFaceCulling = false;
  mesh.material = material;
  mesh.hasVertexAlpha = true;
  mesh.isPickable = false;
  return mesh;
}

/** Moves the legs and their doors, flaps, ailerons, spoilers, tailplane, rudder and airbrakes, and lights the reheat. */
export function bindPhantom(scene: Scene, aircraft: TransformNode): (state: FlightState) => void {
  const nodes = aircraft.getChildTransformNodes();
  const named = (name: string) => {
    const node = nodes.find(n => n.name === name);
    if (!node) throw new Error("The Phantom model has no part called " + name);
    return node;
  };
  for (const name of UNUSED) named(name).setEnabled(false);
  for (const node of nodes) if (MODEL_MISSILES.includes(node.name)) node.setEnabled(false);
  const pose = bindPhantomPose(nodes);
  const flames = NOZZLES.flatMap((nozzle, side) => [
    { mesh: flame(scene, "reheat-outer", new Color3(1, 0.42, 0.13), 0.5), width: 1, length: 6 },
    { mesh: flame(scene, "reheat-core", new Color3(0.75, 0.72, 1), 0.7), width: 0.6, length: 3.6 },
  ].map(part => {
    part.mesh.parent = aircraft;
    part.mesh.position.copyFrom(nozzle);
    return { ...part, side };
  }));
  return state => {
    pose(phantomPose(state));
    const burning = state.reheat ?? 0, time = state.simulationTime;
    for (const { mesh, width, length, side } of flames) {
      mesh.setEnabled(burning > 0.01);
      const flicker = 1 + 0.05 * Math.sin(time * 71 + side * 2) + 0.04 * Math.sin(time * 113 + side);
      mesh.scaling.set(2 * NOZZLE_RADIUS * width, 2 * NOZZLE_RADIUS * width, length * (0.3 + 0.7 * burning) * flicker);
      mesh.visibility = Math.min(1, burning * 2.5);
    }
  };
}
