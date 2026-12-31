/** Front station in the player model's metres, +X starboard, +Y up, +Z forward. */
import { Color3 } from "@babylonjs/core/Maths/math.color.js";
import { Vector3 } from "@babylonjs/core/Maths/math.vector.js";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial.js";
import { Mesh } from "@babylonjs/core/Meshes/mesh.js";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder.js";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode.js";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData.js";
import type { Scene } from "@babylonjs/core/scene.js";

type Point = [number, number, number];

export const PHANTOM_PANEL_Z = 6.755;
/** Usable circular opening. Mount origin is on the screen plane, local -Z faces the pilot. */
export const PHANTOM_RADAR_BAY = {
  center: [0, 2.657, PHANTOM_PANEL_Z + .014] as Point,
  diameter: .164,
  depth: .095,
} as const;

export function buildPhantomCockpitModel(scene: Scene, body: TransformNode) {
  // The model uses a small shared palette and one mesh per material and
  // moving assembly. Only the controls and the shared instruments move.
  const batches = new Map<TransformNode, Map<StandardMaterial, Mesh[]>>();
  const finish = (name: string, rgb: Point) => {
    const material = new StandardMaterial("phantom-" + name, scene);
    material.diffuseColor = Color3.FromInts(...rgb).toLinearSpace();
    material.emissiveColor = material.diffuseColor.scale(.20);
    material.specularColor = new Color3(.10, .11, .12);
    material.specularPower = 36;
    material.backFaceCulling = false;
    return material;
  };
  const shell = finish("shell", [94, 104, 111]);
  const panel = finish("panel", [112, 120, 124]);
  const trim = finish("trim", [58, 65, 69]);
  const black = finish("coaming", [39, 44, 47]);
  const insert = finish("switch-panels", [58, 65, 66]);
  const metal = finish("hardware", [140, 143, 133]);
  const ivory = finish("indices", [199, 190, 160]);
  const red = finish("red-controls", [156, 47, 37]);
  const yellow = finish("yellow-controls", [203, 160, 53]);
  const fabric = finish("seat-cushion", [87, 89, 64]);
  const webbing = finish("harness", [153, 146, 115]);
  const shadow = finish("radar-recess", [23, 27, 28]);

  function part(mesh: Mesh, material: StandardMaterial, parent = body) {
    const palette = batches.get(parent) ?? new Map<StandardMaterial, Mesh[]>();
    const group = palette.get(material) ?? [];
    group.push(mesh);
    palette.set(material, group);
    batches.set(parent, palette);
  }

  function box(at: Point, size: Point, material: StandardMaterial, parent = body, pitch = 0) {
    const mesh = MeshBuilder.CreateBox("cockpit-block", { width: size[0], height: size[1], depth: size[2] }, scene);
    mesh.position.copyFromFloats(...at);
    mesh.rotation.x = pitch;
    part(mesh, material, parent);
  }

  function surface(rows: Point[][], material: StandardMaterial, parent = body) {
    const mesh = new Mesh("cockpit-skin", scene);
    const data = new VertexData();
    const width = rows[0].length;
    data.positions = rows.flat(2);
    data.uvs = rows.flatMap((row, r) => row.flatMap((_, c) => [c / (width - 1), r / (rows.length - 1)]));
    const faces: number[] = [];
    for (let r = 0; r < rows.length - 1; r++) {
      for (let c = 0; c < width - 1; c++) {
        const i = r * width + c;
        faces.push(i, i + 1, i + width, i + width, i + 1, i + width + 1);
      }
    }
    data.indices = faces;
    const normals: number[] = [];
    VertexData.ComputeNormals(data.positions, faces, normals);
    data.normals = normals;
    data.applyToMesh(mesh);
    part(mesh, material, parent);
  }

  function rail(points: Point[], radius: number, material: StandardMaterial, parent = body) {
    part(MeshBuilder.CreateTube("cockpit-rail", {
      path: points.map(point => Vector3.FromArray(point)), radius, tessellation: 8, cap: Mesh.CAP_ALL,
    }, scene), material, parent);
  }

  function knob(at: Point, radius: number, height: number, material: StandardMaterial, parent = body, upright = false) {
    const mesh = MeshBuilder.CreateCylinder("cockpit-knob", {
      diameterTop: radius * 1.7, diameterBottom: radius * 2, height, tessellation: 10,
    }, scene);
    mesh.position.copyFromFloats(...at);
    mesh.rotation.x = upright ? 0 : -Math.PI / 2;
    part(mesh, material, parent);
  }

  function mount(name: string, position: Point) {
    const node = new TransformNode(name, scene);
    node.parent = body;
    node.position.copyFromFloats(...position);
    return node;
  }

  // Bolted subpanels around the radar and the two stacked flight instruments.
  const z = PHANTOM_PANEL_Z;
  box([0, 2.389, z + .041], [.868, .369, .075], shell);
  box([0, 2.224, z - .005], [.35, .054, .036], insert);
  box([-.246, 2.52, z + .018], [.228, .274, .036], panel);
  box([.229, 2.52, z + .018], [.175, .274, .036], panel);
  box([.338, 2.522, z + .02], [.175, .215, .041], panel);
  box([0, 2.388, z + .011], [.201, .244, .022], panel);
  box([-.335, 2.345, z - .001], [.151, .105, .027], insert);
  box([.290, 2.364, z + .009], [.270, .165, .018], panel);
  for (const side of [-1, 1]) {
    const x = side * .398;
    box([x, 2.441, z + .026], [.075, .195, .075], trim);
    for (const y of [2.282, 2.401, 2.573]) knob([side * .419, y, z - .011], .007, .005, metal);
    for (const y of [2.278, 2.489]) knob([side * .10, y, z - .008], .005, .005, metal);
  }
  for (const x of [-.365, -.319, -.277, .205, .247, .292, .337]) {
    knob([x, 2.323, z - .025], .012, .016, metal);
    box([x, 2.332, z - .036], [.003, .008, .002], ivory);
  }

  // Chamfered recess with a continuous wall and a backing plate outside
  // the reserved radar volume. There is no cover or texture on the mount.
  const [radarX, radarY, radarZ] = PHANTOM_RADAR_BAY.center;
  const radius = PHANTOM_RADAR_BAY.diameter / 2;
  const circle = (r: number, pz: number): Point[] => Array.from({ length: 33 }, (_, i) => {
    const a = i * Math.PI / 16;
    return [radarX + r * Math.cos(a), radarY + r * Math.sin(a), pz];
  });
  const surround: Point[] = circle(1, z - .007).map(([x, y, pz]) => {
    const vx = x - radarX, vy = y - radarY;
    const t = Math.min(.143 / Math.abs(vx), .097 / Math.abs(vy));
    return [radarX + t * vx, radarY + t * vy, pz];
  });
  surface([surround, circle(radius + .009, z - .007)], insert);
  surface([circle(radius + .009, z - .007), circle(radius, z + .006)], metal);
  surface([circle(radius, z + .006), circle(radius, radarZ + PHANTOM_RADAR_BAY.depth)], shadow);
  box([radarX, radarY, radarZ + PHANTOM_RADAR_BAY.depth + .006], [.178, .174, .010], shadow);
  const radarMount = mount("phantom-radar-mount", PHANTOM_RADAR_BAY.center);
  for (const side of [-1, 1]) {
    for (const y of [2.596, 2.696]) knob([side * .117, y, z - .015], .011, .016, metal);
    box([side * .127, 2.739, z - .009], [.022, .006, .010], ivory);
  }

  // Rolled anti-glare hood and lowered scuttle. The centre section stays
  // below the datum of the windshield even with the head at the low stop.
  surface([
    [[-.444, 2.603, 6.716], [-.327, 2.688, 6.709], [-.166, 2.755, 6.711], [0, 2.776, 6.711], [.166, 2.755, 6.711], [.327, 2.688, 6.709], [.444, 2.603, 6.716]],
    [[-.425, 2.620, 6.821], [-.302, 2.699, 6.835], [-.150, 2.757, 6.849], [0, 2.769, 6.861], [.150, 2.757, 6.849], [.302, 2.699, 6.835], [.425, 2.620, 6.821]],
    [[-.400, 2.635, 7.026], [-.282, 2.692, 7.021], [-.144, 2.715, 7.052], [0, 2.719, 7.061], [.144, 2.715, 7.052], [.282, 2.692, 7.021], [.400, 2.635, 7.026]],
  ], black);
  rail([[-.448, 2.606, 6.713], [-.329, 2.691, 6.707], [-.168, 2.756, 6.710], [0, 2.778, 6.710],
    [.168, 2.756, 6.710], [.329, 2.691, 6.707], [.448, 2.606, 6.713]], .014, black);
  surface([
    [[-.423, 2.620, 7.012], [-.235, 2.704, 7.022], [0, 2.725, 7.053], [.235, 2.704, 7.022], [.423, 2.620, 7.012]],
    [[-.384, 2.588, 7.431], [-.209, 2.656, 7.431], [0, 2.679, 7.431], [.209, 2.656, 7.431], [.384, 2.588, 7.431]],
    [[-.273, 2.474, 8.15], [-.136, 2.514, 8.15], [0, 2.522, 8.15], [.136, 2.514, 8.15], [.273, 2.474, 8.15]],
    [[-.043, 2.360, 9.28], [-.022, 2.374, 9.28], [0, 2.377, 9.28], [.022, 2.374, 9.28], [.043, 2.360, 9.28]],
  ], shell);
  box([0, 2.792, 6.857], [.146, .035, .119], black);
  for (const side of [-1, 1]) rail([[side * .065, 2.794, 6.819], [side * .063, 2.877, 6.657]], .007, trim);

  // Three-piece windscreen frame with the slender pillars well outside the sight glass.
  const arch: Point[] = [[-.470, 2.580, 6.497], [-.438, 2.836, 6.508], [-.355, 3.064, 6.527],
    [-.232, 3.222, 6.541], [-.110, 3.294, 6.55], [0, 3.316, 6.554], [.110, 3.294, 6.55],
    [.232, 3.222, 6.541], [.355, 3.064, 6.527], [.438, 2.836, 6.508], [.470, 2.580, 6.497]];
  rail(arch, .020, trim);
  rail(arch.map(([x, y, pz]) => [x * 1.026, y + .014, pz + .012]), .008, shell);
  rail(arch.map(([x, y, pz]) => [x * .989, y - .008, pz - .020]), .003, metal);
  rail(arch.map(([x, y, pz]) => [x * 1.058, y + .015, pz - 1.03]), .022, trim);
  for (const [x, y, pz] of arch.slice(1, -1)) knob([x * .979, y - .012, pz - .024], .006, .005, metal);
  for (const side of [-1, 1]) {
    rail([[side * .233, 3.222, 6.536], [side * .253, 3.084, 6.695],
      [side * .273, 2.896, 6.879], [side * .296, 2.686, 7.048]], .013, trim);
    rail([[side * .479, 2.608, 5.408], [side * .481, 2.616, 5.891], [side * .470, 2.580, 6.497],
      [side * .391, 2.631, 7.067], [side * .295, 2.688, 7.049]], .020, trim);
    rail([[side * .234, 3.230, 5.511], [side * .252, 3.242, 6.028], [side * .233, 3.222, 6.531]], .010, trim);


    // Sidewalls close down into the footwell; removable switch trays sit
    // beside the knees, with the paired throttles on the port tray.
    const tray = (pz: number, inner: number, outside: number, y: number): Point[] =>
      [[side * inner, 1.966, pz], [side * inner, y, pz], [side * outside, y + .035, pz],
        [side * outside, 2.586, pz]];
    surface([tray(5.45, .242, .489, 2.227), tray(5.82, .258, .489, 2.224),
      tray(6.15, .250, .484, 2.239), tray(6.46, .233, .468, 2.289), tray(6.738, .290, .423, 2.389)], shell);
    surface([[[side * .489, 1.963, 5.425], [side * .489, 2.586, 5.425]],
      [[side * .484, 1.963, 6.15], [side * .484, 2.586, 6.15]],
      [[side * .423, 1.963, 6.738], [side * .423, 2.52, 6.738]]], shell);
    for (const [pz, x, y, width, len] of [[5.65, .370, 2.263, .181, .216], [5.914, .37, 2.265, .175, .245],
      [6.19, .353, 2.274, .162, .242], [6.438, .347, 2.319, .147, .216]]) {
      box([side * x, y, pz], [width, .016, len], insert);
      for (const edge of [-1, 1]) {
        knob([side * (x + edge * (width / 2 - .011)), y + .01, pz - len / 2 + .022], .005, .006, metal, body, true);
        knob([side * (x + edge * (width / 2 - .011)), y + .01, pz + len / 2 - .022], .005, .006, metal, body, true);
      }
      if (side < 0 && pz === 6.19) continue;
      for (const lane of [-1, 0, 1]) {
        knob([side * (x + lane * .042), y + .015, pz - .034], .012, .013, black, body, true);
        box([side * (x + lane * .042), y + .024, pz - .034], [.002, .002, .013], ivory);
        rail([[side * (x + lane * .036), y + .013, pz + .033], [side * (x + lane * .036), y + .038, pz + .023]], .0035, metal);
      }
      box([side * x, y + .019, pz + .072], [.022, .017, .021], pz > 6.3 ? red : trim);
    }
    box([side * .426, 2.458, 6.509], [.059, .036, .192], trim, body, -.16);
  }
  box([0, 1.958, 6.11], [.53, .055, 1.46], trim);
  box([0, 2.074, 6.753], [.576, .216, .062], trim);
  box([0, 2.277, 5.435], [.965, .660, .070], shell);
  for (const side of [-1, 1]) {
    box([side * .141, 2.046, 6.665], [.101, .036, .087], trim, body, .73);
    box([side * .138, 2.072, 6.639], [.090, .013, .011], metal, body, .73);
  }

  // The front Martin-Baker-style seat, its guide rails and webbing.
  for (const side of [-1, 1]) {
    rail([[side * .178, 2.005, 5.56], [side * .177, 2.412, 5.536], [side * .167, 2.850, 5.434]], .019, metal);
    box([side * .183, 2.154, 5.763], [.048, .164, .353], trim, body, -.05);
    box([side * .161, 2.212, 5.774], [.050, .049, .329], fabric, body, -.05);
    box([side * .104, 2.515, 5.588], [.040, .400, .012], webbing, body, -.22);
    box([side * .104, 2.335, 5.628], [.054, .065, .023], metal, body, -.22);
  }
  box([0, 2.126, 5.772], [.398, .092, .429], trim);
  box([0, 2.19, 5.785], [.310, .082, .373], fabric, body, -.075);
  box([0, 2.432, 5.586], [.365, .501, .121], trim, body, -.26);
  box([0, 2.419, 5.655], [.281, .371, .061], fabric, body, -.26);
  box([0, 2.768, 5.455], [.272, .189, .157], black, body, -.15);
  box([0, 2.754, 5.542], [.198, .096, .034], fabric, body, -.15);
  for (const side of [-1, 1]) {
    const points: Point[] = [[side * .014, 2.848, 5.522], [side * .030, 2.925, 5.507],
      [side * .065, 2.946, 5.497], [side * .091, 2.912, 5.500], [side * .103, 2.852, 5.522]];
    rail(points, .010, yellow);
    rail(points.slice(1, 3), .011, black);
  }

  const stick = mount("phantom-control-stick", [0, 2.037, 6.347]);
  knob([0, 2.06, 6.347], .060, .049, black, body, true);
  rail([[0, 0, 0], [0, .14, .003], [0, .212, -.022], [.006, .27, -.045]], .014, black, stick);
  box([.008, .277, -.047], [.040, .099, .052], black, stick, -.24);
  box([.009, .327, -.053], [.072, .027, .045], trim, stick, -.15);
  knob([.024, .341, -.053], .010, .011, black, stick, true);
  knob([-.017, .343, -.048], .009, .011, red, stick, true);

  box([-.353, 2.284, 6.185], [.165, .037, .230], trim);
  const throttles = [-.391, -.331].map((x, i) => {
    const lever = mount(i ? "phantom-starboard-throttle" : "phantom-port-throttle", [x, 2.306, 6.179]);
    box([x, 2.304, 6.184], [.026, .008, .186], black);
    rail([[0, 0, 0], [0, .076, -.005], [0, .118, .014]], .012, metal, lever);
    box([0, .126, .021], [.050, .034, .095], black, lever, -.13);
    knob([0, .131, -.030], .009, .008, i ? ivory : red, lever);
    return lever;
  });

  const meshes: Mesh[] = [];
  for (const [parent, palette] of batches) {
    for (const [material, parts] of palette) {
      const mesh = parts.length === 1 ? parts[0] : Mesh.MergeMeshes(parts, true, true)!;
      mesh.name = `${parent.name}-${material.name}`;
      mesh.material = material;
      mesh.parent = parent;
      meshes.push(mesh);
    }
  }
  return { meshes, radarMount, stick, throttles };
}
