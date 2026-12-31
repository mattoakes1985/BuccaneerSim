/** Geometry study of the pilot's panel and the consoles beneath it, in cockpit model metres. */
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";

export const usesDetailedCockpit = (params: URLSearchParams): boolean => params.get("cockpit") !== "classic";
/** Neutral eye translation in model metres and look pitch relative to the airframe. */
export function pilotViewSettings(params: URLSearchParams): { eyeOffset: number; lookPitch: number } {
  if (!usesDetailedCockpit(params)) return { eyeOffset: 0, lookPitch: -.27 };
  if (params.get("eye") === "raised") return { eyeOffset: .035, lookPitch: -.27 };
  return { eyeOffset: -.058, lookPitch: -.22 };
}

const fittedPlates = [
  { bounds: [-.254, -.174, .653, .805], title: "ALTITUDE", legend: "VERTICAL SPEED" },
  { bounds: [-.164, -.020, .660, .799], title: "ATTITUDE", legend: "GYRO REFERENCE" },
  { bounds: [-.015, .127, .663, .792], title: "HEADING", legend: "COMPASS" },
  { bounds: [.144, .265, .651, .889], title: "ENGINES", legend: "PORT     STBD" },
];
export const FITTED_PANEL_Z = -5.820;
/** The detailed cockpit's backing plate, and the plane of instruments mounted straight on it. */
export const BACK_PANEL_Z = -5.837;
/** Engine instruments: two columns, port and starboard, in three evenly spaced rows, with the fuel gauge centred above. */
export const ENGINE_COLUMNS = [.177, .238] as const;
export const ENGINE_ROWS = { rpm: .793, jpt: .7415, spool: .69 } as const;
export const FUEL_GAUGE = { x: .2075, y: .848 } as const;
/** Clear of the sight's port mounting foot, and wholly below the coaming. */
export const CLOCK = { x: -.180, y: .915 } as const;
export const fitsInstrumentPlate = (x: number, y: number): boolean =>
  fittedPlates.some(({ bounds: [left, right, bottom, top] }) => x >= left && x <= right && y >= bottom && y <= top);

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

