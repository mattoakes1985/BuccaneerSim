/** Renders the Moray terrain, sea, runway, woodland and vessels. Observes only; never alters flight. */
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { RawCubeTexture } from "@babylonjs/core/Materials/Textures/rawCubeTexture";
import { Engine } from "@babylonjs/core/Engines/engine";
import type { Scene } from "@babylonjs/core/scene";
import "@babylonjs/core/Meshes/thinInstanceMesh";
import {
  OVERVIEW_STRIDE, RUNWAY_HALF_WIDTH_METRES, SEABED_METRES,
  createTerrainStore, sampleHeightMetres, sampleIsWater, sampleIsWood, type TerrainManifest, type TerrainStore,
} from "./terrain";
import manifestJson from "./terrainManifest.json";
import { STRIKE_TARGET } from "./strikeMission";

const manifest = manifestJson as TerrainManifest;
const chunkMetres = manifest.chunkCells * manifest.cellMetres;
const DETAIL_RADIUS = 9_000;
const MIDDLE_RADIUS = 32_000;
const SKIRT_METRES = 40;

async function fetchSamples(url: string): Promise<Int16Array> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Terrain request failed: ${url} ${response.status}`);
  return new Int16Array(await response.arrayBuffer());
}

const chunkDistance = (cx: number, cz: number, x: number, z: number): number => {
  const west = manifest.westMetres + cx * chunkMetres;
  const south = manifest.southMetres + cz * chunkMetres;
  return Math.hypot(Math.max(west - x, 0, x - west - chunkMetres), Math.max(south - z, 0, z - south - chunkMetres));
};

const pending = new Map<number, Promise<void>>();
function loadDetail(store: TerrainStore, key: number): Promise<void> {
  if (store.detail.has(key)) return Promise.resolve();
  let request = pending.get(key);
  if (!request) {
    const side = manifest.chunksPerSide;
    request = fetchSamples(`/terrain/c_${key % side}_${Math.floor(key / side)}.bin`)
      .then(data => { store.detail.set(key, data); })
      .catch(error => { console.warn(error); })
      .finally(() => { pending.delete(key); });
    pending.set(key, request);
  }
  return request;
}

/** Loads the overview and the full-detail ground under each given point, so collision is exact from the first tick. */
export async function loadTerrain(points: ReadonlyArray<{ x: number; z: number }>): Promise<TerrainStore> {
  const store = createTerrainStore(manifest, await fetchSamples("/terrain/overview.bin"));
  const wanted = manifest.chunks.filter(key => points.some(point =>
    chunkDistance(key % manifest.chunksPerSide, Math.floor(key / manifest.chunksPerSide), point.x, point.z) < 3_000));
  await Promise.all(wanted.map(key => loadDetail(store, key)));
  return store;
}

const hash = (x: number, z: number): number => {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
const noise = (x: number, z: number): number => {
  const i = Math.floor(x);
  const j = Math.floor(z);
  const u = (x - i) ** 2 * (3 - 2 * (x - i));
  const v = (z - j) ** 2 * (3 - 2 * (z - j));
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
};
type Rgb = [number, number, number];
const mix = (a: Rgb, b: Rgb, t: number): Rgb => {
  const k = Math.max(0, Math.min(1, t));
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
};
const fields: Rgb[] = [[0.23, 0.30, 0.12], [0.30, 0.34, 0.15], [0.42, 0.36, 0.19], [0.27, 0.21, 0.13], [0.36, 0.38, 0.20]];

/** Ground colour from height, slope and position. Woodland is mapped; fields and moor are illustrative. */
function groundColour(x: number, z: number, height: number, slope: number, water: boolean, wood: boolean): Rgb {
  if (water) return height > 0 ? [0.05, 0.10, 0.13] : [0.10, 0.13, 0.12];
  if (height < 1.2) return [0.72, 0.72, 0.68]; // surf and wet sand
  if (height < 5 && noise(x / 700, z / 700) > 0.35) return [0.55, 0.48, 0.32];
  // Rotate the field pattern so it does not line up with the data grid.
  const fx = Math.floor((x * 0.92 + z * 0.39) / 260);
  const fz = Math.floor((z * 0.92 - x * 0.39) / 190);
  let colour = fields[Math.floor(hash(fx, fz) * fields.length)];
  const moor = mix([0.22, 0.17, 0.10], [0.30, 0.20, 0.16], noise(x / 600, z / 600));
  colour = mix(colour, moor, (height - 130 + 120 * (noise(x / 1_100, z / 1_100) - 0.5)) / 120);
  if (wood) colour = [0.07, 0.13, 0.08];
  colour = mix(colour, [0.33, 0.31, 0.28], (slope - 0.45) / 0.35);
  colour = mix(colour, [0.86, 0.88, 0.92], (height - 760 + 200 * (noise(x / 500, z / 500) - 0.5)) / 160); // December snow
  const shade = 0.88 + 0.24 * noise(x / 130, z / 130);
  return [colour[0] * shade, colour[1] * shade, colour[2] * shade];
}

/** One chunk at a given sample step, with skirts to hide cracks between detail levels. */
function buildChunk(store: TerrainStore, mesh: Mesh, cx: number, cz: number, level: 0 | 1 | 2): void {
  const key = cz * manifest.chunksPerSide + cx;
  const detail = level === 0 ? store.detail.get(key) : undefined;
  const source = detail ?? store.overview;
  const sourceSide = detail ? manifest.chunkCells + 1 : store.overviewSide;
  const sourceCells = detail ? manifest.chunkCells : manifest.chunkCells / OVERVIEW_STRIDE;
  const offsetI = detail ? 0 : cx * sourceCells;
  const offsetJ = detail ? 0 : cz * sourceCells;
  const step = level === 2 ? 5 : 1;
  const cells = sourceCells / step;
  const spacing = chunkMetres / cells;
  const side = cells + 1;
  const originX = manifest.westMetres + cx * chunkMetres;
  const originZ = manifest.southMetres + cz * chunkMetres;
  const valueAt = (i: number, j: number): number => {
    const si = Math.max(0, Math.min(sourceSide - 1, offsetI + i * step));
    const sj = Math.max(0, Math.min(sourceSide - 1, offsetJ + j * step));
    return source[sj * sourceSide + si];
  };
  const heightAt = (i: number, j: number): number => {
    const value = valueAt(i, j);
    const height = sampleHeightMetres(value);
    return sampleIsWater(value) && height <= 0 ? SEABED_METRES : height;
  };
  const positions: number[] = [];
  const colours: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const normals: number[] = [];
  for (let j = 0; j < side; j += 1) for (let i = 0; i < side; i += 1) {
    const x = originX + i * spacing;
    const z = originZ + j * spacing;
    const height = heightAt(i, j);
    const dx = (heightAt(i + 1, j) - heightAt(i - 1, j)) / (2 * spacing);
    const dz = (heightAt(i, j + 1) - heightAt(i, j - 1)) / (2 * spacing);
    const length = Math.hypot(dx, 1, dz);
    positions.push(i * spacing, height, j * spacing);
    normals.push(-dx / length, 1 / length, -dz / length);
    colours.push(...groundColour(x, z, height, Math.hypot(dx, dz), sampleIsWater(valueAt(i, j)), sampleIsWood(valueAt(i, j))), 1);
    uvs.push(x / 96, z / 96);
  }
  for (let j = 0; j < cells; j += 1) for (let i = 0; i < cells; i += 1) {
    const a = j * side + i;
    // Leave open seabed out: at long range it would flicker through the sea surface.
    for (const triangle of [[a, a + side, a + 1], [a + 1, a + side, a + side + 1]]) {
      if (triangle.some(index => positions[index * 3 + 1] !== SEABED_METRES)) indices.push(...triangle);
    }
  }
  const edges = [
    Array.from({ length: side }, (_, i) => i),
    Array.from({ length: side }, (_, i) => cells * side + i),
    Array.from({ length: side }, (_, j) => j * side),
    Array.from({ length: side }, (_, j) => j * side + cells),
  ];
  for (const edge of edges) {
    const base = positions.length / 3;
    for (const index of edge) {
      positions.push(positions[index * 3], positions[index * 3 + 1] - SKIRT_METRES, positions[index * 3 + 2]);
      normals.push(normals[index * 3], normals[index * 3 + 1], normals[index * 3 + 2]);
      colours.push(...colours.slice(index * 4, index * 4 + 4));
      uvs.push(uvs[index * 2], uvs[index * 2 + 1]);
    }
    for (let n = 0; n < edge.length - 1; n += 1) if (positions[edge[n] * 3 + 1] !== SEABED_METRES || positions[edge[n + 1] * 3 + 1] !== SEABED_METRES) indices.push(edge[n], edge[n + 1], base + n, edge[n + 1], base + n + 1, base + n);
  }
  const data = new VertexData();
  data.positions = positions;
  data.normals = normals;
  data.colors = colours;
  data.uvs = uvs;
  data.indices = indices;
  mesh.setEnabled(indices.length > 0);
  data.applyToMesh(mesh);
  mesh.position.copyFromFloats(originX, 0, originZ);
  mesh.refreshBoundingInfo();
}

function rawTexture(scene: Scene, size: number, texel: (u: number, v: number) => [number, number, number, number]): RawTexture {
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j += 1) for (let i = 0; i < size; i += 1) data.set(texel(i / size, j / size), (j * size + i) * 4);
  const texture = RawTexture.CreateRGBATexture(data, size, size, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE, Engine.TEXTURETYPE_UNSIGNED_BYTE);
  texture.wrapU = Texture.WRAP_ADDRESSMODE;
  texture.wrapV = Texture.WRAP_ADDRESSMODE;
  texture.anisotropicFilteringLevel = 8;
  return texture;
}

/** Slopes of a tileable sum of travelling-wave shapes. */
function waveSlopes(seed: number, waves: number): (u: number, v: number) => [number, number] {
  const set = Array.from({ length: waves }, (_, n) => {
    const frequency = 2 + Math.floor(hash(seed, n) * 14);
    const angle = (hash(seed + 1, n) - 0.5) * 2.2 + 0.9;
    return { a: Math.round(Math.cos(angle) * frequency), b: Math.round(Math.sin(angle) * frequency), phase: hash(seed + 2, n) * 2 * Math.PI, weight: 1 / frequency };
  });
  return (u, v) => {
    let du = 0;
    let dv = 0;
    for (const wave of set) {
      const slope = Math.cos(2 * Math.PI * (wave.a * u + wave.b * v) + wave.phase) * wave.weight;
      du += slope * wave.a;
      dv += slope * wave.b;
    }
    return [du / Math.sqrt(waves) * 0.22, dv / Math.sqrt(waves) * 0.22];
  };
}
const channel = (value: number): number => Math.max(0, Math.min(255, Math.round(128 + value * 127)));

/** A small gradient sky for the sea to reflect: pale at the horizon, deeper overhead. */
function skyReflection(scene: Scene): RawCubeTexture {
  const size = 64;
  const horizon = [168, 188, 204];
  const zenith = [62, 108, 168];
  const below = [30, 48, 62];
  // Face order +X, +Y, +Z, -X, -Y, -Z.
  const faces = Array.from({ length: 6 }, (_, face) => {
    const data = new Uint8Array(size * size * 4);
    for (let j = 0; j < size; j += 1) for (let i = 0; i < size; i += 1) {
      const a = (i + 0.5) / size * 2 - 1;
      const b = (j + 0.5) / size * 2 - 1;
      const length = Math.hypot(a, b, 1);
      const up = face === 1 ? 1 / length : face === 4 ? -1 / length : -b / length;
      const from = up >= 0 ? horizon : below;
      const to = up >= 0 ? zenith : below;
      const t = up >= 0 ? Math.sqrt(up) : Math.min(1, -up * 6);
      const source = up >= 0 ? from : horizon;
      data.set([0, 1, 2].map(c => Math.round(source[c] + (to[c] - source[c]) * t)).concat(255), (j * size + i) * 4);
    }
    return data;
  });
  const cube = new RawCubeTexture(scene, faces, size, Engine.TEXTUREFORMAT_RGBA, Engine.TEXTURETYPE_UNSIGNED_BYTE, true);
  cube.gammaSpace = true;
  return cube;
}

const SWELL_TILE = 220;
const CHOP_TILE = 37;
const SEA_SIZE = 160_000;

function createSea(scene: Scene): (x: number, z: number, seconds: number) => void {
  const sea = MeshBuilder.CreateGround("sea", { width: SEA_SIZE, height: SEA_SIZE, subdivisions: 64 }, scene);
  const material = new PBRMaterial("sea-material", scene);
  material.albedoColor = new Color3(0.012, 0.055, 0.075);
  material.metallic = 0;
  material.roughness = 0.2;
  material.environmentIntensity = 0.9;
  material.reflectionTexture = skyReflection(scene);
  const swellSlopes = waveSlopes(11, 18);
  const swell = rawTexture(scene, 512, (u, v) => {
    const [du, dv] = swellSlopes(u, v);
    return [channel(du), channel(dv), 255, 255];
  });
  swell.uScale = swell.vScale = SEA_SIZE / SWELL_TILE;
  material.bumpTexture = swell;
  const chopSlopes = waveSlopes(47, 24);
  // Detail map layout: R albedo, G normal y, B roughness, A normal x.
  const chop = rawTexture(scene, 512, (u, v) => {
    const [du, dv] = chopSlopes(u, v);
    return [128, channel(dv), 128, channel(du)];
  });
  chop.uScale = chop.vScale = SEA_SIZE / CHOP_TILE;
  material.detailMap.texture = chop;
  material.detailMap.isEnabled = true;
  material.detailMap.bumpLevel = 0.7;
  sea.material = material;
  sea.isPickable = false;
  const fraction = (value: number): number => value - Math.floor(value);
  return (x, z, seconds) => {
    const centreX = Math.round(x / 1_000) * 1_000;
    const centreZ = Math.round(z / 1_000) * 1_000;
    sea.position.copyFromFloats(centreX, 0, centreZ);
    // Anchor the wave pattern to the world, then let it travel, so it streams past correctly.
    swell.uOffset = fraction((centreX - SEA_SIZE / 2 - seconds * 6) / SWELL_TILE);
    swell.vOffset = fraction((centreZ - SEA_SIZE / 2 - seconds * 4) / SWELL_TILE);
    chop.uOffset = fraction((centreX - SEA_SIZE / 2 - seconds * 2.5) / CHOP_TILE);
    chop.vOffset = fraction((centreZ - SEA_SIZE / 2 + seconds * 1.5) / CHOP_TILE);
  };
}

function flatMaterial(scene: Scene, name: string, colour: Color3): StandardMaterial {
  const material = new StandardMaterial(name, scene);
  material.diffuseColor = colour;
  material.specularColor = Color3.Black();
  return material;
}

function createRunway(scene: Scene): void {
  const { lengthMetres, headingRadians, elevationMetres } = manifest.runway;
  const top = elevationMetres + 0.25;
  const place = (mesh: Mesh, along: number, across: number, y: number, material: StandardMaterial): void => {
    mesh.position.copyFromFloats(
      Math.sin(headingRadians) * along + Math.cos(headingRadians) * across, y,
      Math.cos(headingRadians) * along - Math.sin(headingRadians) * across,
    );
    mesh.rotation.y = headingRadians;
    mesh.material = material;
  };
  const asphalt = flatMaterial(scene, "runway-material", new Color3(0.12, 0.125, 0.125));
  const paint = flatMaterial(scene, "runway-paint", new Color3(0.85, 0.85, 0.8));
  place(MeshBuilder.CreateBox("runway", { width: RUNWAY_HALF_WIDTH_METRES * 2, height: 0.5, depth: lengthMetres }, scene), 0, 0, top - 0.25, asphalt);
  for (let along = -lengthMetres / 2 + 60; along < lengthMetres / 2 - 60; along += 50) {
    place(MeshBuilder.CreateBox("runway-centre", { width: 0.9, height: 0.04, depth: 24 }, scene), along, 0, top + 0.03, paint);
    for (const side of [-1, 1]) place(MeshBuilder.CreateBox("runway-edge", { width: 0.9, height: 0.04, depth: 38 }, scene), along, side * 21, top + 0.03, paint);
  }
}

/** Mapped building footprints near the aircraft. Heights and colours are estimated from footprint size. */
function createBuildings(scene: Scene, store: TerrainStore): (x: number, z: number) => void {
  const unit = (name: string, colour: Color3, shape: Mesh): Mesh => {
    shape.name = name;
    shape.material = flatMaterial(scene, `${name}-material`, colour);
    shape.alwaysSelectAsActiveMesh = true;
    shape.setEnabled(false);
    return shape;
  };
  const walls = unit("building-walls", new Color3(0.55, 0.52, 0.47), MeshBuilder.CreateBox("walls", { size: 1 }, scene));
  // A three-sided prism laid along z makes a pitched roof of unit width, height and length.
  const prism = MeshBuilder.CreateCylinder("roof", { height: 1, diameter: 1, tessellation: 3 }, scene);
  prism.rotation.set(Math.PI / 2, 0, 0);
  prism.bakeCurrentTransformIntoVertices();
  prism.computeWorldMatrix(true);
  const bounds = prism.getBoundingInfo().boundingBox;
  const size = bounds.maximum.subtract(bounds.minimum);
  const flipped = bounds.maximum.y < -bounds.minimum.y;
  prism.scaling.set(1 / size.x, (flipped ? -1 : 1) / size.y, 1 / size.z);
  prism.bakeCurrentTransformIntoVertices();
  prism.refreshBoundingInfo();
  prism.position.y = -prism.getBoundingInfo().boundingBox.minimum.y;
  prism.bakeCurrentTransformIntoVertices();
  const roofs = unit("building-roofs", new Color3(0.2, 0.2, 0.23), prism);

  const cache = new Map<number, Float32Array>();
  const requested = new Set<number>();
  const radius = 4_500;
  let lastX = Number.NaN;
  let lastZ = Number.NaN;
  let dirty = false;
  return (x, z) => {
    const near = manifest.buildingChunks.filter(key => chunkDistance(key % manifest.chunksPerSide, Math.floor(key / manifest.chunksPerSide), x, z) < radius);
    for (const key of near) {
      if (requested.has(key)) continue;
      requested.add(key);
      void fetch(`/terrain/b_${key % manifest.chunksPerSide}_${Math.floor(key / manifest.chunksPerSide)}.bin`)
        .then(async response => { if (response.ok) { cache.set(key, new Float32Array(await response.arrayBuffer())); dirty = true; } })
        .catch(error => { console.warn(error); requested.delete(key); });
    }
    if (!dirty && Math.hypot(x - lastX, z - lastZ) < 600) return;
    dirty = false;
    lastX = x;
    lastZ = z;
    const wallMatrices: number[] = [];
    const roofMatrices: number[] = [];
    for (const key of near) {
      const data = cache.get(key);
      if (!data) continue;
      for (let n = 0; n < data.length; n += 5) {
        const [px, pz, length, width, heading] = data.subarray(n, n + 5);
        if (Math.hypot(px - x, pz - z) > radius) continue;
        const area = length * width;
        const height = area < 60 ? 2.8 : area < 250 ? 5.2 : area < 1_500 ? 7 : 11;
        const ground = store.terrainHeight(px, pz) - 0.5;
        const c = Math.cos(heading);
        const s = Math.sin(heading);
        const push = (target: number[], rise: number, base: number): void => {
          target.push(c * width, 0, -s * width, 0, 0, rise, 0, 0, s * length, 0, c * length, 0, px, base, pz, 1);
        };
        push(wallMatrices, height, ground + height / 2);
        push(roofMatrices, Math.min(3.5, width * 0.3), ground + height);
      }
    }
    for (const [mesh, matrices] of [[walls, wallMatrices], [roofs, roofMatrices]] as const) {
      mesh.setEnabled(matrices.length > 0);
      if (matrices.length) mesh.thinInstanceSetBuffer("matrix", new Float32Array(matrices), 16, false);
    }
  };
}

/** A generic coaster: hull, deck house and funnel. */
function createShip(scene: Scene, name: string, x: number, z: number, headingRadians: number): Mesh {
  const hull = MeshBuilder.CreateBox(name, { width: 16, height: 7, depth: 88 }, scene);
  hull.position.copyFromFloats(x, 2.5, z);
  hull.rotation.y = headingRadians;
  hull.material = flatMaterial(scene, `${name}-hull`, new Color3(0.2, 0.08, 0.07));
  const add = (part: Mesh, px: number, py: number, pz: number, colour: Color3): void => {
    part.parent = hull;
    part.position.copyFromFloats(px, py, pz);
    part.material = flatMaterial(scene, `${part.name}-material`, colour);
  };
  add(MeshBuilder.CreateCylinder(`${name}-bow`, { height: 7, diameter: 16, tessellation: 3 }, scene), 0, 0, 48, new Color3(0.2, 0.08, 0.07));
  add(MeshBuilder.CreateBox(`${name}-house`, { width: 13, height: 10, depth: 17 }, scene), 0, 8, -30, new Color3(0.8, 0.8, 0.76));
  add(MeshBuilder.CreateCylinder(`${name}-funnel`, { height: 7, diameter: 5 }, scene), 0, 16, -33, new Color3(0.08, 0.08, 0.09));
  add(MeshBuilder.CreateBox(`${name}-wake`, { width: 22, height: 0.2, depth: 230 }, scene), 0, -2.3, -158, new Color3(0.55, 0.62, 0.65));
  return hull;
}

function createWoodland(scene: Scene, store: TerrainStore): (x: number, z: number) => void {
  const tree = MeshBuilder.CreateCylinder("conifer", { height: 14, diameterTop: 0, diameterBottom: 7, tessellation: 5 }, scene);
  tree.material = flatMaterial(scene, "conifer-material", new Color3(0.06, 0.12, 0.075));
  tree.alwaysSelectAsActiveMesh = true;
  const spacing = 34;
  const radius = 2_200;
  let lastX = Number.NaN;
  let lastZ = Number.NaN;
  return (x, z) => {
    if (Math.hypot(x - lastX, z - lastZ) < 350) return;
    lastX = x;
    lastZ = z;
    const matrices: number[] = [];
    for (let gz = Math.floor((z - radius) / spacing); gz * spacing < z + radius; gz += 1) {
      for (let gx = Math.floor((x - radius) / spacing); gx * spacing < x + radius; gx += 1) {
        const px = (gx + hash(gx, gz) - 0.5) * spacing;
        const pz = (gz + hash(gz, gx) - 0.5) * spacing;
        if (Math.hypot(px - x, pz - z) > radius) continue;
        const height = store.terrainHeight(px, pz);
        if (!store.isWood(px, pz)) continue;
        const size = 0.6 + hash(gx + 7, gz - 3) * 0.7;
        matrices.push(size, 0, 0, 0, 0, size, 0, 0, 0, 0, size, 0, px, height + 6.5 * size, pz, 1);
      }
    }
    tree.setEnabled(matrices.length > 0);
    if (matrices.length) tree.thinInstanceSetBuffer("matrix", new Float32Array(matrices), 16, false);
  };
}

export function createWorld(scene: Scene, store: TerrainStore): { update: (x: number, z: number, seconds: number) => void; target: Mesh } {
  const ground = new StandardMaterial("terrain-material", scene);
  ground.diffuseColor = new Color3(1.15, 1.15, 1.15);
  ground.specularColor = Color3.Black();
  ground.ambientColor = new Color3(0.35, 0.38, 0.4);
  ground.backFaceCulling = false;
  ground.diffuseTexture = rawTexture(scene, 256, (u, v) => {
    const grain = 200 + 55 * (noiseTile(u, v, 16) * 0.6 + noiseTile(u, v, 64) * 0.4);
    return [grain, grain, grain, 255];
  });

  const side = manifest.chunksPerSide;
  const chunks = manifest.chunks.map(key => {
    const mesh = new Mesh(`terrain-${key}`, scene);
    mesh.material = ground;
    mesh.isPickable = false;
    return { key, cx: key % side, cz: Math.floor(key / side), mesh, level: -1 };
  });
  const updateSea = createSea(scene);
  createRunway(scene);
  const target = createShip(scene, "target-vessel", STRIKE_TARGET.eastMetres, STRIKE_TARGET.northMetres, 0.5);
  createShip(scene, "coaster-east", 9_500, 6_200, -1.7);
  createShip(scene, "coaster-west", -8_000, 7_000, 1.4);
  const updateWoodland = createWoodland(scene, store);
  const updateBuildings = createBuildings(scene, store);
  let first = true;

  return {
    target,
    update: (x, z, seconds) => {
      // One rebuild per frame after the first, nearest first, to avoid hitches.
      const stale: Array<{ chunk: typeof chunks[number]; level: 0 | 1 | 2; distance: number }> = [];
      for (const chunk of chunks) {
        const distance = chunkDistance(chunk.cx, chunk.cz, x, z);
        if (distance < DETAIL_RADIUS) void loadDetail(store, chunk.key);
        else if (distance > DETAIL_RADIUS * 1.8) store.detail.delete(chunk.key);
        const level = distance < DETAIL_RADIUS && store.detail.has(chunk.key) ? 0 : distance < MIDDLE_RADIUS ? 1 : 2;
        if (level !== chunk.level) stale.push({ chunk, level, distance });
      }
      stale.sort((a, b) => a.distance - b.distance);
      for (const { chunk, level } of first ? stale : stale.slice(0, 1)) {
        buildChunk(store, chunk.mesh, chunk.cx, chunk.cz, level);
        chunk.level = level;
      }
      first = false;
      updateSea(x, z, seconds);
      updateWoodland(x, z);
      updateBuildings(x, z);
    },
  };
}

/** Value noise that repeats across the unit square. */
function noiseTile(u: number, v: number, period: number): number {
  const x = u * period;
  const z = v * period;
  const i = Math.floor(x);
  const j = Math.floor(z);
  const fx = x - i;
  const fz = z - j;
  const at = (a: number, b: number): number => hash(a % period, b % period);
  return (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fz) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fz;
}
