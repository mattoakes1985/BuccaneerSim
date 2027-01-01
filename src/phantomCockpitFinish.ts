import { Color3 } from "@babylonjs/core/Maths/math.color";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { PHANTOM_PANEL_Z } from "./phantomCockpitModel";

export function finishPhantomCockpit(scene: Scene, parent: TransformNode): Mesh {
  const columns = 4, cellWidth = 128, cellHeight = 32, size = 512;
  const labels = new DynamicTexture("phantom-panel-legends", { width: size, height: size }, scene, true);
  labels.hasAlpha = true;
  const print = labels.getContext() as unknown as CanvasRenderingContext2D;
  print.fillStyle = "#d9d1b8";
  print.font = "bold 23px monospace";
  print.textBaseline = "middle";
  print.textAlign = "center";
  const positions: number[] = [], normals: number[] = [], indices: number[] = [], uvs: number[] = [];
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
  const consoles = [
    ["OXYGEN", -.294, 2.249, 5.51, .056],
    ["SUIT VENT", -.398, 2.251, 5.51, .063],
    ["FUEL SYSTEM", -.303, 2.251, 5.76, .078],
    ["TRANSFER", -.407, 2.252, 5.77, .067],
    ["ANTI ICE", -.402, 2.265, 6.08, .067],
    ["FRICTION", -.305, 2.287, 6.048, .064],
    ["THROTTLE", -.305, 2.287, 6.288, .064],
    ["PROBE", -.398, 2.285, 6.505, .048],
    ["TRIM", -.391, 2.303, 6.704, .044],
    ["EXTERIOR LIGHTS", .301, 2.252, 5.54, .082],
    ["COCKPIT LIGHTS", .404, 2.253, 5.54, .069],
    ["FREQUENCY", .320, 2.253, 5.745, .076],
    ["INTERCOM", .408, 2.256, 5.81, .067],
    ["RADIO SET", .314, 2.266, 6.07, .067],
    ["VOLUME", .417, 2.267, 6.08, .047],
    ["AIRFLOW", .327, 2.284, 6.33, .067],
    ["CABIN", .418, 2.282, 6.29, .046],
    ["DEFOG", .365, 2.285, 6.53, .060],
    ["CANOPY", .393, 2.301, 6.70, .052],
  ] as const;
  const decals = [
    ...legends.map(([text, x, y, width, inset]) => ({ text, x, y, z: PHANTOM_PANEL_Z - inset, width, horizontal: false })),
    ...consoles.map(([text, x, y, z, width]) => ({ text, x, y: y + .0006, z, width, horizontal: true })),
  ];
  for (const [i, { text, x, y, z, width, horizontal }] of decals.entries()) {
    const col = i % columns, row = Math.floor(i / columns);
    const x0 = col * cellWidth, y0 = row * cellHeight;
    print.fillText(text, x0 + cellWidth / 2, y0 + cellHeight / 2, cellWidth - 12);
    const halfHeight = width * cellHeight / cellWidth / 2;
    const dy = horizontal ? 0 : halfHeight, dz = horizontal ? halfHeight : 0;
    positions.push(x - width / 2, y + dy, z + dz, x + width / 2, y + dy, z + dz,
      x + width / 2, y - dy, z - dz, x - width / 2, y - dy, z - dz);
    for (let vertex = 0; vertex < 4; vertex++) normals.push(0, horizontal ? 1 : 0, horizontal ? 0 : -1);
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
  data.normals = normals;
  data.applyToMesh(mesh);
  mesh.material = material;
  mesh.parent = parent;
  return mesh;
}
