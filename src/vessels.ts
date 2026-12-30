/** Close-range ship models, their wakes, and their deck fittings. Built from code; no outside assets. */
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector2, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import type { Scene } from "@babylonjs/core/scene";
import type { Atmosphere } from "./atmosphere";
import { createBowSpray } from "./bowSpray";
import { hullPaint } from "./hullPaint";
import { Swell } from "./swell";
import { createShipFire } from "./shipFire";
import type { ShipKind, ShipMotion } from "./fleet";
import { attitude, undamaged, type ShipDamage } from "./shipDamage";

const paint = (scene: Scene, name: string, colour: Color3, emissive = 0): StandardMaterial => {
  const material = new StandardMaterial(name, scene);
  material.diffuseColor = colour;
  material.specularColor = new Color3(0.12, 0.12, 0.12);
  material.emissiveColor = colour.scale(emissive);
  material.backFaceCulling = false;
  material.twoSidedLighting = true;
  return material;
};

const rgb = (r: number, g: number, b: number): Color3 => new Color3(r, g, b);
const C = {
  grey: rgb(0.42, 0.45, 0.47), navy: rgb(0.4, 0.44, 0.47), navyDark: rgb(0.27, 0.3, 0.33), red: rgb(0.42, 0.1, 0.08),
  white: rgb(0.82, 0.82, 0.78), dark: rgb(0.06, 0.07, 0.08), deck: rgb(0.3, 0.27, 0.22), rail: rgb(0.6, 0.6, 0.58),
  black: rgb(0.08, 0.08, 0.09), rust: rgb(0.27, 0.2, 0.15), blue: rgb(0.1, 0.2, 0.4), yellow: rgb(0.75, 0.62, 0.1),
};

/** Hull stations from stern to bow: [z, half beam, deck height]. */
type Stations = number[][];

// The foam and spray should start at the waterline, aft of the flared bow.
function stemRake(z: number, length: number, depth: number) {
  return Math.max(0, (z / length - .29) / .21) * depth * .52;
}

interface Spec {
  length: number; beam: number; keel: number; stations: Stations;
  topside: Color3; bottom: Color3; deck: Color3;
  build: (k: Kit) => void;
}

/** Builds one ship at the origin from lofted hull surfaces and boxes, then merges by material for few draw calls. */
export class Kit {
  readonly root: Mesh;
  private readonly materials = new Map<string, StandardMaterial>();
  private readonly parts: Mesh[] = [];
  constructor(readonly scene: Scene, readonly name: string, private readonly kind?: ShipKind) { this.root = new Mesh(name, scene); }

