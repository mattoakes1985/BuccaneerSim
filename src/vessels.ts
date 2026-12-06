/** Close-range models of the strike target and the released store. Built from code; no outside assets. */
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { Scene } from "@babylonjs/core/scene";

const paint = (scene: Scene, name: string, colour: Color3, emissive = 0): StandardMaterial => {
  const material = new StandardMaterial(name, scene);
  material.diffuseColor = colour;
  material.specularColor = new Color3(0.12, 0.12, 0.12);
  material.emissiveColor = colour.scale(emissive);
  material.backFaceCulling = false;
  return material;
};

/** Stations from stern (-44 m) to bow (+44 m): half beam, deck height. */
const STATIONS = [
  [-44, 6.2, 6.0], [-40, 7.4, 6.0], [-30, 8.0, 6.0], [-10, 8.0, 6.1], [10, 8.0, 6.3], [26, 7.4, 6.8],
  [36, 5.6, 7.7], [41, 3.4, 8.6], [44, 0.4, 9.4],
];

export function createShip(scene: Scene, name: string, x: number, z: number, headingRadians: number): Mesh {
  const root = new Mesh(name, scene);
  root.position.copyFromFloats(x, 0, z);
  root.rotation.y = headingRadians;
  const grey = new Color3(0.42, 0.45, 0.47), red = new Color3(0.42, 0.1, 0.08), white = new Color3(0.82, 0.82, 0.78);
  const dark = new Color3(0.06, 0.07, 0.08), deckColour = new Color3(0.3, 0.27, 0.22);

  const loft = (label: string, rows: Vector3[][], colour: Color3): void => {
    const mesh = MeshBuilder.CreateRibbon(`${name}-${label}`, { pathArray: rows, sideOrientation: Mesh.DOUBLESIDE }, scene);
    mesh.material = paint(scene, `${name}-${label}-paint`, colour);
    mesh.parent = root;
  };
  // Each row runs stern to bow at one height on one side of the hull.
  const row = (side: number, across: number, height: (deck: number) => number): Vector3[] =>
    STATIONS.map(([at, beam, deck]) => new Vector3(side * beam * across, height(deck), at));
  for (const side of [-1, 1]) {
    loft(`topside${side}`, [row(side, 1, d => d), row(side, 1, () => 0.6)], grey);
    loft(`bottom${side}`, [row(side, 1, () => 0.6), row(side, 0.93, () => -1.2), row(side, 0.7, () => -3.2), row(side, 0.2, () => -3.8)], red);
  }
  loft("deck", [row(-1, 0.98, d => d), row(1, 0.98, d => d)], deckColour);

  const add = (part: Mesh, px: number, py: number, pz: number, colour: Color3, glow = 0): Mesh => {
    part.parent = root;
    part.position.copyFromFloats(px, py, pz);
    part.material = paint(scene, `${part.name}-paint`, colour, glow);
    return part;
  };
  const box = (label: string, w: number, h: number, d: number, px: number, py: number, pz: number, colour: Color3, glow = 0): Mesh =>
    add(MeshBuilder.CreateBox(`${name}-${label}`, { width: w, height: h, depth: d }, scene), px, py, pz, colour, glow);
  const tube = (label: string, diameter: number, height: number, px: number, py: number, pz: number, colour: Color3): Mesh =>
    add(MeshBuilder.CreateCylinder(`${name}-${label}`, { diameter, height, tessellation: 10 }, scene), px, py, pz, colour);

  // Accommodation block aft, in tiers, with a bridge that overhangs at each side.
  box("deck-house", 12.5, 4, 17, 0, 8.1, -30, white);
  box("deck-house-2", 10.5, 3.4, 12, 0, 11.8, -31.5, white);
  box("bridge", 13.5, 3, 5.5, 0, 14.9, -27.5, white);
  box("bridge-windows", 13.6, 1, 5.7, 0, 15.2, -27.45, dark);
  box("bridge-roof", 11, 0.4, 6, 0, 16.6, -27.5, grey);
  for (const side of [-1, 1]) box(`house-windows${side}`, 0.1, 1.1, 14, side * 6.3, 8.9, -30, dark);
  // Funnel, mast and radar.
  const funnel = tube("funnel", 4.6, 8, 0, 15.6, -36, red);
  funnel.scaling.z = 1.5;
  tube("funnel-band", 4.7, 1.8, 0, 17.4, -36, dark).scaling.z = 1.5;
  tube("mast", 0.5, 10, 0, 21.5, -26.5, grey);
  box("yardarm", 7, 0.25, 0.25, 0, 24.4, -26.5, grey);
  box("radar", 4.2, 0.35, 0.6, 0, 26, -26.5, dark);
  // Cargo hatches and derricks forward of the house, a winch and a bow rail.
  for (const at of [-12, 0, 12]) box(`hatch${at}`, 9, 0.9, 8, 0, 6.7 + (at > 6 ? 0.2 : 0), at, grey);
  for (const at of [-6, 6]) {
    tube(`post${at}`, 0.7, 7, 0, 10, at, grey);
    const boom = box(`boom${at}`, 0.35, 0.35, 12, 0, 13.4, at + 5.5, grey);
    boom.rotation.x = 0.35;
  }
  box("windlass", 3.5, 1.4, 2.5, 0, 9.4, 33, grey);
  for (const side of [-1, 1]) box(`rail${side}`, 0.12, 1, 76, side * 7.7, 7, 0, new Color3(0.6, 0.6, 0.58));
  // Wake.
  const wake = box("wake", 15, 0.1, 230, 0, 0.25, -158, new Color3(0.75, 0.82, 0.85), 0.4);
  (wake.material as StandardMaterial).alpha = 0.35;
  return root;
}

/** A 1000 lb store, about 3 m long and drawn a little oversize so it reads from the chase view. */
export function createBomb(scene: Scene): Mesh {
  const root = new Mesh("released-store", scene);
  const olive = new Color3(0.2, 0.24, 0.15), yellow = new Color3(0.75, 0.62, 0.1);
  const part = (mesh: Mesh, z: number, colour: Color3): Mesh => {
    mesh.parent = root;
    mesh.position.z = z;
    mesh.rotation.x = Math.PI / 2;
    mesh.material = paint(scene, `${mesh.name}-paint`, colour);
    return mesh;
  };
  part(MeshBuilder.CreateCylinder("store-body", { diameter: 0.62, height: 1.9, tessellation: 14 }, scene), 0, olive);
  part(MeshBuilder.CreateCylinder("store-nose", { diameterTop: 0.08, diameterBottom: 0.62, height: 0.9, tessellation: 14 }, scene), 1.4, olive);
  part(MeshBuilder.CreateCylinder("store-tail", { diameterTop: 0.62, diameterBottom: 0.3, height: 0.8, tessellation: 14 }, scene), -1.3, olive);
  part(MeshBuilder.CreateCylinder("store-band", { diameter: 0.64, height: 0.12, tessellation: 14 }, scene), 0.5, yellow);
  for (let n = 0; n < 4; n += 1) {
    const fin = MeshBuilder.CreateBox("store-fin", { width: 0.04, height: 0.55, depth: 0.7 }, scene);
    fin.parent = root;
    fin.position.z = -1.55;
    fin.rotation.z = n * Math.PI / 2;
    fin.position.x = Math.sin(fin.rotation.z) * -0.4;
    fin.position.y = Math.cos(fin.rotation.z) * 0.4;
    fin.material = paint(scene, "store-fin-paint", olive);
  }
  root.setEnabled(false);
  return root;
}
