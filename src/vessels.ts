/** Close-range ship models, their wakes, and the released store. Built from code; no outside assets. */
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import type { Scene } from "@babylonjs/core/scene";
import type { Atmosphere } from "./atmosphere";
import { createBowSpray } from "./bowSpray";
import { Swell } from "./swell";
import { createShipFire } from "./shipFire";
import type { ShipKind, PatrolShip } from "./fleet";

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
  constructor(readonly scene: Scene, readonly name: string) { this.root = new Mesh(name, scene); }

  private material(colour: Color3, glow = 0): StandardMaterial {
    const key = `${colour.r.toFixed(3)}${colour.g.toFixed(3)}${colour.b.toFixed(3)}${glow}`;
    let found = this.materials.get(key);
    if (!found) { found = paint(this.scene, `${this.name}-${key}`, colour, glow); this.materials.set(key, found); }
    return found;
  }
  private take(mesh: Mesh, colour: Color3, glow = 0): Mesh { mesh.material = this.material(colour, glow); this.parts.push(mesh); return mesh; }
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
      spec.stations.map(([at, beam, deck]) => new Vector3(side * beam * across, height(deck), at));
    const k = spec.keel;
    for (const side of [-1, 1]) {
      this.loft([row(side, 1, d => d), row(side, 1, () => 0.6)], spec.topside);
      this.loft([row(side, 1, () => 0.6), row(side, 0.93, () => -0.32 * k), row(side, 0.7, () => -0.84 * k), row(side, 0.2, () => -k)], spec.bottom);
    }
    this.loft([row(-1, 0.98, d => d), row(1, 0.98, d => d)], spec.deck);
    // The flat transom closes the stern.
    const [z, beam, deck] = spec.stations[0];
    const across = (width: number, height: number): Vector3[] => [new Vector3(-beam * width, height, z), new Vector3(beam * width, height, z)];
    this.loft([across(1, deck), across(1, 0.6)], spec.topside);
    this.loft([across(1, 0.6), across(0.93, -0.32 * k), across(0.7, -0.84 * k), across(0.2, -k)], spec.bottom);
  }
  /** Merge everything of one material into one mesh. */
  finish(): Mesh {
    const byMaterial = new Map<unknown, Mesh[]>();
    for (const part of this.parts) byMaterial.set(part.material, [...(byMaterial.get(part.material) ?? []), part]);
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
  [36, 5.6, 7.7], [41, 3.4, 8.6], [44, 0.4, 9.4],
];
const FRIGATE: Stations = [
  [-56, 5.2, 4.5], [-48, 6.4, 4.5], [-30, 7.2, 4.6], [-5, 7.4, 4.8], [20, 7.0, 5.2], [36, 6.0, 6.6], [46, 4.2, 7.2], [52, 2.0, 7.4], [56, 0.3, 7.6],
];
const TANKER: Stations = [
  [-90, 11, 8.5], [-82, 14.5, 8.5], [-50, 15.5, 7.2], [0, 15.5, 7.0], [50, 15.5, 7.2], [72, 14, 7.6], [84, 9, 9.0], [90, 1, 10.0],
];
const TRAWLER: Stations = [
  [-15, 3.5, 3.4], [-11, 4.0, 3.4], [0, 4.2, 3.4], [8, 3.6, 4.2], [13, 2.0, 4.8], [15, 0.3, 5.0],
];