  private material(colour: Color3, glow = 0): StandardMaterial {
    const key = `${colour.r.toFixed(3)}${colour.g.toFixed(3)}${colour.b.toFixed(3)}${glow}`;
    let found = this.materials.get(key);
    if (!found) { found = paint(this.scene, `${this.name}-${key}`, colour, glow); this.materials.set(key, found); }
    return found;
  }
  private take(mesh: Mesh, colour: Color3, glow = 0): Mesh {
    if (this.kind) {
      // Batch all deck fittings together. The carrier retains its separate emissive lights.
      const colors = new Float32Array(mesh.getTotalVertices() * 4);
      for (let i = 0; i < colors.length; i += 4) {
        colour.toArray(colors, i);
        colors[i + 3] = 1;
      }
      mesh.setVerticesData("color", colors);
      mesh.material = this.material(Color3.White(), .055);
    } else mesh.material = this.material(colour, glow);
    this.parts.push(mesh);
    return mesh;
  }
  spar(a: number[], b: number[], width: number, colour: Color3) {
    const [x, y, z] = a, dx = b[0] - x, dy = b[1] - y, dz = b[2] - z;
    const bar = this.box(width, width, Math.hypot(dx, dy, dz), x + dx/2, y + dy/2, z + dz/2, colour);
    bar.rotation.set(-Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(dx, dz), 0);
  }
  dome(diameter: number, x: number, y: number, z: number, colour: Color3) {
    const mesh = MeshBuilder.CreateSphere("dome", { diameter, segments: 6 }, this.scene);
    mesh.position.set(x, y, z);
    return this.take(mesh, colour);
  }
  box(w: number, h: number, d: number, x: number, y: number, z: number, colour: Color3, glow = 0): Mesh {
    const mesh = MeshBuilder.CreateBox(`${this.name}-box`, { width: w, height: h, depth: d }, this.scene);
    mesh.position.copyFromFloats(x, y, z);
    return this.take(mesh, colour, glow);
  }
  tube(diameter: number, height: number, x: number, y: number, z: number, colour: Color3, tessellation = 10): Mesh {
    const mesh = MeshBuilder.CreateCylinder(`${this.name}-tube`, { diameter, height, tessellation }, this.scene);
    mesh.position.copyFromFloats(x, y, z);
    return this.take(mesh, colour);
  }
  /** A cylinder lying along the ship (a gun barrel, a pipe). */
  barrel(diameter: number, length: number, x: number, y: number, z: number, colour: Color3): Mesh {
    const mesh = this.tube(diameter, length, x, y, z, colour);
    mesh.rotation.x = Math.PI / 2;
    return mesh;
  }
  loft(rows: Vector3[][], colour: Color3): void {
    this.take(MeshBuilder.CreateRibbon(`${this.name}-loft`, { pathArray: rows, sideOrientation: Mesh.DEFAULTSIDE }, this.scene), colour);
  }
  hull(spec: Spec): void {
    const row = (side: number, across: number, height: (deck: number) => number): Vector3[] =>
      spec.stations.map(([at, beam, deck]) => {
        const y = height(deck);
        // Rake the stem back below the bow and flare the sides above the water.
        const rake = this.kind ? stemRake(at, spec.length, Math.min(deck - y, deck)) : 0;
        return new Vector3(side * beam * across, y, at - rake);
      });
    const k = spec.keel;
    const plating: Mesh[] = [];
    const water = this.kind ? -.35 : .6;
    const width = this.kind ? .94 : 1;
    for (const side of [-1, 1]) {
      const rows = [row(side, 1, d => d), row(side, width, () => water)];
      if (this.kind) {
        const uvs = rows.flatMap((path, i) => path.map((_, j) =>
          new Vector2(.5 + side * spec.stations[j][0] / spec.length, (side > 0 ? 1 : .5) - i * .5)));
        const shell = MeshBuilder.CreateRibbon("plating", { pathArray: rows, uvs }, this.scene);
        shell.material = hullPaint(this.scene, this.kind);
        plating.push(shell);
      } else this.loft(rows, spec.topside);
      this.loft([rows[1], row(side, .93, () => -.32*k), row(side, .7, () => -.84*k), row(side, .2, () => -k)], spec.bottom);
    }
    if (plating.length) {
      const sides = Mesh.MergeMeshes(plating)!;
      sides.isPickable = false;
      sides.parent = this.root;
    }
    const edge = this.kind ? 1 : .98;
    this.loft([row(-1, edge, d => d), row(1, edge, d => d)], spec.deck);
    // The flat transom closes the stern.
    const [z, beam, deck] = spec.stations[0];
    const across = (width: number, height: number): Vector3[] => [new Vector3(-beam * width, height, z), new Vector3(beam * width, height, z)];
    this.loft([across(1, deck), across(width, water)], spec.topside);
    this.loft([across(width, water), across(0.93, -0.32 * k), across(0.7, -0.84 * k), across(0.2, -k)], spec.bottom);
  }
  /** Merge everything of one material into one mesh. */
  finish(): Mesh {
    const byMaterial = new Map<unknown, Mesh[]>();
    for (const part of this.parts) {
      if (!byMaterial.has(part.material)) byMaterial.set(part.material, []);
      byMaterial.get(part.material)!.push(part);
    }
    for (const group of byMaterial.values()) {
      const merged = Mesh.MergeMeshes(group, true, true, undefined, false, false);
      if (merged) { merged.parent = this.root; merged.isPickable = false; }
    }
    return this.root;
  }
}

