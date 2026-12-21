/** Renders the Moray terrain, sea, runway, woodland and vessels. Observes only; never alters flight. */
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import "@babylonjs/core/Engines/Extensions/engine.dynamicTexture";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { RawCubeTexture } from "@babylonjs/core/Materials/Textures/rawCubeTexture";
import { MultiMaterial } from "@babylonjs/core/Materials/multiMaterial";
import { SubMesh } from "@babylonjs/core/Meshes/subMesh";
import { Engine } from "@babylonjs/core/Engines/engine";
import type { Scene } from "@babylonjs/core/scene";
import "@babylonjs/core/Meshes/thinInstanceMesh";
import {
  OVERVIEW_STRIDE, SEABED_METRES,
  createTerrainStore, sampleHeightMetres, sampleIsWater, sampleIsWood, type TerrainStore,
} from "./terrain";
import { createAirfield } from "./airfield";
import { region } from "./scenario";
import { createRoadIndex, forEachMapRing, WOOD, WATER, STREAM, MINOR, MAIN, PRIMARY, RAIL, ROAD_WIDTH } from "./mapFeatures";
import { createShip, type Vessel } from "./vessels";
import { FLEET, shipMotion, type PatrolShip } from "./fleet";
import { SHADOW_REACH, SUN_TOWARD, sunlight } from "./sun";
import { OUTER_REACH_METRES, OUTER_STYLES } from "./outerTerrain";

const manifest = region.manifest;
const chunkMetres = manifest.chunkCells * manifest.cellMetres;
const DETAIL_RADIUS = region.detailRadius;
const MIDDLE_RADIUS = region.middleRadius;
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
    request = fetchSamples(`${region.path}/c_${key % side}_${Math.floor(key / side)}.bin`)
      .then(data => { store.detail.set(key, data); })
      .catch(error => { console.warn(error); })
      .finally(() => { pending.delete(key); });
    pending.set(key, request);
  }
  return request;
}

