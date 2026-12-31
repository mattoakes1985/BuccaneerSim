/** Front station in the player model's metres, +X starboard, +Y up, +Z forward. */
import { Curve3 } from "@babylonjs/core/Maths/math.path.js";
import { Color3 } from "@babylonjs/core/Maths/math.color.js";
import { Vector3 } from "@babylonjs/core/Maths/math.vector.js";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial.js";
import { Mesh } from "@babylonjs/core/Meshes/mesh.js";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder.js";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode.js";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData.js";
import type { Scene } from "@babylonjs/core/scene.js";

import { centrePaneEdge, SIGHT_CRADLE, WINDSCREEN_BROW, type CockpitPoint as Point } from "./phantomWindscreen.ts";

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
    material.specularColor = new Color3(.025, .025, .025);
    material.specularPower = 36;
    material.backFaceCulling = false;
    return material;
  };
  const shell = finish("shell", [76, 84, 86]);
  const panel = finish("panel", [127, 130, 125]);
  const trim = finish("trim", [58, 65, 69]);
  const black = finish("coaming", [39, 44, 47]);
  const insert = finish("switch-panels", [58, 65, 66]);
  const metal = finish("hardware", [112, 116, 116]);
  const worn = finish("worn-edge", [145, 150, 147]);
  const glassSeat = finish("sight-shoe", [61, 66, 64]);
  const seal = finish("canopy-seals", [37, 39, 36]);
  const liner = finish("wall-liners", [65, 68, 62]);
  const ivory = finish("indices", [199, 190, 160]);
  const red = finish("red-controls", [156, 47, 37]);
  const yellow = finish("yellow-controls", [203, 160, 53]);
  const fabric = finish("seat-cushion", [87, 89, 64]);
  const webbing = finish("harness", [153, 146, 115]);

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

  function rail(points: Point[], radius: number, material: StandardMaterial, parent = body, curved = false) {
    const path = points.map(point => Vector3.FromArray(point));
    part(MeshBuilder.CreateTube("cockpit-rail", {
      path: curved ? Curve3.CreateCatmullRomSpline(path, 3, false).getPoints() : path,
      radius, tessellation: 8, cap: Mesh.CAP_ALL,
    }, scene), material, parent);
  }

  function knob(at: Point, radius: number, height: number, material: StandardMaterial, parent = body, upright = false) {
    const mesh = MeshBuilder.CreateCylinder("cockpit-knob", {
      diameterTop: radius * 1.7, diameterBottom: radius * 2, height, tessellation: radius < .006 ? 6 : 12,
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

  const radarMount = mount("phantom-radar-mount", PHANTOM_RADAR_BAY.center);

  // The real nose rises into the fixed windscreen. This is the padding
  // and instrument shelf inside that skin, ending at the windscreen feet.
  const hood: Point[][] = [
    [[-.392, 2.595, 6.722], [-.290, 2.669, 6.715], [-.161, 2.754, 6.717], [0, 2.776, 6.718],
      [.161, 2.754, 6.717], [.290, 2.669, 6.715], [.392, 2.595, 6.722]],
    [[-.386, 2.598, 6.805], [-.284, 2.672, 6.819], [-.152, 2.751, 6.828], [0, 2.764, 6.833],
      [.152, 2.751, 6.828], [.284, 2.672, 6.819], [.386, 2.598, 6.805]],
    [[-.367, 2.557, 6.929], [-.266, 2.621, 6.941], [-.142, 2.679, 6.947], [0, 2.699, 6.949],
      [.142, 2.679, 6.947], [.266, 2.621, 6.941], [.367, 2.557, 6.929]],
  ];
  surface(hood, black);
  rail(hood[0], .012, black, body, true);
  rail(hood[0].map(([x, y, z]) => [x * .985, y - .014, z + .008]), .004, liner, body, true);
  // Boxed reflector projector and its bolted shoe. The glass occupies the
  // same cradle coordinates by construction; the shoulders are physical.
  const shoe = SIGHT_CRADLE;
  box([0, 2.812, 6.681], [.198, .044, .118], black);
  box([0, 2.833, 6.630], [.177, .034, .102], glassSeat);
  box([0, shoe.y - .004, shoe.z], [.164, .019, shoe.depth], worn);
  box([0, shoe.y + .002, shoe.z + .016], [.146, .009, .014], black);
  for (const side of [-1, 1]) {
    box([side * (shoe.halfWidth + .004), shoe.y + .013, shoe.z + .007], [.017, .031, .032], glassSeat);
    knob([side * .074, shoe.y - .006, shoe.z - .029], .005, .005, worn);
    rail([[side * .089, 2.797, 6.698], [side * .086, 2.835, 6.655]], .006, metal);
    // Close the space between the radar trough and the instrument shoulders.
    surface([
      [[side * .133, 2.754, 6.721], [side * .281, 2.669, 6.720], [side * .391, 2.595, 6.728]],
      [[side * .133, 2.656, 6.788], [side * .287, 2.650, 6.788], [side * .400, 2.573, 6.790]],
    ], black);
  }

  // Behind the flight instruments the window frame mates to a curved
  // canopy sill. The rising profile follows the licensed player shell.
  const sill = [[5.10, .445, 2.941], [5.36, .461, 2.907], [5.68, .465, 2.862],
    [6.03, .466, 2.801], [6.25, .464, 2.766], [6.47, .462, 2.745],
    [6.69, .432, 2.690], [6.96, .416, 2.632]] as const;
  // A rolled brow and its continuous double lip read as a single arch,
  // with the flat centre pane framed below and the curved quarters outside.
  const arch = Curve3.CreateCatmullRomSpline(WINDSCREEN_BROW.map(p => Vector3.FromArray(p)), 3, false)
    .getPoints().map(p => [p.x, p.y, p.z] as Point);
  surface([arch.map(([x, y, z]) => [x * 1.012, y + .012, z + .020]),
    arch.map(([x, y, z]) => [x * 1.010, y + .006, z - .039]),
    arch.map(([x, y, z]) => [x * .970, y - .034, z - .043]),
    arch.map(([x, y, z]) => [x * .950, y - .048, z - .002])], trim);
  rail(arch.map(([x, y, z]) => [x * 1.013, y + .008, z - .037]), .0044, worn);
  rail(arch.map(([x, y, z]) => [x * .972, y - .030, z - .043]), .0054, seal);
  for (const [x, y, z] of arch.slice(1, -1)) {
    knob([x * .982, y - .015, z - .045], .0034, .003, worn);
    box([x * .982, y - .014, z - .047], [.003, .0009, .001], seal);
  }

  // Top bracket, demist duct, shoulder fittings and the small upper-right
  // compass housing. They attach to the bow and flank the clear centre.
  box([0, 3.027, 6.603], [.110, .021, .040], black, body, .11);
  box([-.151, 3.012, 6.599], [.123, .037, .030], liner, body, .13);
  for (const x of [-.186, -.153, -.120]) {
    knob([x, 3.008, 6.580], .009, .008, seal);
    box([x, 3.012, 6.575], [.003, .008, .002], worn);
  }
  box([.169, 2.995, 6.602], [.069, .074, .048], black, body, .14);
  box([.170, 2.997, 6.573], [.056, .060, .012], panel, body, .14);
  knob([.170, 2.997, 6.564], .020, .008, black);
  for (const x of [.157, .166, .175, .184]) {
    box([x, 2.995, 6.559], [.002, .008, .001], liner);
  }
  box([.170, 3.010, 6.558], [.0025, .012, .002], ivory);
  rail([[-.245, 2.945, 6.589], [-.218, 2.979, 6.576], [-.153, 3.006, 6.579]], .006, metal, body, true);
  for (const side of [-1, 1]) {
    const post = centrePaneEdge(side);
    surface([post.map(([x, y, z]) => [x - .014, y, z]),
      post.map(([x, y, z]) => [x + .014, y, z]),
      post.map(([x, y, z]) => [x + .014, y - .017, z - .018]),
      post.map(([x, y, z]) => [x - .014, y - .017, z - .018])], trim);
    rail(post.map(([x, y, z]) => [x, y - .014, z - .020]), .006, seal, body, true);
    rail([[side * .129, 3.006, 6.568], [side * .150, 2.951, 6.669],
      [side * .183, 2.851, 6.842]], .0048, metal, body, true);
    box([side * .148, 2.932, 6.741], [.041, .051, .033], black, body, .22);
    knob([side * .152, 2.935, 6.721], .010, .008, metal);
    surface(sill.map(([z, x, y]): Point[] => [
      [side * (x - .069), y - .075, z], [side * (x - .060), y - .020, z],
      [side * (x - .026), y + .002, z], [side * (x + .009), y - .012, z],
      [side * (x + .013), y - .095, z],
    ]), black);
    rail(sill.map(([z, x, y]) => [side * (x - .020), y + .003, z]), .007, seal, body, true);
    // Riveted side skins connect the sill to the console tray instead of
    // opening onto the sky. The lower panels angle in around the pilot.
    surface(sill.map(([z, x, y]): Point[] => [
      [side * (x - .057), y - .061, z], [side * (x - .049), y - .157, z],
      [side * (x - .029), Math.min(2.345, y - .13), z], [side * (x - .057), 1.979, z],
    ]), liner);
    for (const [z, x, y] of sill.slice(0, -1)) {
      knob([side * (x - .056), y - .051, z + .038], .0047, .006, metal);
      knob([side * (x - .056), y - .051, z + .100], .0047, .006, trim);
    }
    rail([[side * .323, 2.755, 5.44], [side * .328, 2.648, 5.90],
      [side * .336, 2.533, 6.25], [side * .348, 2.441, 6.53]], .006, seal, body, true);
    // Stiffeners and bolted access covers catch light just under the
    // sill. The side lining carries them through to the rear bulkhead.
    for (const [z, x, y] of [[5.47, .414, 2.714], [5.89, .420, 2.643], [6.28, .422, 2.574]]) {
      surface([
        [[side * x, y + .056, z - .123], [side * x, y + .042, z + .112]],
        [[side * (x - .015), y - .062, z - .123], [side * (x - .016), y - .075, z + .112]],
      ], insert);
      for (const dz of [-.103, .089]) {
        knob([side * (x - .005), y + .038, z + dz], .0045, .003, metal, body, true);
      }
    }
    rail([[side * .391, 2.637, 5.28], [side * .411, 2.568, 5.67], [side * .418, 2.516, 6.00],
      [side * .414, 2.486, 6.36], [side * .399, 2.434, 6.61]], .0055, metal, body, true);
    // Interior canopy latch lever and boss on the starboard sill.
    if (side > 0) {
      box([.337, 2.608, 6.049], [.050, .047, .086], trim, body, -.12);
      rail([[.316, 2.629, 6.073], [.305, 2.683, 6.047], [.311, 2.725, 5.973]], .009, black);
      box([.310, 2.731, 5.955], [.041, .018, .043], black, body, -.17);
    }

    // Sidewalls close down into the footwell; removable switch trays sit
    // beside the knees, with the paired throttles on the port tray.
    const tray = (pz: number, inner: number, outside: number, y: number): Point[] =>
      [[side * inner, 1.966, pz], [side * inner, y, pz], [side * outside, y + .035, pz],
        [side * outside, pz < 6.60 ? 2.586 : 2.453, pz]];
    surface([tray(5.22, .230, .426, 2.227), tray(5.82, .251, .432, 2.224),
      tray(6.15, .243, .431, 2.239), tray(6.46, .281, .426, 2.265), tray(6.738, .376, .433, 2.261)], shell);
    for (const [pz, x, y, width, len] of [[5.55, .302, 2.261, .128, .225], [5.83, .302, 2.260, .130, .245],
      [6.15, .302, 2.274, .134, .264], [6.448, .352, 2.307, .100, .211]]) {
      box([side * x, y, pz], [width, .016, len], insert);
      for (const edge of [-1, 1]) {
        knob([side * (x + edge * (width / 2 - .011)), y + .01, pz - len / 2 + .022], .005, .006, metal, body, true);
        knob([side * (x + edge * (width / 2 - .011)), y + .01, pz + len / 2 - .022], .005, .006, metal, body, true);
      }
      if (side < 0 && pz === 6.15) continue;
      for (const lane of [-1, 0, 1]) {
        knob([side * (x + lane * .038), y + .015, pz - .034], .012, .013, black, body, true);
        box([side * (x + lane * .038), y + .024, pz - .034], [.002, .002, .013], ivory);
        rail([[side * (x + lane * .034), y + .013, pz + .033], [side * (x + lane * .034), y + .038, pz + .023]], .0035, metal);
      }
      box([side * x, y + .019, pz + .072], [.022, .017, .021], pz > 6.3 ? red : trim);
    }
    box([side * .358, 2.452, 6.492], [.031, .032, .161], trim, body, -.16);
  }
  box([0, 1.958, 6.11], [.53, .055, 1.46], trim);
  box([0, 2.074, 6.753], [.576, .216, .062], trim);
  // Canted aft pressure bulkhead, seat rails and canopy hinge cover.
  surface([
    [[-.448, 1.968, 5.386], [-.446, 2.277, 5.333], [-.441, 2.694, 5.246], [-.442, 2.931, 5.202]],
    [[.448, 1.968, 5.386], [.446, 2.277, 5.333], [.441, 2.694, 5.246], [.442, 2.931, 5.202]],
  ], shell);
  box([0, 2.919, 5.246], [.882, .073, .146], trim, body, -.14);
  for (const side of [-1, 1]) {
    box([side * .266, 2.581, 5.285], [.114, .224, .042], liner, body, -.22);
    rail([[side * .319, 2.861, 5.243], [side * .318, 2.640, 5.313],
      [side * .306, 2.436, 5.389], [side * .283, 2.324, 5.492]], .009, seal, body, true);
    box([side * .242, 2.904, 5.235], [.068, .050, .065], black, body, -.14);
  }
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

  box([-.302, 2.284, 6.185], [.126, .037, .230], trim);
  const throttles = [-.331, -.278].map((x, i) => {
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