/** Stations are chosen for each class; widths and decks in metres. */
const COASTER: Stations = [
  [-44, 6.2, 6.0], [-40, 7.4, 6.0], [-30, 8.0, 6.0], [-10, 8.0, 6.1], [10, 8.0, 6.3], [26, 7.4, 6.8],
  [36, 5.6, 7.7], [41, 3.4, 8.6], [44, 0, 9.4],
];
const FRIGATE: Stations = [
  [-56, 5.2, 4.5], [-48, 6.4, 4.5], [-30, 7.2, 4.6], [-5, 7.4, 4.8], [20, 7.0, 5.2], [36, 6.0, 6.6], [46, 4.2, 7.2], [52, 2.0, 7.4], [56, 0, 7.6],
];
const TANKER: Stations = [
  [-90, 11, 8.5], [-82, 14.5, 8.5], [-50, 15.5, 7.2], [0, 15.5, 7.0], [50, 15.5, 7.2], [72, 14, 7.6], [84, 9, 9.0], [90, 0, 10.0],
];
const TRAWLER: Stations = [
  [-15, 3.5, 3.4], [-11, 4.0, 3.4], [0, 4.2, 3.4], [8, 3.6, 4.2], [13, 2.0, 4.8], [15, 0, 5.0],
];

const CRUISER: Stations = [
  [-105, 6.5, 5.4], [-98, 8.6, 5.4], [-80, 10.2, 5.4], [-45, 11, 5.4], [-24, 11, 5.5], [-23, 11, 8], [20, 11, 8],
  [50, 9.6, 8.3], [75, 6.4, 9], [92, 3.4, 9.9], [101, 1.5, 10.6], [105, 0, 11],
];

const ochre = rgb(.84, .53, .16), glass = rgb(.055, .14, .18), oxide = rgb(.56, .21, .11);
const sides = [-1, 1];

function railings(k: Kit, stations: Stations) {
  for (const side of sides) {
    for (let i = 1; i < stations.length; i++) {
      const [z, w, y] = stations[i-1], [end, beam, deck] = stations[i];
      const x = side * w * .975, dx = side * beam * .975 - x;
      k.spar([x, y + .88, z], [x + dx, deck + .88, end], .095, C.rail);
      const posts = Math.ceil((end - z) / 4);
      for (let j = 0; j < posts; j++) {
        const t = j / posts;
        k.box(.09, .9, .09, x + dx*t, y + .44 + (deck-y)*t, z + (end-z)*t, C.rail);
      }
    }
  }
  k.box(.09, .9, .09, 0, stations.at(-1)![2]+.44, stations.at(-1)![0], C.rail);
}

function bridge(k: Kit, w: number, d: number, y: number, z: number, paint: Color3) {
  k.box(w, 2.9, d, 0, y, z, paint);
  k.box(w + .16, 1.08, d + .16, 0, y + .36, z, glass);
  k.box(w + .52, .17, d + .56, 0, y + 1.12, z, C.navyDark);
  k.box(w + .8, .24, d + .76, 0, y + 1.42, z, paint);
  const panes = Math.ceil(w / 1.5);
  for (let i = 0; i <= panes; i++) {
    k.box(.14, 1.25, d + .2, w * (i / panes - .5), y + .39, z, paint);
  }
  for (let at = -d/2 + 1.5; at < d/2; at += 1.5) k.box(w + .2, 1.23, .14, 0, y + .39, z + at, paint);
  for (const side of sides) {
    k.box(.28, .32, .32, side * w/2, y + 1.7, z + d/2, side < 0 ? C.red : rgb(.1,.5,.3));
  }
}

// Recessed rows of cabin windows and projecting walkways.
function cabins(k: Kit, w: number, d: number, base: number, z: number, levels: number, colour = C.white) {
  k.box(w, levels * 3.1, d, 0, base + levels * 1.55, z, colour);
  for (let i = 0; i < levels; i++) {
    const y = base + i * 3.1;
    for (let at = -d/2 + 1.3; at < d/2 - .4; at += 2.05) k.box(w + .26, .88, .91, 0, y + 1.72, z + at, glass);
    for (let x = 1 - w/2; x < w/2; x += 2) k.box(.9, .88, d + .26, x, y + 1.72, z, glass);
    k.box(w + .17, .36, d + .17, 0, y + 2.76, z, C.grey);
    k.box(w + 1.3, .22, d + 1.2, 0, y + 3.02, z, colour);
  }
}

