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
  print.font = "bold 19px monospace";
  print.textBaseline = "middle";
  print.textAlign = "center";
  const positions: number[] = [], indices: number[] = [], uvs: number[] = [];
  const data = new VertexData();
  // Metering and equipment labels as on the reference panel. Keep each strip
  // on its own plate and leave the existing readings on the live instruments.
  const legends = [
    ["RADAR", -.244, 2.699, .073, .028],
    ["RANGE", -.263, 2.638, .026, .029],
    ["GAIN", -.220, 2.638, .024, .029],
    ["DISPLAY", .114, 2.723, .037, .022],
    ["BRT", .114, 2.574, .023, .018],
    ["RADIO", .241, 2.716, .056, .056],
    ["STATUS", -.365, 2.563, .051, .021],
    ["ANGLE OF ATTACK", -.232, 2.556, .082, .004],
    ["AIR SPEED", -.139, 2.556, .059, .004],
    ["ALTIMETER", .139, 2.556, .061, .004],
    ["L ENG", .251, 2.565, .044, .004],
    ["R ENG", .326, 2.565, .044, .004],
    ["MASTER", -.319, 2.509, .036, .024],
    ["SELECT", -.320, 2.447, .038, .024],
    ["TEST", -.320, 2.414, .025, .024],
    ["FLIGHT", 0, 2.545, .064, .005],
    ["NAVIGATION", 0, 2.283, .073, .004],
    ["GLASS HEAT", -.336, 2.384, .065, .016],
    ["PANEL LT", -.077, 2.246, .050, .024],
    ["CONSOLE LT", 0, 2.246, .058, .024],
    ["FLOOD LT", .077, 2.246, .050, .024],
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
