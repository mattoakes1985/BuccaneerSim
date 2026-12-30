/** The pilot's red attention lights and caption panel beside the sight. Layout and wording are provisional: no Buccaneer source was found. */
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import type { Alerts } from "./cockpitAlerts";
import type { DamagedPart } from "./airframeDamage";

const CAPTIONS: readonly [string, readonly DamagedPart[]][] = [["ENGINE", ["engine"]], ["FUEL", ["fuel"]], ["CONTROLS", ["controls"]], ["AIRFRAME", ["portWing", "starboardWing", "skin"]]];

/** `x` is the sight's centre line, in model metres. Names start with "dial-" so the cockpit lights them as printed faces. */
export function buildCockpitWarnings(scene: Scene, parent: TransformNode, x: number) {
  // Move the lights or the caption panel here; nothing else depends on where they are.
  const meshes: Mesh[] = [], light = { apart: 0.1, y: 1.013, z: -5.7 }, captions = { right: 0.125, y: 0.95, z: -5.755 };
  const flat = (name: string) => {
    const material = new StandardMaterial(name, scene);
    material.disableLighting = true;
    material.backFaceCulling = false;
    return material;
  };
  const add = (mesh: Mesh, material: StandardMaterial, px: number, py: number, pz: number) => {
    mesh.material = material; mesh.position.set(px, py, pz); mesh.parent = parent; meshes.push(mesh);
  };
  const rim = flat("dial-warning-rim"), lens = flat("dial-warning-lens");
  rim.emissiveColor = new Color3(0.03, 0.032, 0.035);
  for (const side of [-1, 1]) {
    const ring = MeshBuilder.CreateDisc("dial-attention-rim", { radius: 0.0135, tessellation: 28, sideOrientation: Mesh.DOUBLESIDE }, scene);
    add(ring, rim, x + side * light.apart, light.y, light.z);
    const disc = MeshBuilder.CreateDisc("dial-attention-light", { radius: 0.0105, tessellation: 28, sideOrientation: Mesh.DOUBLESIDE }, scene);
    add(disc, lens, x + side * light.apart, light.y, light.z + 0.001);
  }
  const texture = new DynamicTexture("dial-caption-print", { width: 512, height: 192 }, scene, true);
  const face = flat("dial-captions");
  face.emissiveTexture = texture;
  add(MeshBuilder.CreatePlane("dial-caption-panel", { width: 0.096, height: 0.036, sideOrientation: Mesh.DOUBLESIDE }, scene), face, x + captions.right, captions.y, captions.z);
  let drawn = "";
  const draw = (lit: readonly boolean[], bright: boolean) => {
    const key = lit.join() + bright;
    if (key === drawn) return;
    drawn = key;
    const g = texture.getContext() as unknown as CanvasRenderingContext2D;
    g.fillStyle = "#0b0d0f"; g.fillRect(0, 0, 512, 192);
    g.font = "bold 44px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    CAPTIONS.forEach(([text], i) => {
      const left = 6 + (i % 2) * 253, top = 6 + Math.floor(i / 2) * 93;
      g.fillStyle = lit[i] ? bright ? "#ffb52e" : "#c97a10" : "#1b1e21"; g.fillRect(left, top, 247, 87);
      g.fillStyle = lit[i] ? "#160d00" : "#3c4146"; g.fillText(text, left + 123, top + 46, 232);
    });
    texture.update();
  };
  const update = (alerts: Alerts | undefined, seconds: number) => {
    const on = !!alerts?.attention && seconds % 0.5 < 0.28;
    lens.emissiveColor = on ? new Color3(1, 0.07, 0.03) : new Color3(0.13, 0.015, 0.012);
    draw(CAPTIONS.map(([, parts]) => parts.some(p => alerts?.parts.includes(p))), !alerts?.attention || on);
  };
  update(undefined, 0);
  return { meshes, update };
}