function funnel(k: Kit, diameter: number, y: number, z: number, colour: Color3) {
  for (const [offset, height, paint] of [[.5, 1, colour], [.73, .12, C.rail], [.94, .26, C.black]] as const)
    k.tube(diameter * (offset === .5 ? 1 : 1.03), diameter * height, 0, y + diameter * offset, z, paint, 16).scaling.z = 1.32;
  for (const side of sides) k.tube(diameter * .31, diameter * .2, side * diameter * .23, y + diameter * 1.05, z, C.dark);
}

function mast(k: Kit, y: number, z: number, scale: number) {
  k.tube(.42*scale, 10*scale, 0, y + 5*scale, z, C.grey);
  for (const side of sides) {
    k.spar([side * 2*scale, y, z - scale], [0, y + 6*scale, z], .22*scale, C.rail);
    k.spar([side * 3*scale, y + 6*scale, z], [0, y + 4*scale, z], .13*scale, C.grey);
  }
  k.box(7*scale, .22*scale, .3*scale, 0, y + 6*scale, z, C.rail);
  k.box(4*scale, .5*scale, .55*scale, 0, y + 9*scale, z, C.dark).rotation.y = .4;
  k.dome(.72*scale, 0, y + 10*scale, z, C.white);
}

function derrick(k: Kit, x: number, y: number, z: number, reach: number) {
  k.tube(1.7, 1.7, x, y + .7, z, C.navyDark);
  k.tube(.86, 9, x, y + 4.5, z, ochre);
  const tip = [x, y + 6, z + reach];
  k.spar([x, y + 2, z], tip, .48, ochre);
  k.spar([x, y + 9, z], tip, .11, C.dark);
  k.spar(tip, [x, y + 4.4, z + reach], .1, C.dark);
  k.tube(.44, .55, x, y + 4.4, z + reach, C.navyDark);
}

function boats(k: Kit, x: number, y: number, z: number) {
  for (const side of sides) {
    for (const at of [z - 1.65, z + 1.65]) {
      k.spar([side * (x-1), y - 1.6, at], [side * x, y + 1.1, at], .2, C.grey);
    }
    k.dome(2, side * x, y, z, oxide).scaling.set(1, .68, 2.85);
    k.dome(1.7, side * x, y + .36, z, C.rail).scaling.set(1, .67, 2.6);
  }
}

/** Three guns in a low, wide house. `facing` is 1 towards the bow, -1 towards the stern. */
function tripleTurret(k: Kit, y: number, z: number, base: number, facing: number) {
  k.tube(8.2, y - base + .4, 0, (y + base) / 2, z, C.navyDark, 16);
  k.box(9.4, 2.9, 9, 0, y + 1.6, z - facing, C.navy);
  k.box(8.4, 2.1, 2.6, 0, y + 1.3, z + facing*4.6, C.navyDark);
  k.box(10.6, 1, 1.5, 0, y + 2.4, z - facing*3.4, C.navyDark);
  for (const x of [-2.3, 0, 2.3]) k.spar([x, y + 1.6, z + facing*5], [x, y + 2.7, z + facing*13.6], .5, C.navyDark);
}

