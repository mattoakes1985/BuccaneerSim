/** Geometry study of the pilot's panel and the consoles beneath it, in cockpit model metres. */
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";

export const cockpitLayoutPreview = (params: URLSearchParams): boolean => params.get("cockpit") === "layout";
export const cockpitEyeRise = (params: URLSearchParams): number => cockpitLayoutPreview(params) && params.get("eye") === "raised" ? 0.035 : 0;

type Section = readonly [z: number, inner: number, outer: number, innerTop: number, outerTop: number, bottom: number];

const starboard: Section[] = [
  [-5.827, .277, .445, .665, .752, .405],
  [-5.721, .268, .462, .624, .692, .374],
  [-5.538, .236, .460, .531, .604, .326],
  [-5.360, .217, .463, .493, .561, .302],
  [-4.934, .220, .469, .461, .531, .268],
  [-4.535, .259, .477, .455, .515, .260],
];
const port: Section[] = [
  [-5.826, .300, .487, .598, .716, .403],
  [-5.747, .311, .484, .412, .442, .353],
  [-5.622, .321, .487, .356, .409, .304],
  [-5.489, .317, .490, .359, .419, .299],
  [-5.109, .298, .499, .390, .453, .267],
  [-4.568, .275, .512, .403, .485, .256],
];

export function buildCockpitLayout(scene: Scene, parent: TransformNode): Mesh[] {
  const parts: Mesh[] = [];
  const finish = (name: string, r: number, g: number, b: number) => {
    const material = new PBRMaterial(name, scene);
    material.albedoColor = new Color3(r, g, b);
    material.roughness = .84;
    material.metallic = .04;
    material.specularIntensity = .24;
    material.backFaceCulling = false;
    return material;
  };
  const shell = finish("layout-structure", .19, .213, .24);
  const face = finish("layout-instrument-plates", .29, .32, .35);
  const dark = finish("layout-control-panels", .10, .118, .137);
  const trim = finish("layout-edge-trim", .125, .147, .170);
  const add = (mesh: Mesh, material: PBRMaterial) => {
    mesh.material = material;
    mesh.parent = parent;
    parts.push(mesh);
  };
  const ribbon = (name: string, sections: Vector3[][], material: PBRMaterial, closePath = false) => {
    const mesh = MeshBuilder.CreateRibbon(name, { pathArray: sections, closePath }, scene);
    mesh.convertToFlatShadedMesh();
    add(mesh, material);
  };
  const console = (name: string, sections: Section[], side: number) => {
    const rows = sections.map(([z, inner, outer, inside, outside, floor]) => [
      [inner + .055, floor], [inner, inside - .024], [inner + .014, inside],
      [outer - .018, outside], [outer, outside - .022], [outer + .022, floor + .034],
    ].map(([x, y]) => new Vector3(side * x, y, z)));
    ribbon(name, rows, shell, true);
    for (const end of [rows[0], rows[rows.length - 1]]) {
      const cap = new Mesh(name + "-end", scene);
      const data = new VertexData();
      data.positions = end.flatMap(point => point.asArray());
      data.indices = [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5];
      const normals: number[] = [];
      VertexData.ComputeNormals(data.positions, data.indices, normals);
      data.normals = normals;
      data.applyToMesh(cap);
      add(cap, shell);
    }
    const lip = MeshBuilder.CreateTube(name + "-inner-edge", {
      path: rows.map(row => row[2]), radius: .008, tessellation: 6,
    }, scene);
    add(lip, trim);
  };
  console("layout-starboard-console", starboard, 1);
  console("layout-port-console", port, -1);

  // The raised control plates form groups along the rake of the starboard console.
  for (let i = 1; i < starboard.length - 1; i++) {
    const a = starboard[i], b = starboard[i + 1];
    const point = (along: number, across: number, lift: number): Vector3 => {
      const at = (section: Section) => new Vector3(
        section[1] + (section[2] - section[1]) * across,
        section[3] + (section[4] - section[3]) * across + lift,
        section[0],
      );
      return Vector3.Lerp(at(a), at(b), along);
    };
    const row = (along: number) => [point(along, .18, .008), point(along, .86, .008)];
    ribbon("layout-console-bank-" + i, [row(.08), row(.93)], dark);
    for (let c = 0; c < 3; c++) {
      const control = MeshBuilder.CreateCylinder("layout-console-control", {
        height: .016, diameterTop: .012, diameterBottom: .016, tessellation: 8,
      }, scene);
      control.position.copyFrom(point(.40, .32 + c * .20, .018));
      control.rotation.z = Math.atan2(a[4] - a[3], a[2] - a[1]);
      add(control, c === 1 ? face : trim);
    }
  }

  // Separate shallow castings set into the front panel under the existing dial meshes.
  const instruments = [
    [-.254, -.174, .653, .805],
    [-.164, -.020, .660, .799],
    [-.015, .127, .663, .792],
    [.144, .274, .651, .889],
  ];
  for (const [x0, x1, y0, y1] of instruments) {
    const ring = (z: number, inset: number) => {
      const l = x0 + inset, r = x1 - inset, b = y0 + inset, t = y1 - inset, c = .008;
      return [[l + c,b],[r - c,b],[r,b + c],[r,t - c],[r - c,t],[l + c,t],[l,t - c],[l,b + c]]
        .map(([x,y]) => new Vector3(x,y,z));
    };
    const front = ring(-5.814, .004);
    ribbon("layout-instrument-casting", [ring(-5.836, 0), ring(-5.821, 0), front], shell, true);
    const plate = new Mesh("layout-fitted-instrument-panel", scene);
    const data = new VertexData();
    data.positions = front.flatMap(p => p.asArray());
    data.indices = [0,1,2, 0,2,3, 0,3,4, 0,4,5, 0,5,6, 0,6,7];
    const normals: number[] = [];
    VertexData.ComputeNormals(data.positions, data.indices, normals);
    data.normals = normals;
    data.applyToMesh(plate);
    add(plate, face);
  }
  return parts;
}