export function buildCockpitLayout(scene: Scene, parent: TransformNode, authored: boolean): Mesh[] {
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
  const face = finish("layout-instrument-plates", .38, .415, .46);
  const dark = finish("layout-control-panels", .10, .118, .137);
  const trim = finish("layout-edge-trim", .125, .147, .170);
  const metal = finish("layout-exposed-metal", .185, .174, .151);
  const red = finish("layout-guarded-controls", .48, .044, .019);
  const amber = finish("layout-warning-lens", .44, .24, .065);

  function placard(title: string, legend: string, black: boolean, seed: number): PBRMaterial {
    const tex = new DynamicTexture(title + "-print", { width: 512, height: 256 }, scene, true);
    const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
    ctx.fillStyle = black ? "#262a2e" : "#666f7c";
    ctx.fillRect(0, 0, 512, 256);
    let state = seed;
    const rand = () => (state = (state * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 3100; i++) {
      ctx.fillStyle = rand() > .52 ? "rgba(228,219,183,.11)" : "rgba(0,0,0,.19)";
      ctx.fillRect(rand() * 512, rand() * 256, 1 + rand() * 5, 1 + rand() * 2);
    }
    if (black) {
      // Concentrate rubbed paint on panel edges and around fastener seats.
      for (let i = 0; i < 58; i++) {
        const x = 14 + rand() * 484, y = i % 2 ? 12 + rand() * 13 : 231 + rand() * 13;
        ctx.strokeStyle = i % 3 ? "rgba(151,144,125,.40)" : "rgba(225,217,187,.44)";
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rand() - .5) * 12, y + (rand() - .5) * 6);
        ctx.stroke();
      }
    }
    ctx.strokeStyle = black ? "#9a8c70" : "#a8a69a";
    ctx.lineWidth = 3;
    ctx.strokeRect(7, 7, 498, 242);
    ctx.strokeStyle = "#202125";
    ctx.strokeRect(13, 13, 486, 230);
    ctx.fillStyle = "#e2d9b9";
    ctx.textAlign = "center";
    ctx.font = "bold 21px system-ui";
    ctx.fillText(title, 256, 36);
    ctx.font = "bold 17px system-ui";
    ctx.fillText(legend, 256, 230);
    for (const x of [26, 486]) for (const y of [25, 230]) {
      ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2);
      ctx.fillStyle = "#afa68e"; ctx.fill();
      ctx.strokeStyle = "#383732"; ctx.beginPath(); ctx.moveTo(x - 5, y + 3); ctx.lineTo(x + 5, y - 3); ctx.stroke();
    }
    tex.update();
    const material = finish(title + "-plate", 1, 1, 1);
    material.albedoTexture = tex;
    return material;
  }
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

  const controls = new Map<PBRMaterial, Mesh[]>();
  const batchControl = (mesh: Mesh, material: PBRMaterial) => {
    const group = controls.get(material) ?? [];
    if (!controls.has(material)) controls.set(material, group);
    group.push(mesh);
  };
  // Each bank has its own plate, engraved legend and distinct control grouping.
  const banks = [
    { title: "SERVICES", legend: "PANEL  •  DEMIST", rows: 2 },
    { title: "ELECTRICS", legend: "PORT  •  STBD", rows: 3 },
    { title: "INTERCOM", legend: "VOL  •  MONITOR", rows: 3 },
    { title: "LIGHTING", legend: "DIM  •  BRIGHT", rows: 2 },
  ];
  for (const [i, bank] of banks.entries()) {
    const a = starboard[i + 1], b = starboard[i + 2];
    const point = (along: number, across: number, lift: number): Vector3 => {
      const at = (section: Section) => new Vector3(
        section[1] + .014 + (section[2] - section[1] - .032) * across,
        section[3] + (section[4] - section[3]) * across + lift,
        section[0],
      );
      return Vector3.Lerp(at(a), at(b), along);
    };
    const corners = [point(.07,.10,.008), point(.07,.90,.008), point(.94,.10,.008), point(.94,.90,.008)];
    const mesh = new Mesh("layout-console-bank-" + i, scene);
    const vd = new VertexData();
    vd.positions = corners.flatMap(p => p.asArray());
    vd.indices = [0,2,1, 1,2,3];
    vd.uvs = [0,1, 1,1, 0,0, 1,0];
    const normals: number[] = [];
    VertexData.ComputeNormals(vd.positions, vd.indices, normals);
    vd.normals = normals;
    vd.applyToMesh(mesh);
    add(mesh, placard(bank.title, bank.legend, true, 132 + i * 27));
    const slope = Math.atan2(a[4] - a[3], a[2] - a[1]);
    for (let row = 0; row < bank.rows; row++) for (let col = 0; col < 4; col++) {
      const guarded = i < 2 && row === 0 && col === 3;
      const rotary = (i === 2 && (col === 0 || col === 3)) || (i === 3 && row === 0);
      const indicator = (i === 0 && row === 1 && col === 0) || (i === 1 && row === 1 && col === 3);
      const base = MeshBuilder.CreateCylinder("layout-console-control-base", { height: .007, diameter: .015, tessellation: 10 }, scene);
      const along = .30 + row * (.44 / Math.max(1, bank.rows - 1)) + (col === 3 ? .032 : 0);
      const across = .22 + col * .18 + (i === 2 && col > 1 ? .025 : 0);
      base.position.copyFrom(point(along, across, .014));
      base.rotation.z = slope;
      batchControl(base, metal);
      const control = guarded
        ? MeshBuilder.CreateBox("layout-console-guard", { width: .014, height: .016, depth: .029 }, scene)
        : MeshBuilder.CreateCylinder("layout-console-control", {
          height: indicator ? .006 : rotary ? .014 : .018,
          diameterTop: indicator ? .008 : rotary ? .018 : .005,
          diameterBottom: indicator ? .010 : rotary ? .022 : .008, tessellation: 8,
        }, scene);
      control.position.copyFrom(point(along, across, indicator ? .017 : .020));
      control.rotation.z = slope;
      if (!rotary && !guarded && !indicator) control.rotation.x = row % 2 ? .27 : -.32;
      batchControl(control, guarded ? red : indicator ? amber : rotary ? dark : face);
    }
  }

  for (const [material, group] of controls) {
    const bank = Mesh.MergeMeshes(group, true, true);
    if (bank) {
      bank.name = material.name + "-bank";
      add(bank, material);
    } else {
      for (const mesh of group) add(mesh, material);
    }
  }

  // Small annunciator group above the primary flight instruments, under the shroud.
  for (const [index, colour] of [amber, dark, amber, red].entries()) {
    const lamp = MeshBuilder.CreateBox("layout-warning-lens", { width: .016, height: .010, depth: .007 }, scene);
    lamp.position.set(-.152 + index * .022, .870, BACK_PANEL_Z + .0035);
    add(lamp, colour);
  }

  if (authored) return parts;

  // Fallback castings under the existing dial meshes.
  for (const [i, { bounds: [x0, x1, y0, y1], title, legend }] of fittedPlates.entries()) {
    const ring = (z: number, inset: number) => {
      const l = x0 + inset, r = x1 - inset, b = y0 + inset, t = y1 - inset, c = .008;
      return [[l + c,b],[r - c,b],[r,b + c],[r,t - c],[r - c,t],[l + c,t],[l,t - c],[l,b + c]]
        .map(([x,y]) => new Vector3(x,y,z));
    };
    const front = ring(FITTED_PANEL_Z, .004);
    ribbon("layout-instrument-casting", [ring(-5.836, 0), ring(FITTED_PANEL_Z - .005, 0), front], shell, true);
    const plate = new Mesh("layout-fitted-instrument-panel", scene);
    const data = new VertexData();
    data.positions = front.flatMap(p => p.asArray());
    data.uvs = front.flatMap(p => [(p.x - x0) / (x1 - x0), (p.y - y0) / (y1 - y0)]);
    data.indices = [0,1,2, 0,2,3, 0,3,4, 0,4,5, 0,5,6, 0,6,7];
    const normals: number[] = [];
    VertexData.ComputeNormals(data.positions, data.indices, normals);
    data.normals = normals;
    data.applyToMesh(plate);
    add(plate, placard(title, legend, false, 273 + i * 37));
  }
  return parts;
}