const SPECS: Record<ShipKind, Spec> = {
  coaster: {
    length: 88, beam: 16, keel: 3.8, stations: COASTER, topside: C.navyDark, bottom: C.red, deck: C.deck,
    build: k => {
      cabins(k, 11, 16, 5.95, -30, 2);
      bridge(k, 13.5, 5.5, 13.55, -26.5, C.white);
      boats(k, 6.55, 10, -33);
      funnel(k, 4.8, 12, -35, oxide);
      mast(k, 15, -26, 1);
      for (const z of [-13, 1, 15]) {
        const y = z > 5 ? 6.55 : 6.17;
        k.box(11.1, 1.5, 10, 0, y + .39, z, C.navyDark);
        k.box(11.4, .44, 10.4, 0, y + 1.3, z, oxide);
        for (let i = -4; i <= 4; i += 2) k.box(11.3, .16, .18, 0, y + 1.56, z + i, C.rust);
      }
      for (const z of [-6, 8, 22]) derrick(k, 0, z === 22 ? 6.6 : 6.1, z, -9);
      k.tube(2.8, 1.8, 0, 8, 34, C.grey);
      k.tube(2, .45, 0, 9, 34, C.black);
    },
  },
  frigate: {
    length: 112, beam: 14.8, keel: 3.6, stations: FRIGATE, topside: C.navy, bottom: C.navyDark, deck: C.navyDark,
    build: k => {
      k.box(9.4, 4.8, 33, 0, 6.91, -3, C.navy);
      cabins(k, 8.3, 10, 9.25, 7, 1, C.navy);
      bridge(k, 9.8, 6, 13.77, 9, C.navy);
      boats(k, 5.8, 7.3, -6);
      // Break up the long deckhouse sides with a gallery and paired vents.
      k.box(10.6, .27, 33.5, 0, 9.32, -3, C.rail);
      for (const z of [-17, -14, -11, 1, 4, 7, 10]) {
        k.box(9.64, .72, 1.4, 0, 7.76, z, glass);
        k.box(9.71, .11, 1.56, 0, 7.78, z, C.grey);
      }
      for (const side of sides) {
        k.box(.32, 1.22, 13, side*4.58, 7.85, -27, C.navyDark);
        for (let z = -32; z < -20; z += 2) k.box(.45, 1.37, .29, side*4.55, 7.85, z, C.navy);
        k.box(.72, .42, 13.8, side*4.55, 7.16, -27, C.grey);
      }
      for (const z of [-5, -14]) funnel(k, 4.7, 9.1, z, C.navy);
      // Tapered lattice tower, radar screen, yardarms and aft radome.
      for (const side of sides) {
        for (const end of sides) {
          k.spar([side*2.35, 12.2, 4+end*1.9], [side*.83, 23, 4+end*.74], .38, C.navyDark);
          for (let i = 0; i < 3; i++) {
            k.spar([side*(2.35-i*.5), 12.2+i*3.6, 4+end*(1.9-i*.39)],
              [-side*(1.85-i*.5), 15.8+i*3.6, 4+end*(1.51-i*.39)], .18, C.navy);
          }
        }
        k.dome(1.85, side * 3.2, 16, 8.5, C.white);
      }
      k.box(10, .32, 1.55, 0, 19.55, 4, C.grey);
      k.box(4, .6, 3.2, 0, 22.95, 4, C.navy);
      k.tube(.7, 2.3, 0, 24.25, 4, C.dark);
      for (let y = 24; y <= 26; y += .5) k.box(7.1, .27, .65, 0, y, 4, C.navyDark).rotation.y = .12;
      k.box(9, 5.4, 15, 0, 7.1, -27, C.navy);
      k.box(9.3, .35, 15.4, 0, 9.86, -27, C.navyDark);
      k.box(7, 4.2, .25, 0, 6.7, -34.6, C.navyDark);
      k.tube(3, 3, 0, 11.5, -24, C.navy);
      k.dome(4.1, 0, 13.65, -24, C.rail);
      // Foredeck mounting and twin barrels.
      k.tube(5, 1.6, 0, 6.55, 32, C.navyDark, 16);
      k.dome(5.4, 0, 7.54, 32, C.navy).scaling.set(1, .76, 1.24);
      k.box(2.25, 1.28, 1.9, 0, 8, 34.27, C.navyDark);
      for (const side of sides) k.spar([side*.53, 8, 33], [side*.53, 9.3, 41], .29, C.navyDark);
      k.box(10.4, .24, 19, 0, 4.63, -45, rgb(.2,.24,.25));
      for (const side of sides) {
        k.box(.19, .05, 18, side*4.7, 4.84, -45, C.white);
        k.box(.31, .05, 3.1, side*.94, 4.84, -45, C.white);
      }
      k.box(2.1, .05, .31, 0, 4.84, -45, C.white);
      k.tube(7.4, .04, 0, 4.77, -45, C.white, 32);
      k.tube(6.85, .04, 0, 4.8, -45, rgb(.2,.24,.25), 32);
    },
  },
  tanker: {
    length: 180, beam: 31, keel: 10.5, stations: TANKER, topside: C.black, bottom: C.red, deck: C.rust,
    build: k => {
      cabins(k, 21, 18, 7.9, -74, 2);
      cabins(k, 17, 12, 14.1, -74, 2);
      bridge(k, 24, 6, 21.7, -70, C.white);
      funnel(k, 6.9, 17.9, -80.5, C.red);
      mast(k, 23.2, -70, 1.4);
      boats(k, 12, 11.8, -74);
      for (const side of sides) {
        for (const x of [2, 3.5, 5]) k.barrel(1.05, 128, side * x, 8.55, 0, C.rail);
        for (let z = -54; z <= 56; z += 18) {
          k.tube(5, 1.05, side*10, 7.55, z, oxide, 16);
          k.tube(4.3, .34, side*10, 8.13, z, C.grey, 16);
          k.box(13, .8, .65, side*6.5, 7.72, z+6, C.navyDark);
          k.barrel(.69, 11, side*6, 8.45, z+6, ochre).rotation.y = Math.PI/2;
        }
        derrick(k, side*8, 7.2, -11, 14);
        k.box(5.6, 2.8, 6, side*8, 8.46, 66, C.grey);
      }
      k.box(2, .57, 140, 0, 9.17, 5, C.rail);
      for (let z = -60; z <= 65; z += 8) k.box(1.5, 2, .54, 0, 8, z, C.navyDark);
      k.box(7, 2, 7, 0, 9.1, 77, C.grey);
      mast(k, 10.1, 77, .93);
    },
  },
  // Sverdlov class. Length, beam, draught and gun numbers are published: https://en.wikipedia.org/wiki/Sverdlov-class_cruiser
  // Placement and heights are approximate, by eye. The pennant number is invented.
  cruiser: {
    length: 210, beam: 22, keel: 6.9, stations: CRUISER, topside: C.navy, bottom: C.red, deck: C.deck,
    build: k => {
      tripleTurret(k, 8.9, 66, 8.5, 1);
      tripleTurret(k, 12.4, 50, 8.2, 1);
      tripleTurret(k, 9.6, -59, 5.4, -1);
      tripleTurret(k, 6.1, -75, 5.4, -1);
      // Forward tower, stepped back to the main director.
      k.box(14, 5, 26, 0, 10.4, 29, C.navy);
      k.box(11, 4, 17, 0, 14.8, 29, C.navy);
      bridge(k, 10.5, 8, 18.2, 32, C.navy);
      k.tube(7, 7, 0, 23, 29, C.navy, 16);
      k.tube(8.6, .4, 0, 26.6, 29, C.navyDark, 16);
      k.box(9.4, 1.7, 2.6, 0, 27.8, 29, C.navyDark);
      k.dome(4.2, 0, 28.6, 29, C.navy);
      // Two funnels on a long casing, each with a tall mast ahead of it.
      k.box(11, 4.4, 50, 0, 10.1, -8, C.navy);
      for (const z of [5, -20]) {
        k.box(8, 3.4, 11, 0, 13.8, z, C.navy);
        funnel(k, 7, 15.2, z, C.navy);
      }
      mast(k, 12.2, 16, 2.2);
      mast(k, 12.3, -9, 2);
      // Six twin 100 mm mountings, three on each side.
      for (const side of sides) for (const z of [11, -4, -18]) {
        k.tube(4, 1.6, side*8.4, 8.8, z, C.navyDark);
        k.dome(4.2, side*8.4, 9.9, z, C.navy).scaling.set(1, .85, 1.1);
        for (const x of [-.5, .5]) k.spar([side*8.4 + x, 10.3, z + 1.5], [side*9.4 + x, 11.7, z + 6.5], .27, C.navyDark);
      }
      // Davits stand on the casing sides.
      boats(k, 6.3, 13.2, -30);
      // After superstructure and second director.
      k.box(10, 5, 17, 0, 7.9, -42, C.navy);
      k.box(7, 4, 8, 0, 12.2, -41, C.navy);
      k.tube(4.8, 3, 0, 15.5, -41, C.navy, 16);
      k.box(7.6, 1.4, 2.2, 0, 17.4, -41, C.navyDark);
      k.dome(3.3, 0, 18, -41, C.navy);
      for (const side of sides) for (const z of [36, 24, -37, -46]) k.box(2.6, 1.5, 3, side*(z < 0 ? 6.4 : 8), z < 0 ? 6.2 : 8.9, z, C.navyDark);
    },
  },
  trawler: {
    length: 30, beam: 8.4, keel: 2.6, stations: TRAWLER, topside: C.blue, bottom: C.red, deck: C.deck,
    build: k => {
      k.box(5.7, 2, 7, 0, 4.4, 5, C.white);
      for (const z of [2.55, 3.75, 4.95, 6.15]) k.box(5.83, .5, .55, 0, 4.61, z, glass);
      bridge(k, 5, 4.2, 6.77, 5, C.white);
      mast(k, 8.2, 4, .62);
      funnel(k, 1.7, 3.35, -.5, C.rust);
      for (const side of sides) {
        const tip = [side*2.7, 9, -12.5];
        k.spar([side*2.7, 3.4, -10], tip, .38, ochre);
        k.spar([side*2.7, 3.4, -14.2], tip, .29, ochre);
        k.spar([side*1.5, 4.6, -7], tip, .1, C.dark);
        for (let z = -8; z <= -2; z++) k.dome(.73, side*3.53, 3.9, z, z % 2 ? ochre : oxide);
      }
      k.box(5.8, .4, .4, 0, 9, -12.5, ochre);
      k.barrel(2, 3, 0, 4.4, -7, C.navyDark).rotation.y = Math.PI/2;
      for (const side of sides) k.barrel(2.3, .2, side*1.5, 4.45, -7, ochre).rotation.y = Math.PI/2;
    },
  },
};

