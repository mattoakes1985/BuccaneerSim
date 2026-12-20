/** Batched airfield surfaces, structures and approach lighting. All distances in metres. */
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import "@babylonjs/core/Meshes/thinInstanceMesh";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { Scene } from "@babylonjs/core/scene";
import earcut from "earcut";
import { type Airfield, type Point, offset } from "./airfieldGeometry";
import { airfieldPlan } from "./airfieldPlan";
import { vasiIsWhite } from "./vasi";

export function createAirfield(scene: Scene, field: Airfield, ground: (x: number, z: number) => number) {
  const { elevation, tower, id } = field;
  const material = (name: string, rgb: [number, number, number], glow = false) => {
    const m = new StandardMaterial(id + "-" + name, scene);
    m.specularColor = Color3.Black();
    if (glow) { m.disableLighting = true; m.emissiveColor = new Color3(...rgb); }
    else m.diffuseColor = new Color3(...rgb);
    return m;
  };

  const { layers, lights } = airfieldPlan(field);
  const surfaces = {
    taxi: material("taxi", [0.32, 0.33, 0.34]), apron: material("apron", [0.51, 0.51, 0.48]),
    joints: material("joints", [0.34, 0.34, 0.32]),
    yellow: material("yellow", [0.95, 0.78, 0.1]), asphalt: material("runway", [0.27, 0.275, 0.28]),
    rubber: material("rubber", [0.15, 0.155, 0.16]), paint: material("markings", [0.95, 0.95, 0.9]),
  };
  surfaces.paint.emissiveColor.set(0.25, 0.25, 0.24);
  surfaces.yellow.emissiveColor.set(0.28, 0.22, 0.03);
  // One indexed mesh per layer, including concave apron boundaries.
  const meshes: Mesh[] = [];
  let layer = 0;
  for (const key of Object.keys(layers) as (keyof typeof layers)[]) {
    const positions: number[] = [], indices: number[] = [], normals: number[] = [];
    const height = elevation + ++layer * 0.005;
    for (const polygon of layers[key]) {
      const first = positions.length / 3;
      for (const i of earcut(polygon.flat())) indices.push(first + i);
      for (const [x, z] of polygon) { positions.push(x, height, z); normals.push(0, 1, 0); }
    }
    if (!indices.length) continue;
    const mesh = new Mesh(id + "-" + key, scene);
    const data = new VertexData();
    data.positions = positions;
    data.normals = normals;
    data.indices = indices;
    data.applyToMesh(mesh);
    mesh.material = surfaces[key];
    mesh.material.zOffset = -layer;
    // Separate even at near-vertical viewing angles, where slope bias vanishes.
    mesh.material.zOffsetUnits = -4 * layer;
    meshes.push(mesh);
  }

  const wall = material("wall", [0.72, 0.71, 0.62]);
  const trim = material("trim", [0.52, 0.15, 0.1]);
  const metal = material("metal", [0.32, 0.35, 0.34]);
  const dark = material("door", [0.16, 0.2, 0.18]);
  const earth = material("revetment", [0.27, 0.29, 0.17]);
  const glass = material("glass", [0.09, 0.17, 0.22]);
  glass.specularColor.set(0.65, 0.7, 0.72);
  const red = material("red", [1, 0.08, 0.05], true);
  const groups = new Map<StandardMaterial, Mesh[]>();
  const place = (mesh: Mesh, [x, z]: Point, y: number, heading: number, m: StandardMaterial) => {
    mesh.position.set(x, elevation + y, z);
    mesh.rotation.y = heading;
    mesh.material = m;
    if (!groups.has(m)) groups.set(m, []);
    groups.get(m)!.push(mesh);
    return mesh;
  };
  const block = (p: Point, y: number, w: number, h: number, d: number, m: StandardMaterial, yaw = 0) =>
    place(MeshBuilder.CreateBox(id, { width: w, height: h, depth: d }, scene), p, y, yaw, m);

  for (const { centre, heading, width, depth, height, shelter } of field.hangars) {
    const base = height * (shelter ? 0.34 : 0.72);
    block(centre, base / 2, width, base, depth, shelter ? earth : metal, heading);
    const roof = MeshBuilder.CreateCylinder(id, { diameter: 1, height: depth, tessellation: 24 }, scene);
    roof.scaling.set(width, 1, 2 * (height - base));
    place(roof, centre, base, heading, shelter ? earth : metal).rotation.x = Math.PI / 2;
    for (const sign of [-1, 1]) {
      const face = offset(centre, heading, sign * depth / 2);
      const h = height * 0.78;
      block(face, h / 2, width * 0.78, h, 0.6, dark, heading);
      block(face, h, width * 0.82, 0.55, 1.2, metal, heading);
      if (!shelter) for (let i = -2; i <= 2; i++) {
        block(offset(face, heading, 0, i * width / 7), h / 2, 0.32, h, 0.8, metal, heading);
      }
    }
  }

  // Operations block, ribbon windows, octagonal flared visual control room and walkway.
  block(tower, 3, 22, 6, 17, wall);
  block(tower, 4.6, 22.2, 1.3, 17.2, glass);
  block(tower, 6.1, 23, 0.5, 18, metal);
  block(tower, 11, 10, 10, 10, wall);
  for (const y of [8, 11, 14]) block(tower, y, 10.2, 1.2, 10.2, glass);
  const deck = (y: number, height: number, diameterTop: number, diameterBottom: number, m: StandardMaterial) =>
    place(MeshBuilder.CreateCylinder(id, { height, diameterTop, diameterBottom, tessellation: 8 }, scene), tower, y, 0, m);
  deck(16, 1.5, 19, 14, trim);
  deck(17, 0.6, 19, 19, wall);
  deck(19.4, 4.2, 15, 13, glass);
  deck(21.8, 0.65, 17, 17, metal);
  deck(22.25, 0.35, 16.5, 16.5, trim);
  for (let n = 0; n < 8; n++) {
    const angle = n * Math.PI / 4;
    block(offset(tower, angle, 7), 19.4, 0.25, 4.4, 0.35, wall, angle).rotation.x = 0.23;
    block(offset(tower, angle, 9.2), 17.9, 0.16, 1.2, 0.16, metal);
    const side = angle + Math.PI / 8;
    block(offset(tower, side, 8.5), 18.5, 7.1, 0.12, 0.12, metal, side);
  }
  block(tower, 25, 0.4, 6, 0.4, wall);
  block(tower, 28.3, 0.75, 0.75, 0.75, red);
  block(offset(tower, 0, 0, 4), 23.6, 0.5, 2.6, 0.5, metal);
  block(offset(tower, 0, 0, 4), 25, 5, 0.8, 0.5, wall, 0.45);
  for (const group of groups.values()) {
    const merged = Mesh.MergeMeshes(group, true, true);
    if (merged) meshes.push(merged);
  }
  for (const mesh of meshes) { mesh.isPickable = false; mesh.freezeWorldMatrix(); }

  // Three dynamic instance buffers per field, including colour changes across the VASI glide path.
  function lampBatch(m: StandardMaterial) {
    const mesh = MeshBuilder.CreateSphere(id + "-lights", { diameter: 1, segments: 3 }, scene);
    mesh.material = m;
    mesh.isPickable = false;
    mesh.alwaysSelectAsActiveMesh = true;
    const matrices = new Float32Array(lights.length * 16);
    mesh.thinInstanceSetBuffer("matrix", matrices, 16, false);
    let n = 0;
    return {
      add(x: number, y: number, z: number, size: number) {
        const i = 16 * n++;
        matrices[i] = matrices[i + 5] = matrices[i + 10] = size;
        matrices[i + 12] = x; matrices[i + 13] = y; matrices[i + 14] = z; matrices[i + 15] = 1;
      },
      flush() {
        mesh.setEnabled(n > 0);
        mesh.thinInstanceCount = n;
        if (n) mesh.thinInstanceBufferUpdated("matrix");
        n = 0;
      },
    };
  }
  const lamps = {
    white: lampBatch(material("white", [1, 0.96, 0.8], true)),
    green: lampBatch(material("green", [0.2, 1, 0.35], true)),
    red: lampBatch(red),
  };
  const batches = Object.values(lamps);
  const [cx, cz] = field.runways[0].centre;
  return {
    update(eye: Vector3) {
      const distance = Math.hypot(cx - eye.x, cz - eye.z);
      for (const mesh of meshes) mesh.setEnabled(distance < 24_000);
      if (distance < 11_000) for (const { point: [x, z], kind, size, approach } of lights) {
        const y = Math.max(elevation, ground(x, z)) + 0.8;
        const dx = eye.x - x, dz = eye.z - z;
        if (approach && dx * Math.sin(approach.heading) + dz * Math.cos(approach.heading) >= 0) continue;
        const colour = kind === "vasi"
          ? vasiIsWhite(eye.y - y, Math.hypot(dx, dz), approach!.degrees) ? "white" : "red"
          : kind;
        lamps[colour].add(x, y, z, size * Math.max(1, Math.hypot(dx, eye.y - y, dz) * 0.0017));
      }
      for (const batch of batches) batch.flush();
    },
  };
}
