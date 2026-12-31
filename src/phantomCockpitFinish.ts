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

  const columns = 4, cellWidth = 128, cellHeight = 32, size = 512;
  const labels = new DynamicTexture("phantom-panel-legends", { width: size, height: size }, scene, true);
  labels.hasAlpha = true;
  const print = labels.getContext() as unknown as CanvasRenderingContext2D;
  print.fillStyle = "#d9d1b8";
  print.font = "bold 23px monospace";
  print.textBaseline = "middle";
  print.textAlign = "center";
  const positions: number[] = [], indices: number[] = [], uvs: number[] = [];
  const data = new VertexData();
  // Metering and equipment labels as on the reference panel. Keep each strip
  // on its own plate and leave the existing readings on the live instruments.
  const legends = [
    ["RANGE", -.138, 2.723, .031, .0095],
    ["BRT", -.142, 2.681, .020, .0095],
    ["GAIN", -.133, 2.625, .025, .0095],
    ["MODE", .140, 2.723, .028, .0095],
    ["DISPLAY", .138, 2.660, .033, .0095],
    ["TEST", .133, 2.582, .021, .0095],
    ["STATUS", -.340, 2.515, .036, .0135],
    ["SELECT", -.337, 2.477, .030, .0135],
    ["TEST", -.354, 2.370, .022, .0145],
    ["DIM", -.306, 2.371, .018, .0145],
    ["L ENG", .251, 2.563, .027, -.0025],
    ["R ENG", .326, 2.563, .027, -.0025],
    ["PANEL", -.095, 2.236, .033, .0165],
    ["CONSOLE", -.027, 2.236, .037, .0165],
    ["FLOOD", .046, 2.235, .034, .0165],
    ["PULL", .105, 2.249, .022, .0165],
  ] as const;
  for (const [i, [text, x, y, width, inset]] of legends.entries()) {
    const col = i % columns, row = Math.floor(i / columns);
    const x0 = col * cellWidth, y0 = row * cellHeight;
    print.fillText(text, x0 + cellWidth / 2, y0 + cellHeight / 2, cellWidth - 12);
    const z = PHANTOM_PANEL_Z - inset;
    const height = width * cellHeight / cellWidth;
    positions.push(x - width / 2, y + height / 2, z, x + width / 2, y + height / 2, z,
      x + width / 2, y - height / 2, z, x - width / 2, y - height / 2, z);
    const left = x0 / size, right = (x0 + cellWidth) / size;
    const top = 1 - y0 / size, bottom = 1 - (y0 + cellHeight) / size;
    uvs.push(left, top, right, top, right, bottom, left, bottom);
    const start = 4 * i;
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  }
  labels.update();
  const material = new StandardMaterial("phantom-stencil-ink", scene);
  material.diffuseTexture = labels;
  material.useAlphaFromDiffuseTexture = true;
  material.disableLighting = true;
  material.emissiveColor = new Color3(.57, .56, .51);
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