/** Deterministic scatter for the foam, so every ship's wake is the same each run. */
const scatter = (seed: number): (() => number) => {
  let state = seed;
  return () => { state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296; return state / 4_294_967_296; };
};

/**
 * A wake lying on the sea: foam along the hull, a bow wave, a turbulent trail and the two spreading arms.
 * The foam pattern moves with the ship while the surface follows the swell.
 */
export function createWake(scene: Scene, name: string, length: number, beam: number, air: Atmosphere, stations?: Stations): Mesh {
  const tail = length * 2.8, bowReach = length / 2 + 8, total = bowReach + tail;
  const spread = Math.tan(19.5 * Math.PI / 180);
  const width = beam * 2.4 + 2 * tail * spread * 0.9;
  const w = 256, h = 512;
  const texture = new DynamicTexture(`${name}-wake`, { width: w, height: h }, scene, true);
  texture.hasAlpha = true;
  const ctx = texture.getContext() as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, w, h);
  const random = scatter(name.length * 7919 + Math.round(length));
  const px = (across: number): number => w / 2 + across * (w / width);
  const py = (along: number): number => (bowReach - along) * (h / total);
  const dot = (across: number, along: number, size: number, alpha: number): void => {
    if (alpha <= 0.01) return;
    ctx.fillStyle = `rgba(255,255,255,${Math.min(1, alpha)})`;
    ctx.beginPath(); ctx.arc(px(across), py(along), size, 0, 7); ctx.fill();
  };
  const sternAt = -length / 2;
  const profile = stations?.map(([z, halfBeam, deck]) => [z - stemRake(z, length, deck), halfBeam * .94]);
  const stem = profile?.at(-1)?.[0] ?? length / 2 + 3;
  const widthAt = (z: number) => {
    if (!profile) return beam * .5;
    for (let i = 1; i < profile.length; i++) {
      const [end, w] = profile[i];
      if (z > end) continue;
      const [start, prev] = profile[i-1];
      return prev + (w - prev) * (z - start) / (end - start);
    }
    return 0;
  };
  // Turbulent trail, widening and thinning with distance.
  for (let i = 0; i < 1_500; i += 1) {
    const back = random() ** 1.6 * tail;
    const reach = beam * (0.45 + 0.9 * back / tail) * (random() * 2 - 1);
    dot(reach, sternAt - back, 1.2 + random() * 3, (1 - back / tail) ** 1.3 * 0.55 * (1 - Math.abs(reach) / (beam * 1.5)));
  }
  // The two spreading arms.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 1_500; i += 1) {
      const back = random() * tail;
      const across = side * (beam * 0.5 + back * spread * 0.85) + (random() - 0.5) * (2 + back * 0.04);
      dot(across, sternAt - back, 0.8 + random() * 1.8, (1 - back / tail) ** 1.1 * 0.5);
    }
    // Bow wave: bright foam that peels away from the stem and runs back along the hull.
    for (let i = 0; i < 700; i += 1) {
      const back = random() * length * 0.55;
      const edge = profile ? widthAt(stem - back) : Math.min(beam * .46, back * .67);
      const across = side * (edge + back * .08 + random() * 1.6);
      dot(across, stem - back, .9 + random() * 1.6, .75 * (1 - back / (length * .55)) ** .6);
    }
    for (let i = 0; i < 500; i += 1) {   // foam along the waterline
      const along = sternAt + random() * (profile ? stem - sternAt : length);
      dot(side * (widthAt(along) + random() * 1.2), along, 0.7 + random() * 1.2, 0.5);
    }
  }
  texture.update(true);
  const plane = MeshBuilder.CreateGround(`${name}-wake`, { width, height: total, subdivisionsX: Math.ceil(width / 6), subdivisionsY: Math.ceil(total / 6) }, scene);
  plane.position.z = bowReach - total / 2;
  plane.position.y = 0.35;
  const material = new StandardMaterial(`${name}-wake-paint`, scene);
  material.diffuseTexture = texture;
  material.opacityTexture = texture;
  material.emissiveColor = new Color3(0.82, 0.88, 0.9);
  if (profile) material.alpha = .72;
  material.disableLighting = true;
  material.specularColor = Color3.Black();
  material.backFaceCulling = false;
  material.zOffset = -4;
  new Swell(material, air, "wake");
  plane.material = material;
  plane.isPickable = false;
  return plane;
}

