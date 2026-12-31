import { Color3 } from "@babylonjs/core/Maths/math.color";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { PHANTOM_PANEL_Z } from "./phantomCockpitModel";

export function finishPhantomCockpit(scene: Scene, parent: TransformNode, parts: readonly Mesh[]): Mesh {
  // Subtle baked finish variation keeps the parts readable in shade and
  // across phone resolutions without duplicate geometry or normal maps.
  const paint = new DynamicTexture("phantom-interior-powder-coat", { width: 256, height: 256 }, scene, true);
  const grain = paint.getContext() as unknown as CanvasRenderingContext2D;
  grain.fillStyle = "#dfded9";
  grain.fillRect(0, 0, 256, 256);
  let seed = 239;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 3100; i++) {
    grain.fillStyle = i % 3 ? "rgba(64,60,52,.045)" : "rgba(255,251,232,.14)";
    grain.fillRect(next() * 256, next() * 256, 1 + next() * 2.8, 1 + next() * 1.4);
  }
  const vignette = grain.createRadialGradient(122, 122, 70, 122, 122, 166);
  vignette.addColorStop(0, "rgba(42,40,36,0)");
  vignette.addColorStop(1, "rgba(42,40,36,.23)");
  grain.fillStyle = vignette;
  grain.fillRect(0, 0, 256, 256);
  paint.update();
  const finishes = new Set(["phantom-panel", "phantom-shell", "phantom-wall-liners", "phantom-coaming", "phantom-switch-panels"]);
  for (const mesh of parts) {
    if (mesh.material instanceof StandardMaterial && finishes.has(mesh.material.name)) mesh.material.diffuseTexture = paint;
  }

  const labels = new DynamicTexture("phantom-panel-legends", { width: 512, height: 256 }, scene, true);
  labels.hasAlpha = true;
  const print = labels.getContext() as unknown as CanvasRenderingContext2D;
  print.fillStyle = "#d9d1b8";
  print.font = "bold 18px sans-serif";
  print.textBaseline = "middle";
  print.textAlign = "center";
  const positions: number[] = [], indices: number[] = [], uvs: number[] = [];
  const data = new VertexData();
  // Metering and equipment labels as on the reference panel. Keep each strip
  // on its own plate and leave the existing readings on the live instruments.
  const legends = [
    ["ANGLE OF ATTACK", -.247, 2.567, .089], ["AIR SPEED", -.172, 2.670, .062],
    ["ALTIMETER", .174, 2.670, .067], ["FUEL", .293, 2.632, .039],
    ["L ENG     R ENG", .310, 2.542, .115], ["NOZZLE POS", .310, 2.369, .083],
    ["FLIGHT INSTRUMENTS", 0, 2.531, .137], ["NAVIGATION", 0, 2.276, .086],
    ["GLASS HEAT", -.324, 2.365, .085], ["PANEL LIGHTS", .277, 2.354, .082],
  ] as const;
  for (const [i, [text, x, y, width]] of legends.entries()) {
    const col = i % 2, row = Math.floor(i / 2), x0 = col * 256, y0 = row * 42;
    print.fillText(text, x0 + 128, y0 + 21, 238);
    const z = PHANTOM_PANEL_Z - (text === "GLASS HEAT" ? .0155 : .0025);
    const height = width * 42 / 256;
    positions.push(x - width / 2, y + height / 2, z, x + width / 2, y + height / 2, z,
      x + width / 2, y - height / 2, z, x - width / 2, y - height / 2, z);
    const left = x0 / 512, right = (x0 + 256) / 512, top = 1 - y0 / 256, bottom = 1 - (y0 + 42) / 256;
    uvs.push(left, top, right, top, right, bottom, left, bottom);
    const start = 4 * i;
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  }
  labels.update();
  const material = new StandardMaterial("phantom-stencil-ink", scene);
  material.diffuseTexture = labels;
  material.useAlphaFromDiffuseTexture = true;
  material.disableLighting = true;
  material.emissiveColor = new Color3(.32, .32, .30);
  material.specularColor = Color3.Black();
  material.backFaceCulling = false;
  const mesh = new Mesh("phantom-panel-stencils", scene);
  data.positions = positions;
  data.uvs = uvs;
  data.indices = indices;
  data.normals = Array.from({ length: positions.length / 3 }, () => [0, 0, -1]).flat();
  data.applyToMesh(mesh);
  mesh.material = material;
  mesh.parent = parent;
  return mesh;
}