const SPECS: Record<ShipKind, Spec> = {
  coaster: {
    length: 88, beam: 16, keel: 3.8, stations: COASTER, topside: C.grey, bottom: C.red, deck: C.deck,
    build: (k) => {
      // Accommodation block aft, in tiers, with a bridge that overhangs at each side.
      k.box(12.5, 4, 17, 0, 8.1, -30, C.white);
      k.box(10.5, 3.4, 12, 0, 11.8, -31.5, C.white);
      k.box(13.5, 3, 5.5, 0, 14.9, -27.5, C.white);
      k.box(13.6, 1, 5.7, 0, 15.2, -27.45, C.dark);
      k.box(11, 0.4, 6, 0, 16.6, -27.5, C.grey);
      for (const side of [-1, 1]) k.box(0.1, 1.1, 14, side * 6.3, 8.9, -30, C.dark);
      k.tube(4.6, 8, 0, 15.6, -36, C.red).scaling.z = 1.5;
      k.tube(4.7, 1.8, 0, 17.4, -36, C.dark).scaling.z = 1.5;
      k.tube(0.5, 10, 0, 21.5, -26.5, C.grey);
      k.box(7, 0.25, 0.25, 0, 24.4, -26.5, C.grey);
      k.box(4.2, 0.35, 0.6, 0, 26, -26.5, C.dark);
      for (const at of [-12, 0, 12]) k.box(9, 0.9, 8, 0, 6.7 + (at > 6 ? 0.2 : 0), at, C.grey);
      for (const at of [-6, 6]) {
        k.tube(0.7, 7, 0, 10, at, C.grey);
        k.box(0.35, 0.35, 12, 0, 13.4, at + 5.5, C.grey).rotation.x = 0.35;
      }
      k.box(3.5, 1.4, 2.5, 0, 9.4, 33, C.grey);
      for (const side of [-1, 1]) k.box(0.12, 1, 76, side * 7.7, 7, 0, C.rail);
    },
  },
  frigate: {
    length: 112, beam: 14.8, keel: 3.6, stations: FRIGATE, topside: C.navy, bottom: C.navyDark, deck: C.navyDark,
    build: (k) => {
      k.box(9.4, 4.2, 26, 0, 7.0, -1, C.navy);                // main superstructure
      k.box(8.4, 3.4, 11, 0, 10.3, 7, C.navy);                // bridge
      k.box(8.5, 0.9, 11.2, 0, 10.6, 7.1, C.dark);            // bridge windows
      k.box(9.2, 0.3, 12, 0, 12.1, 7, C.navyDark);
      for (const z of [-4, -12]) { const funnel = k.tube(4.4, 6, 0, 11.6, z, C.navy); funnel.scaling.z = 1.6; funnel.rotation.x = -0.12; k.tube(4.5, 0.9, 0, 14.4, z - 0.4, C.dark).scaling.z = 1.6; }
      k.tube(0.45, 13, 0, 18.3, 9, C.navyDark);               // lattice mast
      k.box(0.2, 8, 0.2, 0.8, 16, 8.4, C.navyDark);
      k.box(5.6, 0.25, 1.1, 0, 21.5, 9, C.dark).rotation.y = 0.5;  // air search radar
      k.box(2.6, 1.2, 2.6, 0, 13.6, 4, C.dark);                // fire control radome
      k.tube(1.4, 0.8, 0, 9.0, 24, C.navyDark, 14);            // gun mounting
      k.box(2.7, 1.9, 3.3, 0, 8.7, 37, C.navy);                // gun house
      k.barrel(0.28, 5.6, 0, 8.9, 41, C.navyDark);
      k.box(3, 1.4, 3, 0, 6.6, -22, C.navyDark);               // missile launcher
      k.box(8, 4.4, 11, 0, 7.0, -31, C.navy);                  // hangar
      k.box(10, 0.15, 14, 0, 4.7, -47, rgb(0.2, 0.22, 0.24));  // flight deck
      k.box(1.2, 0.05, 4, 0, 4.85, -46, C.white);
      for (const side of [-1, 1]) { k.box(0.1, 1.1, 90, side * 7.1, 5.4, -4, C.rail); k.box(1.4, 1.1, 4.6, side * 5.4, 7.3, 10, C.red); }
    },
  },
  tanker: {
    length: 180, beam: 31, keel: 10.5, stations: TANKER, topside: C.black, bottom: C.red, deck: C.rust,
    build: (k) => {
      k.box(22, 6, 18, 0, 11, -74, C.white);                    // accommodation
      k.box(20, 5, 15, 0, 16.5, -75, C.white);
      k.box(20, 4, 12, 0, 21, -75, C.white);
      k.box(21, 1.4, 13, 0, 21.2, -74, C.dark);
      k.box(23, 1.0, 7, 0, 23.8, -73, C.white);
      k.tube(7, 11, 0, 21, -82, C.red, 14).scaling.z = 1.5;
      k.tube(7.1, 2.2, 0, 25.5, -82, C.dark, 14).scaling.z = 1.5;
      k.tube(0.6, 12, 0, 30, -72, C.grey);
      k.box(8, 0.3, 0.3, 0, 34, -72, C.grey);
      k.barrel(1.1, 140, 0, 8.2, -2, rgb(0.45, 0.45, 0.42));    // main deck pipeline
      for (let z = -50; z <= 60; z += 22) k.box(20, 0.7, 0.7, 0, 8, z, rgb(0.45, 0.45, 0.42));
      for (let z = -44; z <= 60; z += 22) k.box(1.6, 1.6, 1.6, 0, 8.1, z + 11, C.grey);
      k.box(1.4, 1.5, 150, 0, 8.4, 0, C.rail);                  // catwalk
      for (const z of [-20, 20]) { k.tube(0.8, 6, 6, 10, z, C.grey); k.box(0.4, 0.4, 14, 6, 13.5, z + 5, C.grey).rotation.x = 0.4; }
      k.box(6, 2.4, 6, 0, 10, 76, C.grey);                      // forecastle winch house
      for (const side of [-1, 1]) k.box(0.12, 1.2, 168, side * 15.4, 8.2, -2, C.rail);
    },
  },
  trawler: {
    length: 30, beam: 8.4, keel: 2.6, stations: TRAWLER, topside: C.blue, bottom: C.red, deck: C.deck,
    build: (k) => {
      k.box(4.6, 3, 5, 0, 5.1, 6, C.white);                     // wheelhouse
      k.box(4.7, 1, 5.1, 0, 5.5, 6.1, C.dark);
      k.box(5, 0.3, 5.4, 0, 6.8, 6, C.grey);
      k.tube(0.3, 8, 0, 10.5, 4, C.grey);
      k.box(2.2, 0.2, 0.2, 0, 13.5, 4, C.grey);
      k.tube(1.5, 2.2, 0, 4.8, -1.2, C.rust);                   // funnel
      for (const side of [-1, 1]) {
        const post = k.tube(0.3, 6, side * 2.4, 6.2, -11, C.grey);
        post.rotation.x = -0.35;
      }
      k.box(5.4, 0.3, 0.3, 0, 8.6, -12.6, C.grey);              // gantry
      k.box(3, 1.4, 2.2, 0, 4.3, -7, C.yellow);                 // winch
      k.box(1.8, 1.0, 2.4, 0, 4.0, 1.5, C.rust);
      for (const side of [-1, 1]) k.box(0.1, 0.9, 26, side * 3.9, 3.9, -1, C.rail);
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
export function createWake(scene: Scene, name: string, length: number, beam: number, air: Atmosphere): Mesh {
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
      const across = side * (Math.min(beam * 0.46, back * .67) + back * 0.08 + random() * 1.6);
      dot(across, length / 2 + 3 - back, 0.9 + random() * 1.6, 0.75 * (1 - back / (length * 0.55)) ** 0.6);
    }
    for (let i = 0; i < 500; i += 1) {   // foam along the waterline
      const along = (random() - 0.5) * length;
      dot(side * (beam * 0.5 + random() * 1.2), along, 0.7 + random() * 1.2, 0.5);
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
  place: (north: number, east: number, heading: number, seconds: number, ship?: PatrolShip) => void;
}

/** Overall size multipliers: a Buccaneer is about 19 m, so these ships read as 135 m, 250 m and 36 m. */
const SIZE: Record<ShipKind, number> = { coaster: 1, frigate: 1.2, tanker: 1.4, trawler: 1.2 };

export function createShip(scene: Scene, kind: ShipKind, name: string, air: Atmosphere, speed: number): Vessel {
  const spec = SPECS[kind];
  const k = new Kit(scene, name);
  k.hull(spec);
  spec.build(k);
  const root = k.finish();
  const wake = createWake(scene, name, spec.length, spec.beam, air);
  wake.parent = root;
  root.scaling.setAll(SIZE[kind]);
  // The sea motion is a slow roll and pitch, bigger for a small ship.
  const spray = createBowSpray(scene, air, spec.length * SIZE[kind], spec.beam * SIZE[kind]);
  const lively = Math.min(1, 60 / spec.length);
  let fire: ReturnType<typeof createShipFire> | undefined;
  const phase = name.length * 1.7;
  return {
    root,
    place: (north, east, heading, seconds, ship) => {
      const damage = Math.min(1,Math.max(0,(seconds - (ship?.hitAt ?? Infinity))/3));
      const stopped = Math.min(1,Math.max(0,(seconds - (ship?.disabledAt ?? Infinity))/6));
      if(ship && isFinite(ship.hitAt)) fire ??= createShipFire(scene);
      fire?.(ship,seconds,spec.beam*SIZE[kind]/16);
      root.position.copyFromFloats(east, 0.25 * lively * Math.sin(seconds * 0.7 + phase), north);
      root.rotation.y = heading;
      // The wake stays on the sea surface while the hull rolls, so it counter-rotates.
      root.rotation.z = 0.035 * lively * Math.sin(seconds * 0.55 + phase);
      root.rotation.x = 0.02 * lively * Math.sin(seconds * 0.42 + phase * 0.7);
      root.rotation.z += damage * 0.08 + stopped * 0.16;
      root.position.y -= (damage * 0.4 + stopped * 1.5) * SIZE[kind];
      wake.visibility = (1 - damage * 0.65) * (1 - stopped);
      spray(east, north, heading, speed * wake.visibility);
      wake.rotation.z = -root.rotation.z;
      wake.rotation.x = -root.rotation.x;
      wake.position.y = 0.35 - root.position.y / SIZE[kind];
    },
  };
}

/** A 1000 lb store, about 3 m long and drawn a little oversize so it reads from the chase view. */
export function createBomb(scene: Scene, internal = false): Mesh {
  const root = new Mesh("released-store", scene);
  const olive = new Color3(0.2, 0.24, 0.15), yellow = new Color3(0.75, 0.62, 0.1);
  const part = (mesh: Mesh, z: number, colour: Color3): Mesh => {
    mesh.parent = root;
    mesh.position.z = z;
    mesh.rotation.x = Math.PI / 2;
    mesh.material = paint(scene, `${mesh.name}-paint`, colour, internal ? .27 : 0);
    return mesh;
  };
  if (internal) {
    // The close-up bay view needs a rounded nose and a compact tail.
    const shape = [[0, -1.7], [.15, -1.7], [.16, -1.15], [.31, -.84], [.31, .92],
      [.302, 1.2], [.27, 1.42], [.21, 1.61], [.13, 1.76], [.055, 1.83], [0, 1.83]]
      .map(([r, y]) => new Vector3(r, y, 0));
    part(MeshBuilder.CreateLathe("store-body", { shape, tessellation: 24 }, scene), 0, olive);
    part(MeshBuilder.CreateCylinder("store-collar", { diameter: .327, height: .1 }, scene), -1.15, C.grey);
    part(MeshBuilder.CreateCylinder("store-band", { diameter: .626, height: .085 }, scene), .87, yellow);
  } else {
    part(MeshBuilder.CreateCylinder("store-body", { diameter: 0.62, height: 1.9, tessellation: 14 }, scene), 0, olive);
    part(MeshBuilder.CreateCylinder("store-nose", { diameterTop: 0.08, diameterBottom: 0.62, height: 0.9, tessellation: 14 }, scene), 1.4, olive);
    part(MeshBuilder.CreateCylinder("store-tail", { diameterTop: 0.62, diameterBottom: 0.3, height: 0.8, tessellation: 14 }, scene), -1.3, olive);
    part(MeshBuilder.CreateCylinder("store-band", { diameter: 0.64, height: 0.12, tessellation: 14 }, scene), 0.5, yellow);
  }
  for (let n = 0; n < 4; n += 1) {
    const fin = MeshBuilder.CreateBox("store-fin", { width: 0.04, height: internal ? 0.32 : 0.55, depth: 0.7 }, scene);
    fin.parent = root;
    fin.position.z = -1.55;
    fin.rotation.z = n * Math.PI / 2 + (internal ? Math.PI / 4 : 0);
    const offset = internal ? 0.27 : 0.4;
    fin.position.x = Math.sin(fin.rotation.z) * -offset;
    fin.position.y = Math.cos(fin.rotation.z) * offset;
    fin.material = paint(scene, "store-fin-paint", olive, internal ? .2 : 0);
  }
  root.setEnabled(false);
  return root;
}
