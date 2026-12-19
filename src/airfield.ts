/**
 * Lossiemouth runway 05/23 dressed so it can be found and landed on: markings, lights, a two-bar
 * VASI at each end and a landmark tower. The runway position and length are mapped; the markings
 * follow general practice and the taxiway, apron, tower and light layout are invented.
 */
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { Scene } from "@babylonjs/core/scene";
import { VASI_BARS, vasiIsWhite } from "./vasi";
import { region } from "./regions.ts";
const manifest = region.manifest;

const { lengthMetres: LENGTH, headingRadians: HEADING, elevationMetres } = manifest.runway;
const HALF = LENGTH / 2;
const TOP = elevationMetres + 0.25;
/** Runway frame (along towards the 23 end, across to the right of that) to world x, z. */
export function runwayPoint(along: number, across: number): { x: number; z: number } {
  return { x: Math.sin(HEADING) * along + Math.cos(HEADING) * across, z: Math.cos(HEADING) * along - Math.sin(HEADING) * across };
}

export const runwayHeading = (): number => HEADING;

/** Mown grass, taxiway and apron, painted into a ground chunk whose south-west corner is given. */
export function paintAirfield(context: CanvasRenderingContext2D, originX: number, originZ: number, scale: number, layer: "grass" | "concrete"): void {
  const area = (along0: number, along1: number, across0: number, across1: number): void => {
    context.beginPath();
    [[along0, across0], [along1, across0], [along1, across1], [along0, across1]].forEach(([a, b], n) => {
      const p = runwayPoint(a, b);
      if (n) context.lineTo((p.x - originX) * scale, (p.z - originZ) * scale);
      else context.moveTo((p.x - originX) * scale, (p.z - originZ) * scale);
    });
    context.closePath();
    context.fill();
  };
  if (layer === "grass") {
    context.fillStyle = "rgb(112,132,70)";
    area(-HALF - 320, HALF + 320, -170, 330);
    return;
  }
  context.fillStyle = "rgb(168,166,156)";
  area(-HALF - 60, -HALF, -23, 23); // overruns
  area(HALF, HALF + 60, -23, 23);
  area(-HALF + 20, HALF - 20, 150, 173); // parallel taxiway
  for (const along of [-HALF + 20, 0, HALF - 43]) area(along, along + 23, 20, 173);
  area(-260, 260, 173, 290); // apron
}

const SEGMENTS: Record<string, string> = { "0": "abcdef", "2": "abged", "3": "abgcd", "5": "afgcd" };