export interface Vessel {
  root: Mesh;
  /** Places the ship: north/east in metres, heading from north, and the time for the sea motion. */
  place: (north: number, east: number, heading: number, seconds: number, ship?: ShipDamage & { motion: ShipMotion }) => void;
}

const DAYGLO = rgb(1, .32, .04);
/** Overall size multipliers: a Buccaneer is about 19 m, so these ships read as 135 m, 250 m and 36 m. The cruiser is true to its published 210 m. */
const SIZE: Record<ShipKind, number> = { coaster: 1, frigate: 1.2, tanker: 1.4, trawler: 1.2, cruiser: 1 };

export function createShip(scene: Scene, kind: ShipKind, name: string, air: Atmosphere, speed: number, /** Orange bands, for a hulk used as a target. */ banded = false): Vessel {
  const spec = SPECS[kind];
  const k = new Kit(scene, name, kind);
  k.hull(spec);
  spec.build(k);
  if (banded) for (const z of [-30, 0, 24]) {
    k.box(spec.beam + .5, 3.4, 9, 0, 2.6, z, DAYGLO, .35);
    k.box(spec.beam * .8, .3, 9, 0, 10.2, z, DAYGLO, .35);
  }
  railings(k, spec.stations);
  const root = k.finish();
  const wake = createWake(scene, name, spec.length, spec.beam, air, spec.stations);
  wake.parent = root;
  root.scaling.setAll(SIZE[kind]);
  // The sea motion is a slow roll and pitch, bigger for a small ship.
  const rake = stemRake(spec.length / 2, spec.length, spec.stations.at(-1)![2]);
  const spray = createBowSpray(scene, air, (spec.length - 2 * rake) * SIZE[kind], spec.beam * SIZE[kind]);
  const lively = Math.min(1, 60 / spec.length);
  let fire: ReturnType<typeof createShipFire> | undefined;
  const phase = name.length * 1.7, sound = undamaged();
  return {
    root,
    place: (north, east, heading, seconds, ship) => {
      const damage = ship ?? sound, lie = attitude(damage, seconds);
      root.setEnabled(lie.visible);
      if(ship && ship.fire > 0) fire ??= createShipFire(scene);
      fire?.(ship,seconds,spec.beam*SIZE[kind]/16);
      root.position.copyFromFloats(east, 0.25 * lively * Math.sin(seconds * 0.7 + phase), north);
      root.rotation.y = heading;
      // The wake stays on the sea surface while the hull rolls, so it counter-rotates.
      root.rotation.z = 0.035 * lively * Math.sin(seconds * 0.55 + phase);
      root.rotation.x = 0.02 * lively * Math.sin(seconds * 0.42 + phase * 0.7);
      root.rotation.z -= lie.list;
      root.rotation.x += lie.bowDown;
      root.position.y -= lie.sunk * SIZE[kind];
      wake.visibility = speed ? damage.way : 0;
      spray(east, north, heading, speed * wake.visibility);
      wake.rotation.z = -root.rotation.z;
      wake.rotation.x = -root.rotation.x;
      wake.position.y = 0.35 - root.position.y / SIZE[kind];
    },
  };
}