/** Loads the overview and the full-detail ground under each given point, so collision is exact from the first tick. */
export async function loadTerrain(points: ReadonlyArray<{ x: number; z: number }>): Promise<TerrainStore> {
  const store = createTerrainStore(manifest, await fetchSamples(`${region.path}/overview.bin`), OUTER_STYLES[region.id], region.airfields);
  const wanted = manifest.chunks.filter(key => points.some(point =>
    chunkDistance(key % manifest.chunksPerSide, Math.floor(key / manifest.chunksPerSide), point.x, point.z) < 3_000));
  const side = manifest.chunksPerSide;
  await Promise.all(wanted.map(async key => {
    await loadDetail(store, key);
    if (manifest.buildingChunks.includes(key)) {
      const response = await fetch(`${region.path}/b_${key % side}_${Math.floor(key / side)}.bin`);
      buildingCache.set(key, store.airfields.filterBuildings(new Float32Array(await response.arrayBuffer())));
    }
    if (!manifest.mapChunks?.includes(key)) return;
    mapCache.set(key, await fetchSamples(`${region.path}/v_${key % side}_${Math.floor(key / side)}.bin`));
  }));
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

/**
 * Highland ground (glens region): December hill grass, bracken, heather, bog and rock. Woodland and lochs are
 * mapped; the patches are illustrative noise, not surveyed land cover. Valley floors are rough grazing, not
 * the invented rectangular fields used for the Moray lowlands.
 */
function highlandColour(x: number, z: number, height: number, slope: number, water: boolean, wood: boolean): Rgb {
  if (water) return [0.05, 0.085, 0.10];
  if (wood) {
    const conifer = noise(x / 260 + 5, z / 260 - 9) > 0.5;
    return mix(conifer ? [0.05, 0.10, 0.065] : [0.14, 0.15, 0.07], [0.08, 0.12, 0.07], noise(x / 40, z / 40));
  }
  const broad = noise(x / 900, z / 900), patch = noise(x / 140 + 3, z / 140 + 7), fine = noise(x / 22, z / 22);
  const pasture: Rgb = mix([0.20, 0.25, 0.11], [0.30, 0.31, 0.15], patch);
  const bracken: Rgb = mix([0.36, 0.22, 0.10], [0.30, 0.25, 0.12], fine);
  const heather: Rgb = mix([0.20, 0.15, 0.13], [0.26, 0.19, 0.15], patch);
  const grass: Rgb = mix([0.34, 0.32, 0.17], [0.26, 0.28, 0.14], fine);
  const bog: Rgb = [0.11, 0.13, 0.08];
  // Altitude bands wander with a broad noise so the lines are not contour-straight.
  const band = height + 140 * (broad - 0.5) + 40 * (patch - 0.5);
  let colour = mix(pasture, bracken, (band - 220) / 120 * (patch > 0.45 ? 1 : 0.55));
  colour = mix(colour, mix(heather, grass, patch), (band - 330) / 150);
  colour = mix(colour, bog, slope < 0.12 && band > 250 ? (noise(x / 70 - 4, z / 70 + 2) - 0.58) * 5 : 0);
  colour = mix(colour, [0.31, 0.30, 0.28], (slope - 0.5) / 0.3);                          // crag
  colour = mix(colour, [0.40, 0.38, 0.35], (slope - 0.68) / 0.25 * (fine > 0.5 ? 1 : 0.6)); // pale scree and rock
  colour = mix(colour, [0.84, 0.86, 0.9], (band - 780) / 180);                               // December snow
  const shade = 0.82 + 0.3 * fine * 0.5 + 0.2 * patch;
  return [colour[0] * shade, colour[1] * shade, colour[2] * shade];
}

/** Ground colour from height, slope and position. Woodland is mapped; fields and moor are illustrative. */
function groundColour(x: number, z: number, height: number, slope: number, water: boolean, wood: boolean): Rgb {
  if (region.id === "glens") return highlandColour(x, z, height, slope, water, wood);
  if (water) return height > 0 ? [0.05, 0.10, 0.13] : [0.10, 0.13, 0.12];
  if (height < 1.2) return mix([0.36, 0.33, 0.24], [0.62, 0.57, 0.42], noise(x / 240, z / 240) * 1.6 - 0.3); // sand and mud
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

/** Texture pixels across one chunk at each detail level; the far level uses vertex colours only. */
// Moray imagery is native 10 m, but lanes disappear at one texel. Restore the
// 5 m map only next to the aircraft (at most four 10 km tiles).
const texturePixels = (metresPerPixel: number): number => 2 ** Math.round(Math.log2(chunkMetres / metresPerPixel));
const GRAIN_METRES = 128;
const morayImagery = region.id === "moray" && region.imagery;
const TEXTURE_PIXELS = [texturePixels(morayImagery ? 9.8 : 4.9), texturePixels(19.5)] as const;

const ROAD_PIXELS = texturePixels(4.9);

const mapCache = new Map<number, Int16Array | null>();
function loadMap(key: number): void {
  if (mapCache.has(key)) return;
  if (!manifest.mapChunks?.includes(key)) { mapCache.set(key, new Int16Array(0)); return; }
  mapCache.set(key, null);
  const side = manifest.chunksPerSide;
  void fetchSamples(`${region.path}/v_${key % side}_${Math.floor(key / side)}.bin`)
    .then(data => { mapCache.set(key, data); })
    .catch(error => { console.warn(error); mapCache.set(key, new Int16Array(0)); });
}

/** Satellite ground tiles: undefined not asked for, null loading, false unavailable. South edge is the top row. */
const imageryCache = new Map<number, ImageBitmap | null | false>();
function loadImagery(key: number): void {
  if (imageryCache.has(key)) return;
  if (!region.imagery) { imageryCache.set(key, false); return; }
  imageryCache.set(key, null);
  const side = manifest.chunksPerSide;
  void fetch(`${region.path}/i_${key % side}_${Math.floor(key / side)}.jpg`)
    .then(async response => {
      if (!response.ok) throw new Error(`Imagery request failed: ${response.status}`);
      imageryCache.set(key, await createImageBitmap(await response.blob()));
    })
    .catch(error => { console.warn(error); imageryCache.set(key, false); });
}

const buildingCache = new Map<number, Float32Array | null>();
function loadBuildings(store: TerrainStore, key: number): void {
  if (buildingCache.has(key)) return;
  if (!manifest.buildingChunks.includes(key)) { buildingCache.set(key, new Float32Array(0)); return; }
  buildingCache.set(key, null);
  const side = manifest.chunksPerSide;
  void fetch(`${region.path}/b_${key % side}_${Math.floor(key / side)}.bin`)
    .then(async response => {
      if (!response.ok) throw new Error(`Building request failed: ${response.status}`);
      buildingCache.set(key, store.airfields.filterBuildings(new Float32Array(await response.arrayBuffer())));
    })
    .catch(error => { console.warn(error); buildingCache.set(key, new Float32Array(0)); });
}

const css = (c: Rgb): string => `rgb(${c.map(v => Math.round(Math.max(0, Math.min(1, v)) * 255)).join(",")})`;

/**
 * Paints one chunk's ground: base colour from the height data, illustrative field parcels on low
 * gentle land, then mapped woodland, water, railway and roads.
 */
function paintGround(store: TerrainStore, cx: number, cz: number, pixels: number, features: Int16Array, buildings: Float32Array, imagery: ImageBitmap | false): HTMLCanvasElement {
  const originX = manifest.westMetres + cx * chunkMetres;
  const originZ = manifest.southMetres + cz * chunkMetres;
  const scale = pixels / chunkMetres;

  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = pixels;
  const context = canvas.getContext("2d")!;
  // Canvas row 0 is the southern edge, matching the mesh's v = 0.
  if (imagery) {
    context.drawImage(imagery, 0, 0, pixels, pixels);
  } else {
    const baseSize = pixels > 1024 ? 256 : 128;
    const base = document.createElement("canvas");
    base.width = base.height = baseSize;
    const baseContext = base.getContext("2d")!;
    const image = baseContext.createImageData(baseSize, baseSize);
    const step = chunkMetres / baseSize;
    for (let j = 0; j < baseSize; j += 1) for (let i = 0; i < baseSize; i += 1) {
      const x = originX + (i + 0.5) * step;
      const z = originZ + (j + 0.5) * step;
      const height = store.terrainHeight(x, z);
      const slope = Math.hypot(store.terrainHeight(x + 40, z) - height, store.terrainHeight(x, z + 40) - height) / 40;
      const colour = groundColour(x, z, height, slope, false, false);
      image.data.set([colour[0] * 255, colour[1] * 255, colour[2] * 255, 255], (j * baseSize + i) * 4);
    }
    baseContext.putImageData(image, 0, 0);
    context.drawImage(base, 0, 0, pixels, pixels);
  }

  // Field parcels, aligned to the world so they continue across chunk edges.
  if (!imagery && pixels >= 1024) {
    const cos = 0.92, sin = 0.39, width = 260, depth = 190;
    const corners = [[originX, originZ], [originX + chunkMetres, originZ], [originX, originZ + chunkMetres], [originX + chunkMetres, originZ + chunkMetres]];
    const us = corners.map(([x, z]) => (x * cos + z * sin) / width);
    const vs = corners.map(([x, z]) => (z * cos - x * sin) / depth);
    // Corners are shared between neighbours and jittered, so parcels are irregular without gaps.
    const toPixel = (u: number, v: number): [number, number] => {
      const a = (u + (hash(u * 3 + 1, v) - 0.5) * 0.7) * width;
      const b = (v + (hash(u, v * 3 + 2) - 0.5) * 0.7) * depth;
      return [(a * cos - b * sin - originX) * scale, (a * sin + b * cos - originZ) * scale];
    };
    context.lineWidth = Math.max(1, 3 * scale);
    context.strokeStyle = "rgba(25,34,18,0.45)";
    for (let u = Math.floor(Math.min(...us)); u < Math.max(...us); u += 1) {
      for (let v = Math.floor(Math.min(...vs)); v < Math.max(...vs); v += 1) {
        const x = (u + 0.5) * width * cos - (v + 0.5) * depth * sin;
        const z = (u + 0.5) * width * sin + (v + 0.5) * depth * cos;
        const height = store.terrainHeight(x, z);
        if (height < 5 || height > 150 + 100 * noise(x / 1_100, z / 1_100)) continue;
        context.beginPath();
        [[u, v], [u + 1, v], [u + 1, v + 1], [u, v + 1]].forEach(([a, b], n) => {
          const [px, py] = toPixel(a, b);
          if (n) context.lineTo(px, py); else context.moveTo(px, py);
        });
        context.closePath();
        // Neighbouring parcels often share a crop, which merges them into larger, uneven fields.
        const crop = hash(u, v) < 0.4 ? hash(Math.floor(u / 2), Math.floor(v / 2)) : hash(u + 91, v - 17);
        const tint = 0.9 + 0.2 * noise(x / 420, z / 420);
        context.fillStyle = css(fields[Math.floor(crop * fields.length)].map(c => c * tint) as Rgb);
        context.fill();
        context.stroke();
      }
    }
  }

  const paths = Array.from({ length: 7 }, () => new Path2D());
  forEachMapRing(features, (kind, start, end) => {
    for (let p = start; p < end; p += 2) {
      const px = features[p] * scale, py = features[p + 1] * scale;
      if (p === start) paths[kind].moveTo(px, py); else paths[kind].lineTo(px, py);
    }
    if (kind === WOOD || kind === WATER) paths[kind].closePath();
  });
  context.lineJoin = context.lineCap = "round";
  context.fillStyle = "rgb(24,42,27)";
  context.fill(paths[WOOD], "evenodd");
  context.fillStyle = "rgb(28,52,66)";
  context.fill(paths[WATER], "evenodd");
  const line = (kind: number, metres: number, minimum: number, style: string): void => {
    context.lineWidth = Math.max(minimum, metres * scale);
    context.strokeStyle = style;
    context.stroke(paths[kind]);
  };
  // Built-up ground around each mapped building, so towns do not sit on farmland.
  const near: Array<[number, number, number, number, number]> = [];
  for (let n = 0; n < buildings.length; n += 5) {
    const [x, z, length, width, heading] = buildings.subarray(n, n + 5);
    near.push([(x - originX) * scale, (z - originZ) * scale, length * scale, width * scale, heading]);
  }
  const yards = new Path2D();
  for (const [x, y, length] of near) {
    const radius = Math.max(1.5, 22 * scale + length / 2);
    yards.moveTo(x + radius, y);
    yards.arc(x, y, radius, 0, Math.PI * 2);
  }
  context.fillStyle = "rgb(104,104,88)";
  context.fill(yards);
  line(STREAM, 4, 0.5, "rgb(40,66,74)");
  line(RAIL, 7, 0.7, "rgb(82,74,68)");
  // Paint all the verges first so junctions share a continuous surface.
  // The dark edge carries the contrast over pale crops without bright tarmac.
  const verge = "rgba(35,39,31,0.72)";
  line(MINOR, 13, 1.2, verge);
  line(MAIN, 17, 1.5, verge);
  line(PRIMARY, 23, 1.9, verge);
  line(MINOR, ROAD_WIDTH[MINOR], 0.8, "rgb(111,110,104)");
  line(MAIN, ROAD_WIDTH[MAIN], 1.1, "rgb(122,121,115)");
  line(PRIMARY, ROAD_WIDTH[PRIMARY], 1.5, "rgb(132,131,124)");
  // Roofs, so towns still read beyond the range of the 3D buildings.
  context.fillStyle = "rgb(74,72,74)";
  for (const [x, y, length, width, heading] of near) {
    context.save();
    context.translate(x, y);
    context.rotate(-heading);
    context.fillRect(-Math.max(1, width) / 2, -Math.max(1, length) / 2, Math.max(1, width), Math.max(1, length));
    context.restore();
  }
  return canvas;
}

function applyGroundTexture(scene: Scene, mesh: Mesh, store: TerrainStore, cx: number, cz: number, pixels: number, features: Int16Array, buildings: Float32Array, imagery: ImageBitmap | false): void {
  const canvas = paintGround(store, cx, cz, pixels, features, buildings, imagery);
  const texture = new DynamicTexture(`ground-${cx}-${cz}`, canvas, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
  texture.update(false);
  texture.wrapU = texture.wrapV = Texture.CLAMP_ADDRESSMODE;
  texture.anisotropicFilteringLevel = 16;
  (mesh.material as StandardMaterial).diffuseTexture = texture;
}

/** The samples behind one chunk at one level: detail posts, or the overview for the middle and far rings. */
function chunkSamples(store: TerrainStore, cx: number, cz: number, level: 0 | 1 | 2) {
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
  const originX = manifest.westMetres + cx * chunkMetres;
  const originZ = manifest.southMetres + cz * chunkMetres;
  const valueAt = (i: number, j: number): number => {
    const si = Math.max(0, Math.min(sourceSide - 1, offsetI + i * step));
    const sj = Math.max(0, Math.min(sourceSide - 1, offsetJ + j * step));
    return source[sj * sourceSide + si];
  };
  return { valueAt, cells, spacing, side: cells + 1, originX, originZ };
}

/** Lochs sit this far below their surface so a separate water plane can lie cleanly above the bed. */
const LOCH_DEPTH = 2.5;

/** One chunk at a given sample step, with skirts to hide cracks between detail levels. */
function buildChunk(store: TerrainStore, mesh: Mesh, cx: number, cz: number, level: 0 | 1 | 2): void {
  const { valueAt, cells, spacing, side, originX, originZ } = chunkSamples(store, cx, cz, level);
  const postStep = spacing / manifest.cellMetres;
  const heightAt = (i: number, j: number): number => {
    const levelled = store.airfields.level(cx * manifest.chunkCells + i * postStep, cz * manifest.chunkCells + j * postStep, postStep > 1);
    if (levelled !== undefined) return levelled;
    const value = valueAt(i, j);
    const height = sampleHeightMetres(value);
    if (!sampleIsWater(value)) return height;
    return height <= 0 ? SEABED_METRES : height - LOCH_DEPTH;
  };
  const positions: number[] = [];
  const colours: number[] = [];
  const uvs: number[] = [];
  const grain: number[] = [];
  const indices: number[] = [];
  const normals: number[] = [];
  // Hill shadows, marched towards the sun once per chunk build and kept in the vertex colour.
  // Every other post on the detail level, blended between, to keep the build short on a phone.
  const stride = level === 0 ? 2 : 1;
  const lightSide = Math.ceil((side - 1) / stride) + 1;
  const light = new Float32Array(lightSide * lightSide);
  for (let lj = 0; lj < lightSide; lj += 1) for (let li = 0; li < lightSide; li += 1) {
    const x = originX + Math.min(li * stride, side - 1) * spacing, z = originZ + Math.min(lj * stride, side - 1) * spacing;
    light[lj * lightSide + li] = sunlight(store.terrainHeight, x, z, store.terrainHeight(x, z), level === 2 ? 12_000 : 4_000);
  }
  const lightAt = (i: number, j: number): number => {
    const u = Math.min(i / stride, lightSide - 1.0001), v = Math.min(j / stride, lightSide - 1.0001);
    const a = Math.floor(u), b = Math.floor(v), fu = u - a, fv = v - b;
    const at = (di: number, dj: number): number => light[(b + dj) * lightSide + a + di];
    return (at(0, 0) * (1 - fu) + at(1, 0) * fu) * (1 - fv) + (at(0, 1) * (1 - fu) + at(1, 1) * fu) * fv;
  };
  for (let j = 0; j < side; j += 1) for (let i = 0; i < side; i += 1) {
    const x = originX + i * spacing;
    const z = originZ + j * spacing;
    const height = heightAt(i, j);
    const dx = (heightAt(i + 1, j) - heightAt(i - 1, j)) / (2 * spacing);
    const dz = (heightAt(i, j + 1) - heightAt(i, j - 1)) / (2 * spacing);
    const length = Math.hypot(dx, 1, dz);
    positions.push(i * spacing, height, j * spacing);
    normals.push(-dx / length, 1 / length, -dz / length);
    // Textured levels carry their colour in the texture; the far level carries it per vertex.
    // In a hill's shadow only the sky lights the ground.
    const shade = 0.42 + 0.58 * lightAt(i, j);
    if (level === 2) colours.push(...groundColour(x, z, height, Math.hypot(dx, dz), sampleIsWater(valueAt(i, j)), sampleIsWood(valueAt(i, j))).map(c => c * shade), 1);
    else colours.push(shade, shade, shade, 1);
    uvs.push(i / cells, j / cells);
    grain.push(x / GRAIN_METRES, z / GRAIN_METRES);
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
      grain.push(grain[index * 2], grain[index * 2 + 1]);
    }
    for (let n = 0; n < edge.length - 1; n += 1) if (positions[edge[n] * 3 + 1] !== SEABED_METRES || positions[edge[n + 1] * 3 + 1] !== SEABED_METRES) indices.push(edge[n], edge[n + 1], base + n, edge[n + 1], base + n + 1, base + n);
  }
  const data = new VertexData();
  data.positions = new Float32Array(positions);
  data.normals = new Float32Array(normals);
  data.colors = new Float32Array(colours);
  data.uvs = new Float32Array(uvs);
  data.uvs2 = new Float32Array(grain);
  data.indices = new Uint32Array(indices);
  mesh.setEnabled(indices.length > 0);
  data.applyToMesh(mesh);
  mesh.position.copyFromFloats(originX, 0, originZ);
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
  // Upload order +X, -X, +Y, -Y, +Z, -Z.
  const faces = Array.from({ length: 6 }, (_, face) => {
    const data = new Uint8Array(size * size * 4);
    for (let j = 0; j < size; j += 1) for (let i = 0; i < size; i += 1) {
      const a = (i + 0.5) / size * 2 - 1;
      const b = (j + 0.5) / size * 2 - 1;
      const length = Math.hypot(a, b, 1);
      const up = face === 2 ? 1 / length : face === 3 ? -1 / length : -b / length;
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

/**
 * Inland water for one chunk as one smooth surface over the water posts, padded one post into the banks.
 * The bed under water posts is sunk LOCH_DEPTH, so the banks rise through the padding and cut a smooth shoreline,
 * instead of the 10 m steps of flat rectangles. River heights are blended between neighbours so the surface slopes
 * downstream rather than stepping. Triangles go to two submeshes: still lochs first, then flowing rivers.
 * Returns false if the chunk has no inland water.
 */
function buildLoch(store: TerrainStore, mesh: Mesh, cx: number, cz: number, level: 0 | 1): boolean {
  const { valueAt, cells, spacing, originX, originZ } = chunkSamples(store, cx, cz, level);
  const side = cells + 1;
  const water = new Float32Array((side + 4) * (side + 4)).fill(Number.NaN);
  // Water post heights with a two-post border from the neighbouring chunks, so seams match.
  const w = (i: number, j: number): number => water[(j + 2) * (side + 4) + i + 2];
  for (let j = -2; j < side + 2; j += 1) for (let i = -2; i < side + 2; i += 1) {
    const value = valueAt(i, j);
    const height = sampleHeightMetres(value);
    if (sampleIsWater(value) && height > 0) water[(j + 2) * (side + 4) + i + 2] = height;
  }
  const around = (i: number, j: number, r: number): { mean: number; count: number } => {
    let sum = 0, count = 0;
    for (let dj = -r; dj <= r; dj += 1) for (let di = -r; di <= r; di += 1) {
      const h = w(i + di, j + dj);
      if (!Number.isNaN(h)) { sum += h; count += 1; }
    }
    return { mean: count ? sum / count : Number.NaN, count };
  };
  const surface = new Float32Array(side * side).fill(Number.NaN);
  const wide = new Uint8Array(side * side);
  let any = false;
  for (let j = 0; j < side; j += 1) for (let i = 0; i < side; i += 1) {
    const near = around(i, j, 1);
    if (!near.count) continue;
    // Water posts: blended with water neighbours (a no-op on a flat loch). Bank posts: the mean of the water beside them.
    surface[j * side + i] = near.mean;
    wide[j * side + i] = around(i, j, 2).count >= 20 ? 1 : 0;
    if (!Number.isNaN(w(i, j))) any = true;
  }
  if (!any) return false;
  const positions: number[] = [];
  const uvs: number[] = [];
  const colours: number[] = [];
  const index = new Int32Array(side * side).fill(-1);
  for (let j = 0; j < side; j += 1) for (let i = 0; i < side; i += 1) {
    const height = surface[j * side + i];
    if (Number.isNaN(height)) continue;
    index[j * side + i] = positions.length / 3;
    const x = i * spacing, z = j * spacing;
    positions.push(x, height, z);
    // UVs are world metres; the water materials scale them by their wave tiles.
    uvs.push(originX + x, originZ + z);
    // Water in a hill's shadow is darker, like the ground around it.
    const shade = 0.5 + 0.5 * sunlight(store.terrainHeight, originX + x, originZ + z, height);
    colours.push(shade, shade, shade, 1);
  }
  const still: number[] = [];
  const flowing: number[] = [];
  for (let j = 0; j < cells; j += 1) for (let i = 0; i < cells; i += 1) {
    const a = j * side + i;
    for (const triangle of [[a, a + side, a + 1], [a + 1, a + side, a + side + 1]]) {
      if (triangle.some(k => index[k] < 0)) continue;
      // Still if it borders open water and lies flat; flowing if narrow or sloping.
      const heights = triangle.map(k => surface[k]);
      const flat = Math.max(...heights) - Math.min(...heights) < 0.35;
      (flat && triangle.some(k => wide[k]) ? still : flowing).push(...triangle.map(k => index[k]));
    }
  }
  if (!still.length && !flowing.length) return false;
  const data = new VertexData();
  data.positions = new Float32Array(positions);
  data.normals = Float32Array.from(positions, (_, n) => (n % 3 === 1 ? 1 : 0));
  data.uvs = new Float32Array(uvs);
  data.colors = new Float32Array(colours);
  data.indices = new Uint32Array([...still, ...flowing]);
  data.applyToMesh(mesh);
  mesh.subMeshes = [];
  const vertices = positions.length / 3;
  if (still.length) new SubMesh(0, 0, vertices, 0, still.length, mesh);
  if (flowing.length) new SubMesh(1, 0, vertices, still.length, flowing.length, mesh);
  mesh.position.copyFromFloats(originX, 0, originZ);
  return true;
}

const SWELL_TILE = 220;
const CHOP_TILE = 37;
const SEA_SIZE = 160_000;

function createSea(scene: Scene): { update: (x: number, z: number, seconds: number) => void; material: PBRMaterial; swell: RawTexture; chop: RawTexture } {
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
  // Where low land and sea are too close for the depth buffer to separate, let the land win.
  material.zOffsetUnits = 8;
  sea.material = material;
  sea.isPickable = false;
  const fraction = (value: number): number => value - Math.floor(value);
  const update = (x: number, z: number, seconds: number): void => {
    const centreX = Math.round(x / 1_000) * 1_000;
    const centreZ = Math.round(z / 1_000) * 1_000;
    sea.position.copyFromFloats(centreX, 0, centreZ);
    // Anchor the wave pattern to the world, then let it travel, so it streams past correctly.
    swell.uOffset = fraction((centreX - SEA_SIZE / 2 - seconds * 6) / SWELL_TILE);
    swell.vOffset = fraction((centreZ - SEA_SIZE / 2 - seconds * 4) / SWELL_TILE);
    chop.uOffset = fraction((centreX - SEA_SIZE / 2 - seconds * 2.5) / CHOP_TILE);
    chop.vOffset = fraction((centreZ - SEA_SIZE / 2 + seconds * 1.5) / CHOP_TILE);
  };
  return { update, material, swell, chop };
}

/** Inland water: the sea's look, calmer, with world-metre UVs so waves stay anchored as chunks rebuild. */
function createLochWater(scene: Scene, sea: ReturnType<typeof createSea>): { material: MultiMaterial; update: (seconds: number) => void } {
  // Wavelets you can read distance from: small, high-contrast, and lighter or darker as they face the sky,
  // so the surface has a visible grain that rushes past at low level instead of a mirror finish.
  const waveletSlopes = waveSlopes(91, 32);
  // Each material builds its own copies: a cloned RawTexture renders as a single texel, which is why ripples never showed.
  const wavelets = (): Texture => rawTexture(scene, 512, (u, v) => {
    const [du, dv] = waveletSlopes(u, v);
    // Detail map layout: R albedo, G normal y, B roughness, A normal x.
    return [channel(1.8 * (0.75 * du + 0.45 * dv)), channel(dv), channel(0.3 + 2 * Math.hypot(du, dv)), channel(du)];
  });
  const swellSlopesInland = waveSlopes(11, 18);
  const make = (name: string, albedo: Color3, roughness: number, waves: number, ripples: number, tile: number): { material: PBRMaterial; swell: Texture; chop: Texture; tile: number } => {
    const material = new PBRMaterial(name, scene);
    material.albedoColor = albedo;
    material.metallic = 0;
    material.roughness = roughness;
    // At a low grazing angle Fresnel turns water into a uniform sky mirror that hides everything; keep it weak.
    material.environmentIntensity = 0.85;
    material.reflectionTexture = sea.material.reflectionTexture;
    const swell = rawTexture(scene, 512, (u, v) => {
      const [du, dv] = swellSlopesInland(u, v);
      return [channel(du), channel(dv), 255, 255];
    });
    const chop = wavelets();
    swell.uScale = swell.vScale = 1 / SWELL_TILE;
    chop.uScale = chop.vScale = 1 / tile;
    chop.anisotropicFilteringLevel = 8;
    material.bumpTexture = swell;
    material.bumpTexture.level = waves;
    material.detailMap.texture = chop;
    material.detailMap.isEnabled = true;
    material.detailMap.bumpLevel = ripples;
    material.detailMap.diffuseBlendLevel = 0.3;
    material.detailMap.roughnessBlendLevel = 0.5;
    material.zOffsetUnits = 4;
    material.backFaceCulling = false;
    return { material, swell, chop, tile };
  };
  // Lochs: wind-ruffled. Rivers: rougher, paler, smaller ripples, and running.
  const loch = make("loch-material", new Color3(0.012, 0.05, 0.065), 0.22, 0.35, 0.5, 10);
  const river = make("river-material", new Color3(0.03, 0.06, 0.06), 0.3, 0.45, 0.6, 6);
  const material = new MultiMaterial("inland-water", scene);
  material.subMaterials.push(loch.material, river.material);
  const fraction = (value: number): number => value - Math.floor(value);
  return {
    material,
    update: seconds => {
      loch.swell.uOffset = fraction(-seconds * 2.5 / SWELL_TILE);
      loch.swell.vOffset = fraction(-seconds * 1.6 / SWELL_TILE);
      loch.chop.uOffset = fraction(-seconds * 0.9 / loch.tile);
      loch.chop.vOffset = fraction(seconds * 0.6 / loch.tile);
      // One direction for all rivers: not true to each channel, but water that visibly runs.
      river.swell.uOffset = fraction(-seconds * 3 / SWELL_TILE);
      river.swell.vOffset = fraction(-seconds * 5 / SWELL_TILE);
      river.chop.uOffset = fraction(-seconds * 1.2 / river.tile);
      river.chop.vOffset = fraction(-seconds * 1.9 / river.tile);
    },
  };
}

function flatMaterial(scene: Scene, name: string, colour: Color3): StandardMaterial {
  const material = new StandardMaterial(name, scene);
  material.diffuseColor = colour;
  material.specularColor = Color3.Black();
  return material;
}

/**
 * Cast shadows for trees and buildings: flat dark ellipses stretched away from the low sun, one thin instance each,
 * tilted to follow the ground along their length. Cheap stand-ins for a shadow map.
 */
function createCastShadows(scene: Scene, store: TerrainStore, name: string): { mesh: Mesh; add: (out: number[], x: number, z: number, base: number, width: number, height: number) => void } {
  const mesh = MeshBuilder.CreateDisc(name, { radius: 0.5, tessellation: 12 }, scene);
  mesh.rotation.x = Math.PI / 2;
  mesh.bakeCurrentTransformIntoVertices();
  const material = new StandardMaterial(`${name}-material`, scene);
  material.disableLighting = true;
  material.diffuseColor = Color3.Black();
  material.emissiveColor = new Color3(0.01, 0.02, 0.02);
  material.alpha = 0.4;
  material.backFaceCulling = false;
  material.zOffset = -3;
  mesh.material = material;
  mesh.isPickable = false;
  mesh.alwaysSelectAsActiveMesh = true;
  mesh.setEnabled(false);
  const horizontal = Math.hypot(SUN_TOWARD[0], SUN_TOWARD[2]);
  const ax = -SUN_TOWARD[0] / horizontal, az = -SUN_TOWARD[2] / horizontal;
  return {
    mesh,
    add: (out, x, z, base, width, height) => {
      const length = width + height * SHADOW_REACH;
      // Starts under the object and reaches away from the sun.
      const cx = x + ax * (length - width) / 2, cz = z + az * (length - width) / 2;
      const tail = store.terrainHeight(x + ax * (length - width), z + az * (length - width));
      const rise = tail - base;
      out.push(width * az, 0, -width * ax, 0, 0, 1, 0, 0, length * ax, rise, length * az, 0, cx, (base + tail) / 2 + 0.6, cz, 1);
    },
  };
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
  const castShadows = createCastShadows(scene, store, "building-shadows");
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

  const radius = 4_500;
  let lastX = Number.NaN;
  let lastZ = Number.NaN;
  let loaded = 0;
  return (x, z) => {
    const near = manifest.buildingChunks.filter(key => chunkDistance(key % manifest.chunksPerSide, Math.floor(key / manifest.chunksPerSide), x, z) < radius);
    near.forEach(key => loadBuildings(store, key));
    const ready = near.filter(key => buildingCache.get(key)).length;
    if (ready === loaded && Math.hypot(x - lastX, z - lastZ) < 600) return;
    loaded = ready;
    lastX = x;
    lastZ = z;
    const wallMatrices: number[] = [];
    const roofMatrices: number[] = [];
    const shadowMatrices: number[] = [];
    for (const key of near) {
      const data = buildingCache.get(key);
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
        castShadows.add(shadowMatrices, px, pz, ground + 0.5, Math.sqrt(length * width) * 1.15, height + Math.min(3.5, width * 0.3));
      }
    }
    for (const field of region.airfields) {
      const [tx, tz] = field.tower;
      castShadows.add(shadowMatrices, tx, tz, field.elevation, 19, 22);
      for (const h of field.hangars) {
        castShadows.add(shadowMatrices, ...h.centre, field.elevation, Math.sqrt(h.width * h.depth), h.height);
      }
    }
    for (const [mesh, matrices] of [[walls, wallMatrices], [roofs, roofMatrices], [castShadows.mesh, shadowMatrices]] as const) {
      mesh.setEnabled(matrices.length > 0);
      if (matrices.length) mesh.thinInstanceSetBuffer("matrix", new Float32Array(matrices), 16, false);
    }
  };
}

/** Woodland trees on mapped wood cells: clumped, mixed conifer and broadleaf, ragged edges. Species mix is illustrative. */
function createWoodland(scene: Scene, store: TerrainStore): (x: number, z: number) => void {
  // Two illustrative species (OS woodland carries no species): conifer cones and rounder broadleaf crowns.
  const conifer = MeshBuilder.CreateCylinder("conifer", { height: 14, diameterTop: 0, diameterBottom: 7, tessellation: 6 }, scene);
  const broadleaf = MeshBuilder.CreateSphere("broadleaf", { diameter: 9, segments: 4 }, scene);
  for (const mesh of [conifer, broadleaf]) {
    mesh.material = flatMaterial(scene, `${mesh.name}-material`, Color3.White());
    mesh.alwaysSelectAsActiveMesh = true;
  }
  const castShadows = createCastShadows(scene, store, "tree-shadows");
  const spacing = 26;
  const radius = 2_200;
  let roads = createRoadIndex();
  let roadTiles: number[] = [];
  let lastX = Number.NaN;
  let lastZ = Number.NaN;
  const smooth = (a: number, b: number, t: number): number => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
  return (x, z) => {
    if (Math.hypot(x - lastX, z - lastZ) < 350) return;
    // Include neighbouring tiles within a road half-width plus the largest crown.
    // Wait for their map data before committing a new set of trees and shadows.
    const side = manifest.chunksPerSide;
    const near = manifest.mapChunks?.filter(key =>
      chunkDistance(key % side, Math.floor(key / side), x, z) <= radius + 20) ?? [];
    if (near.some(key => !mapCache.get(key))) return;
    if (near.length !== roadTiles.length || near.some((key, i) => roadTiles[i] !== key)) {
      roads = createRoadIndex();
      for (const key of near) {
        roads.addTile(mapCache.get(key)!, manifest.westMetres + (key % side) * chunkMetres,
          manifest.southMetres + Math.floor(key / side) * chunkMetres);
      }
      roadTiles = near;
    }
    lastX = x;
    lastZ = z;
    const kinds = [{ m: [] as number[], c: [] as number[] }, { m: [] as number[], c: [] as number[] }];
    const shadows: number[] = [];
    for (let gz = Math.floor((z - radius) / spacing); gz * spacing < z + radius; gz += 1) {
      for (let gx = Math.floor((x - radius) / spacing); gx * spacing < x + radius; gx += 1) {
        const px = (gx + hash(gx, gz)) * spacing;
        const pz = (gz + hash(gz + 11, gx - 5)) * spacing;
        if (Math.hypot(px - x, pz - z) > radius) continue;
        if (!store.isWood(px, pz)) continue;
        // Clumps and glades, so a wood is not an even lattice.
        const clump = smooth(0.3, 0.62, noise(px / 85, pz / 85)) * 0.8 + 0.2;
        let keep = clump;
        let edge = 1;
        // Wood edges are ragged and lower: thin the trees whose neighbours are not woodland.
        const reach = 30;
        if (!store.isWood(px + reach, pz) || !store.isWood(px - reach, pz) || !store.isWood(px, pz + reach) || !store.isWood(px, pz - reach)) { keep *= 0.45; edge = 0.8; }
        if (hash(gx + 3, gz + 19) > keep) continue;
        const height = store.terrainHeight(px, pz);
        const lowland = 1 - smooth(120, 380, height);
        const mixed = smooth(0.45, 0.7, noise(px / 400 + 31, pz / 400 - 17)) * (0.35 + 0.65 * lowland);
        const kind = hash(gx - 9, gz + 5) < mixed ? 1 : 0;
        const size = (0.55 + Math.pow(hash(gx + 7, gz - 3), 1.6) * 0.95) * edge;
        const slim = 0.8 + hash(gx + 21, gz + 2) * 0.45;
        const yaw = hash(gx - 31, gz + 13) * Math.PI * 2;
        const sx = size * slim, sy = size * (kind === 1 ? 1.25 : 1.1 + hash(gx, gz + 41) * 0.25), c = Math.cos(yaw), sn = Math.sin(yaw);
        const diameter = (kind === 1 ? 9 : 7) * sx;
        if (roadTiles.length && roads.overlaps(px, pz, diameter / 2)) continue;
        if (store.airfields.overlaps(px, pz, diameter / 2)) continue;
        const lift = (kind === 1 ? 3.4 : 6.5) * sy;
        kinds[kind].m.push(sx * c, 0, -sx * sn, 0, 0, sy, 0, 0, sx * sn, 0, sx * c, 0, px, height + lift, pz, 1);
        castShadows.add(shadows, px, pz, height, diameter * 0.85, kind === 1 ? lift + 4.5 * sy : lift + 7 * sy);
        const shade = 0.7 + hash(gx + 5, gz - 29) * 0.6;
        const base: Rgb = kind === 1 ? [0.2, 0.23, 0.1] : [0.06, 0.12, 0.075];
        kinds[kind].c.push(base[0] * shade, base[1] * shade, base[2] * shade, 1);
      }
    }
    castShadows.mesh.setEnabled(shadows.length > 0);
    if (shadows.length) castShadows.mesh.thinInstanceSetBuffer("matrix", new Float32Array(shadows), 16, false);
    [conifer, broadleaf].forEach((mesh, i) => {
      mesh.setEnabled(kinds[i].m.length > 0);
      if (!kinds[i].m.length) return;
      mesh.thinInstanceSetBuffer("matrix", new Float32Array(kinds[i].m), 16, false);
      mesh.thinInstanceSetBuffer("color", new Float32Array(kinds[i].c), 4, false);
    });
  };
}


/**
 * One static, coarse mesh of the ground beyond the mapped data, reaching OUTER_REACH_METRES past every edge.
 * It overlaps the mapped area by one cell, a few metres low, so the mapped chunks cover the join.
 */
function createOuterRing(scene: Scene, store: TerrainStore, material: StandardMaterial): Mesh {
  const { box } = store;
  const cell = 1_000;
  const west = box.west - OUTER_REACH_METRES, south = box.south - OUTER_REACH_METRES;
  const side = Math.ceil((box.east - box.west + 2 * OUTER_REACH_METRES) / cell) + 1;
  const inner = { west: box.west + cell, south: box.south + cell, east: box.east - cell, north: box.north - cell };
  const positions: number[] = [], colours: number[] = [], indices: number[] = [];
  const heights = new Float32Array(side * side);
  for (let j = 0; j < side; j += 1) for (let i = 0; i < side; i += 1) {
    const x = west + i * cell, z = south + j * cell;
    const inside = x > box.west && x < box.east && z > box.south && z < box.north;
    heights[j * side + i] = Math.max(SEABED_METRES, store.terrainHeight(x, z) - (inside ? 60 : 0));
  }
  const sun = SUN_TOWARD;
  for (let j = 0; j < side; j += 1) for (let i = 0; i < side; i += 1) {
    const x = west + i * cell, z = south + j * cell, h = heights[j * side + i];
    const at = (di: number, dj: number): number => heights[Math.min(side - 1, Math.max(0, j + dj)) * side + Math.min(side - 1, Math.max(0, i + di))];
    const dx = (at(1, 0) - at(-1, 0)) / (2 * cell), dz = (at(0, 1) - at(0, -1)) / (2 * cell);
    const length = Math.hypot(dx, 1, dz);
    const facing = (-dx * sun[0] + sun[1] - dz * sun[2]) / length / sun[1];
    const shade = 0.5 + 0.5 * Math.min(1.3, Math.max(0, facing));
    positions.push(x, h, z);
    // Satellite regions are greener and darker than the illustrative palette; lean towards their typical colour.
    const base = groundColour(x, z, h, Math.hypot(dx, dz), h <= 0, false);
    const tinted = region.imagery && h > 0 ? mix(base, [0.2, 0.3, 0.14], 0.55) : base;
    colours.push(...tinted.map(c => c * shade), 1);
  }
  for (let j = 0; j < side - 1; j += 1) for (let i = 0; i < side - 1; i += 1) {
    const x0 = west + i * cell, z0 = south + j * cell;
    if (x0 >= inner.west && x0 + cell <= inner.east && z0 >= inner.south && z0 + cell <= inner.north) continue;
    const a = j * side + i;
    indices.push(a, a + 1, a + side, a + 1, a + side + 1, a + side);
  }
  const mesh = new Mesh("terrain-outer", scene);
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  data.colors = colours;
  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  data.normals = normals;
  data.applyToMesh(mesh);
  mesh.material = material;
  mesh.isPickable = false;
  mesh.freezeWorldMatrix();
  return mesh;
}

export function createWorld(scene: Scene, store: TerrainStore): { update: (x: number, z: number, seconds: number, patrol?: PatrolShip[]) => void } {
  // Ground grain repeating every GRAIN_METRES: clumps from 16 m down to 1 m, the scales the
  // 10 m imagery cannot show. Their rush past is what tells height and speed near the ground.
  const grainTexture = rawTexture(scene, 512, (u, v) => {
    const smooth = (period: number): number => { const n = noiseTile(u, v, period); return n * n * (3 - 2 * n); };
    const clumps = smooth(8) * 0.3 + smooth(16) * 0.25 + smooth(32) * 0.2 + smooth(64) * 0.15 + smooth(128) * 0.1;
    const tufts = Math.max(0, smooth(96) - 0.62) * 2.2;
    const value = Math.round(Math.min(255, Math.max(0, 128 + 120 * (clumps - 0.5) - 60 * tufts)));
    // Detail map layout: R albedo; the other channels are neutral.
    return [value, 128, 128, 128];
  });
  grainTexture.coordinatesIndex = 1;
  const groundMaterial = (name: string): StandardMaterial => {
    const material = new StandardMaterial(name, scene);
    material.specularColor = Color3.Black();
    material.ambientColor = new Color3(0.35, 0.38, 0.4);
    material.backFaceCulling = false;
    return material;
  };
  const farGround = groundMaterial("terrain-far");
  createOuterRing(scene, store, farGround);
  const nearGround = new Map<number, StandardMaterial>();

  const side = manifest.chunksPerSide;
  const chunks = manifest.chunks.map(key => {
    const mesh = new Mesh(`terrain-${key}`, scene);
    mesh.material = farGround;
    mesh.isPickable = false;
    return { key, cx: key % side, cz: Math.floor(key / side), mesh, level: -1, pixels: 0 };
  });
  const sea = createSea(scene);
  const updateSea = sea.update;
  const lochWater = createLochWater(scene, sea);
  const lochs = new Map<number, Mesh>();
  const airfields = region.airfields.map(field => createAirfield(scene, field, store.groundHeight));
  const ships: Array<{ vessel: Vessel; ship: typeof FLEET[number] }> = FLEET.map(ship => ({ vessel: createShip(scene, ship.kind, ship.id), ship }));
  const placeShips = (seconds: number, patrol?: PatrolShip[]): void => {
    for (const { vessel, ship } of ships) {
      const contact = patrol?.find(s => s.id === ship.id);
      const at = contact?.motion ?? shipMotion(ship, seconds);
      vessel.place(at.north, at.east, at.heading, seconds, contact);
    }
  };
  placeShips(0);
  const updateWoodland = createWoodland(scene, store);
  const updateBuildings = createBuildings(scene, store);
  let first = true;

  return {
    update: (x, z, seconds, patrol) => {
      placeShips(seconds, patrol);
      // One rebuild per frame after the first, nearest first, to avoid hitches.
      const stale: Array<{ chunk: typeof chunks[number]; level: 0 | 1 | 2; pixels: number; distance: number }> = [];
      for (const chunk of chunks) {
        const distance = chunkDistance(chunk.cx, chunk.cz, x, z);
        if (distance < DETAIL_RADIUS) void loadDetail(store, chunk.key);
        else if (distance > DETAIL_RADIUS * 1.8) store.detail.delete(chunk.key);
        if (distance < MIDDLE_RADIUS) { loadMap(chunk.key); loadBuildings(store, chunk.key); loadImagery(chunk.key); }
        else if (morayImagery && distance > MIDDLE_RADIUS + chunkMetres) {
          const bitmap = imageryCache.get(chunk.key);
          if (bitmap) {
            bitmap.close();
            imageryCache.delete(chunk.key);
          }
        }
        const mapped = Boolean(mapCache.get(chunk.key) && buildingCache.get(chunk.key)) && imageryCache.get(chunk.key) !== null;
        const level = distance < DETAIL_RADIUS && store.detail.has(chunk.key) && mapped ? 0
          : distance < MIDDLE_RADIUS && mapped ? 1 : 2;
        // Hysteresis avoids uploading a new texture repeatedly near the boundary.
        const fineMap = morayImagery && level === 0 && mapCache.get(chunk.key)?.length
          && distance < (chunk.pixels === ROAD_PIXELS ? 3_000 : 2_000);
        const pixels = level === 2 ? 0 : fineMap ? ROAD_PIXELS : TEXTURE_PIXELS[level];
        if (level !== chunk.level || pixels !== chunk.pixels) stale.push({ chunk, level, pixels, distance });
      }
      stale.sort((a, b) => a.distance - b.distance);
      for (const { chunk, level, pixels } of first ? stale : stale.slice(0, 1)) {
        const rebuild = level !== chunk.level;
        if (rebuild) buildChunk(store, chunk.mesh, chunk.cx, chunk.cz, level);
        chunk.level = level;
        chunk.pixels = pixels;
        if (level === 2 || !lochs.has(chunk.key)) {
          lochs.get(chunk.key)?.dispose();
          lochs.delete(chunk.key);
        }
        if (rebuild && level !== 2) {
          const lochMesh = lochs.get(chunk.key) ?? new Mesh(`loch-${chunk.key}`, scene);
          if (buildLoch(store, lochMesh, chunk.cx, chunk.cz, level)) {
            lochMesh.material = lochWater.material;
            lochMesh.isPickable = false;
            lochs.set(chunk.key, lochMesh);
          } else {
            lochMesh.dispose();
            lochs.delete(chunk.key);
          }
        }
        nearGround.get(chunk.key)?.diffuseTexture?.dispose();
        if (level === 2) {
          nearGround.get(chunk.key)?.dispose();
          nearGround.delete(chunk.key);
          chunk.mesh.material = farGround;
          continue;
        }
        let material = nearGround.get(chunk.key);
        if (!material) {
          material = groundMaterial(`terrain-near-${chunk.key}`);
          material.detailMap.texture = grainTexture;
          material.detailMap.isEnabled = true;
          material.detailMap.diffuseBlendLevel = 0.6;
          nearGround.set(chunk.key, material);
        }
        chunk.mesh.material = material;
        applyGroundTexture(scene, chunk.mesh, store, chunk.cx, chunk.cz, pixels, mapCache.get(chunk.key)!, buildingCache.get(chunk.key)!, imageryCache.get(chunk.key) ?? false);
      }
      first = false;
      updateSea(x, z, seconds);
      lochWater.update(seconds);
      updateWoodland(x, z);
      updateBuildings(x, z);
      if (scene.activeCamera) for (const airfield of airfields) airfield.update(scene.activeCamera.globalPosition);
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