export function createAirfield(scene: Scene): { update: (eye: Vector3) => void } {
  const material = (name: string, colour: Color3, glow = false): StandardMaterial => {
    const m = new StandardMaterial(name, scene);
    m.specularColor = Color3.Black();
    if (glow) { m.disableLighting = true; m.emissiveColor = colour; }
    else m.diffuseColor = colour;
    return m;
  };
  const asphalt = material("runway-material", new Color3(0.27, 0.275, 0.28));
  const paint = material("runway-paint", new Color3(0.95, 0.95, 0.9));
  paint.emissiveColor = new Color3(0.25, 0.25, 0.24);
  paint.zOffset = -2;

  /** A flat slab in the runway frame. */
  const slab = (along: number, across: number, width: number, depth: number, y: number, m: StandardMaterial, height = 0.04): Mesh => {
    const mesh = MeshBuilder.CreateBox("airfield", { width, height, depth }, scene);
    const p = runwayPoint(along, across);
    mesh.position.copyFromFloats(p.x, y, p.z);
    mesh.rotation.y = HEADING;
    mesh.material = m;
    return mesh;
  };
  slab(0, 0, 46, LENGTH, TOP - 0.25, asphalt, 0.5);

  // Worn, rubber-streaked touchdown zones read darker than the rest of the surface.
  const rubber = material("runway-rubber", new Color3(0.14, 0.145, 0.15));
  rubber.zOffset = -1;
  for (const end of [-1, 1]) slab(end * (HALF - 420), 0, 9, 330, TOP + 0.02, rubber);

  const marks: Mesh[] = [];
  const mark = (along: number, across: number, width: number, depth: number): void => { marks.push(slab(along, across, width, depth, TOP + 0.04, paint)); };
  for (const side of [-1, 1]) mark(0, side * 21.5, 1.2, LENGTH - 10);
  for (let along = -HALF + 130; along < HALF - 130; along += 50) mark(along, 0, 0.9, 28);
  for (const end of [-1, 1]) {
    // "inward" runs from this threshold along the runway; "right" is the arriving pilot's right.
    const at = (fromThreshold: number, right: number, width: number, depth: number): void => mark(end * (HALF - fromThreshold), -end * right, width, depth);
    for (let n = 0; n < 6; n += 1) for (const side of [-1, 1]) at(22, side * (3.5 + n * 3), 1.8, 30);
    for (const side of [-1, 1]) {
      at(300, side * 10, 7, 45);
      for (const from of [150, 450]) at(from, side * 10, 3, 22);
    }
    [...(end < 0 ? "05" : "23")].forEach((digit, index) => {
      const centre = index ? 5 : -5;
      for (const segment of SEGMENTS[digit]) {
        const [x, y, w, d] = ({
          a: [0, 8, 6, 1.6], b: [2.6, 4, 1.6, 8], c: [2.6, -4, 1.6, 8], d: [0, -8, 6, 1.6],
          e: [-2.6, -4, 1.6, 8], f: [-2.6, 4, 1.6, 8], g: [0, 0, 6, 1.6],
        } as Record<string, number[]>)[segment];
        at(62 + y, centre + x, w, d);
      }
    });
  }
  Mesh.MergeMeshes(marks, true, true);

  // Lights are grown with distance so that they stay visible, as bright point sources do.
  const lamps: Array<{ mesh: Mesh; size: number }> = [];
  const lamp = (along: number, across: number, m: StandardMaterial, size: number): Mesh => {
    const mesh = MeshBuilder.CreateSphere("airfield-light", { diameter: 1, segments: 4 }, scene);
    const p = runwayPoint(along, across);
    mesh.position.copyFromFloats(p.x, TOP + 0.8, p.z);
    mesh.material = m;
    lamps.push({ mesh, size });
    return mesh;
  };
  const white = material("light-white", new Color3(1, 0.96, 0.8), true);
  const green = material("light-green", new Color3(0.2, 1, 0.35), true);
  const red = material("light-red", new Color3(1, 0.08, 0.05), true);
  for (let along = -HALF; along <= HALF + 1; along += LENGTH / 22) for (const side of [-1, 1]) lamp(along, side * 25, white, 0.7);
  const vasi: Array<{ mesh: Mesh; end: number; degrees: number }> = [];
  for (const end of [-1, 1]) {
    for (let across = -22; across <= 22; across += 5.5) lamp(end * (HALF + 2), across, green, 0.7);
    for (let out = 90; out <= 390; out += 60) lamp(end * (HALF + out), 0, white, 0.8);
    for (const across of [-12, -6, 6, 12]) lamp(end * (HALF + 270), across, white, 0.8);
    for (const bar of VASI_BARS) for (const side of [-1, 1]) for (let n = 0; n < 3; n += 1) {
      const mesh = lamp(end * (HALF - bar.fromThreshold), side * (30 + n * 3.5), red, 1.6);
      vasi.push({ mesh, end, degrees: bar.degrees });
    }
  }

  // Taxiways and apron as real surfaces, so their edges and markings stay crisp at low level where the painted ground blurs.
  const taxiAsphalt = material("taxiway-material", new Color3(0.3, 0.305, 0.31));
  const concrete = material("apron-material", new Color3(0.5, 0.5, 0.48));
  const yellow = material("taxi-yellow", new Color3(0.95, 0.78, 0.1));
  yellow.emissiveColor = new Color3(0.28, 0.22, 0.03);
  yellow.zOffset = -3;
  concrete.zOffset = -1;
  taxiAsphalt.zOffset = -1;
  const surfaces: Mesh[] = [];
  const flat = (along: number, across: number, width: number, depth: number, m: StandardMaterial, rise = 0): Mesh => slab(along, across, width, depth, TOP + 0.1 + rise, m, 0.08);
  const taxiways: Array<[number, number, number, number]> = [[0, 161.5, 23, LENGTH - 40]]; // along, across, width, depth
  for (const along of [-HALF + 31.5, 11.5, HALF - 31.5]) taxiways.push([along, 96.5, 153, 23]);
  const taxiLines: Mesh[] = [];
  for (const [along, across, width, depth] of taxiways) {
    surfaces.push(flat(along, across, width, depth, taxiAsphalt));
    // Centreline: along the long axis of each strip.
    taxiLines.push(width < depth ? slab(along, across, 0.35, depth - 4, TOP + 0.2, yellow) : slab(along, across, width - 4, 0.35, TOP + 0.2, yellow));
  }
  for (const along of [-HALF + 31.5, 11.5, HALF - 31.5]) {
    // Double holding line short of the runway, and a curve-in of the centreline onto the parallel taxiway.
    for (const offset of [0, 1.1]) taxiLines.push(slab(along, 24.5 + offset, 0.3, 20, TOP + 0.2, yellow));
  }
  surfaces.push(flat(0, 231.5, 117, 520, concrete, 0.01));
  // Concrete panel joints on the apron.
  const joints = material("apron-joint", new Color3(0.36, 0.36, 0.34));
  joints.zOffset = -2;
  for (let along = -250; along <= 250; along += 20) taxiLines.push(slab(along, 231.5, 117, 0.12, TOP + 0.17, joints));
  for (let across = 180; across <= 285; across += 20) taxiLines.push(slab(0, across, 0.12, 520, TOP + 0.17, joints));
  // Stand lead-in lines to each parked aircraft, running out to the taxiway.
  for (const spot of [-190, -140, -95, -40, 55, 105, 155, 195]) taxiLines.push(slab(spot + 4, 190, 36, 0.3, TOP + 0.2, yellow));
  // MergeMeshes keeps one material, so merge each material's meshes separately.
  const mergeByMaterial = (meshes: Mesh[]): void => {
    const groups = new Map<unknown, Mesh[]>();
    for (const mesh of meshes) groups.set(mesh.material, [...(groups.get(mesh.material) ?? []), mesh]);
    for (const group of groups.values()) Mesh.MergeMeshes(group, true, true);
  };
  mergeByMaterial(taxiLines);
  mergeByMaterial(surfaces);

  // Control tower (invented position and form): a stepped base, a tall shaft, a wide glazed visual control room
  // under a flat roof with a balcony, and a radar and aerial mast, all in the usual red and white.
  const towerWhite = material("tower-white", new Color3(0.9, 0.9, 0.86));
  const towerRed = material("tower-red", new Color3(0.75, 0.1, 0.07));
  const glass = material("tower-glass", new Color3(0.1, 0.17, 0.2));
  glass.specularColor = new Color3(0.5, 0.55, 0.6);
  const grey = material("tower-grey", new Color3(0.45, 0.46, 0.48));
  const TX = 0, TZ = 316;
  slab(TX, TZ, 26, 26, TOP + 2, towerWhite, 4); // entrance block
  slab(TX, TZ, 20, 20, TOP + 5, grey, 2);
  for (let n = 0; n < 4; n += 1) slab(TX, TZ, 7, 7, TOP + 8 + n * 5, n % 2 ? towerWhite : towerRed, 5); // shaft
  slab(TX, TZ, 20, 20, TOP + 28.5, towerWhite, 2); // gallery floor
  slab(TX, TZ, 19, 19, TOP + 31.7, glass, 4.4); // glazed cab
  for (const side of [-1, 1]) for (const edge of [-1, 1]) {
    slab(TX + side * 9.6, TZ + edge * 9.6, 0.5, 0.5, TOP + 31.7, towerWhite, 4.4); // corner posts
  }
  slab(TX, TZ, 22, 22, TOP + 34.4, towerWhite, 1.2); // overhanging roof
  slab(TX, TZ, 22.4, 22.4, TOP + 29.9, grey, 0.35); // balcony rail
  slab(TX + 4, TZ - 3, 0.5, 0.5, TOP + 38, grey, 7); // aerial mast
  slab(TX - 4, TZ + 3, 6, 0.5, TOP + 36.5, grey, 1.5); // radar head
  slab(TX - 4, TZ + 3, 0.6, 0.6, TOP + 35.6, grey, 1.8);
  const beacon = slab(TX + 4, TZ - 3, 0.9, 0.9, TOP + 41.8, red, 0.9);
  beacon.material = red;

  // Hangars behind the apron (invented): long, low, arched.
  const hangarMat = material("hangar", new Color3(0.36, 0.38, 0.4));
  const doorMat = material("hangar-door", new Color3(0.25, 0.3, 0.28));
  for (const along of [-170, 170]) {
    slab(along, 300, 46, 70, TOP + 5, hangarMat, 10);
    const arch = new TransformNode("hangar-arch", scene);
    const hp = runwayPoint(along, 300);
    arch.position.copyFromFloats(hp.x, TOP + 10, hp.z);
    arch.rotation.y = HEADING;
    const roof = MeshBuilder.CreateCylinder("hangar-roof", { diameter: 46, height: 70, tessellation: 24, arc: 0.5, sideOrientation: Mesh.DOUBLESIDE }, scene);
    roof.rotation.x = Math.PI / 2;
    roof.rotation.y = Math.PI / 2;
    roof.parent = arch;
    roof.material = hangarMat;
    slab(along, 276.8, 0.6, 56, TOP + 6, doorMat, 12);
  }

  return {
    update: (eye) => {
      for (const { mesh, size } of lamps) {
        const distance = Math.hypot(mesh.position.x - eye.x, mesh.position.y - eye.y, mesh.position.z - eye.z);
        mesh.scaling.setAll(Math.max(size, distance * size * 0.0017));
      }
      for (const { mesh, end, degrees } of vasi) {
        // Visible only from the approach side of this end.
        const along = eye.x * Math.sin(HEADING) + eye.z * Math.cos(HEADING);
        const arriving = (along - mesh.position.x * Math.sin(HEADING) - mesh.position.z * Math.cos(HEADING)) * end > 0;
        mesh.setEnabled(arriving);
        const distance = Math.hypot(eye.x - mesh.position.x, eye.z - mesh.position.z);
        mesh.material = vasiIsWhite(eye.y - mesh.position.y, distance, degrees) ? white : red;
      }
    },
  };
}
