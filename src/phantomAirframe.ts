/**
 * The player's Phantom, seen from outside. Everything that depends on the model file is in this block, so another
 * model can take its place: see docs/phantom.md. Positions are in the file's own metres: ground at 0, nose +Z.
 */
import { loadAsset } from "./assetUrls";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import type { Scene } from "@babylonjs/core/scene";
import type { Rails } from "./fighter";
import type { FlightState } from "./simulation";

/** "F4" by manilov.ap, CC BY 4.0. See public/models/CREDITS.md. */
const MODEL_URL = "/models/phantom-player.glb";
/** From the model's origin, on the ground under the main wheels, to the aircraft's centre of gravity with the legs loaded. */
const MOUNT = new Vector3(0, -2.2, -0.85);
const at = (x: number, y: number, z: number) => new Vector3(x, y, z).addInPlace(MOUNT);
/** Drop tanks are left off: the fuel figure is for the internal tanks. */
const UNUSED = ["tanks"];
/** Missiles that are part of the model, if it has any. The game hangs rounds of its own, which can be fired. */
const MODEL_MISSILES = ["sidewinders", "sparrows"];
/** Hinged parts, by node name. Axes are the model's own. */
const hang = (x: number, y: number, z: number) => { const p = at(x, y, z); return { x: p.z, y: p.x, z: -p.y }; };
/** Where each missile hangs, in the order they are fired: Sidewinders in pairs under the wings, Sparrows half sunk in the belly. */
export const PHANTOM_RAILS: Rails = {
  sidewinder: [hang(-2.89, 1.22, 2.4), hang(2.89, 1.22, 2.4), hang(-2.37, 1.22, 2.4), hang(2.37, 1.22, 2.4)],
  sparrow: [hang(-1.12, 1.28, 4.35), hang(1.12, 1.28, 4.35), hang(-1.12, 1.28, -0.25), hang(1.12, 1.28, -0.25)],
};
const LEGS = { gear_left: { axis: Vector3.Forward(), turn: -1.5 }, gear_right: { axis: Vector3.Forward(), turn: 1.5 }, gear_nose: { axis: Vector3.Right(), turn: 1.5 } };
const TAILPLANES = ["stabilator_left", "stabilator_right"];
/** Trailing edge up at full back stick and down at full forward stick, in radians. Estimates. */
const TAIL_UP = 0.37, TAIL_DOWN = 0.16;
const NOZZLES = [at(-0.57, 1.79, -3.85), at(0.57, 1.79, -3.85)], NOZZLE_RADIUS = 0.42;
export const PHANTOM_NOZZLES = { port: NOZZLES[0], starboard: NOZZLES[1], aft: new Vector3(0, 0, -1) };
export const PHANTOM_WING_TIPS = [at(-5.86, 1.95, -2.9), at(5.86, 1.95, -2.9)];
/** The front seat's eye, in the model's metres. */
export const PHANTOM_EYE = new Vector3(0, 2.96, 6.06);
export const PHANTOM_EYE_IN_FLIGHT = PHANTOM_EYE.add(MOUNT);
/** Half of the outline from above, tail to nose: distance along and half width. Traced from the model. */
const HALF_OUTLINE = [[-7.5, 0.13], [-7.4, 2.46], [-6.8, 2.47], [-4.8, 0.5], [-4, 0.62], [-3.9, 1.04], [-3, 1.12], [-2.9, 5.85], [-1.7, 5.85], [0, 4.17], [2.5, 2.38], [3.5, 2.3], [3.8, 1.35], [5.2, 1.33], [5.3, 0.82], [7.5, 0.56], [9.2, 0.46], [10.5, 0.06]];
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

/** Moves the parts the model has: legs, tailplanes and reheat. Its flaps, ailerons, spoilers, rudder and airbrakes are part of the skin. */
export function bindPhantom(scene: Scene, aircraft: TransformNode): (state: FlightState) => void {
  const nodes = aircraft.getChildTransformNodes();
  const named = (name: string) => {
    const node = nodes.find(n => n.name === name);
    if (!node) throw new Error("The Phantom model has no part called " + name);
    return node;
  };
  for (const name of UNUSED) named(name).setEnabled(false);
  for (const node of nodes) if (MODEL_MISSILES.includes(node.name)) node.setEnabled(false);
  const legs = Object.entries(LEGS).map(([name, hinge]) => ({ node: named(name), ...hinge }));
  const tail = TAILPLANES.map(named);
  const flames = NOZZLES.flatMap((nozzle, side) => [
    { mesh: flame(scene, "reheat-outer", new Color3(1, 0.42, 0.13), 0.5), width: 1, length: 6 },
    { mesh: flame(scene, "reheat-core", new Color3(0.75, 0.72, 1), 0.7), width: 0.6, length: 3.6 },
  ].map(part => {
    part.mesh.parent = aircraft;
    part.mesh.position.copyFrom(nozzle);
    return { ...part, side };
  }));
  return state => {
    for (const { node, axis, turn } of legs) {
      node.setEnabled(state.gearPosition > 0.02);
      node.rotationQuaternion = Quaternion.RotationAxis(axis, turn * (1 - state.gearPosition));
    }
    const turn = state.elevator * (state.elevator > 0 ? TAIL_UP : TAIL_DOWN);
    for (const node of tail) node.rotationQuaternion = Quaternion.RotationAxis(Vector3.Right(), Math.min(TAIL_UP, turn));
    const burning = state.reheat ?? 0, time = state.simulationTime;
    for (const { mesh, width, length, side } of flames) {
      mesh.setEnabled(burning > 0.01);
      const flicker = 1 + 0.05 * Math.sin(time * 71 + side * 2) + 0.04 * Math.sin(time * 113 + side);
      mesh.scaling.set(2 * NOZZLE_RADIUS * width, 2 * NOZZLE_RADIUS * width, length * (0.3 + 0.7 * burning) * flicker);
      mesh.visibility = Math.min(1, burning * 2.5);
    }
  };
}
