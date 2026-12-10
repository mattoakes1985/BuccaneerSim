/** Seamless sky: a gradient and cloud layer computed from view direction, so there is no join. */
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Engine } from "@babylonjs/core/Engines/engine";
import type { Scene } from "@babylonjs/core/scene";
import { SUN_TOWARD } from "./sun";

export const HORIZON_COLOUR: [number, number, number] = [0.66, 0.73, 0.8];
const ZENITH = [0.22, 0.42, 0.68];
const CLOUD = [0.9, 0.91, 0.93];
const WIDTH = 2048;
const HEIGHT = 1024;

const hash = (x: number, y: number, z: number): number => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
const smooth = (t: number): number => t * t * (3 - 2 * t);
function noise(x: number, y: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  const u = smooth(x - i), v = smooth(y - j), w = smooth(z - k);
  const at = (a: number, b: number, c: number): number => hash(i + a, j + b, k + c);
  const row = (b: number, c: number): number => at(0, b, c) + (at(1, b, c) - at(0, b, c)) * u;
  const near = row(0, 0) + (row(1, 0) - row(0, 0)) * v;
  const far = row(0, 1) + (row(1, 1) - row(0, 1)) * v;
  return near + (far - near) * w;
}

/** Colour in a view direction (unit vector, y up). */
export function skyColour(x: number, y: number, z: number): [number, number, number] {
  const up = Math.max(0, y);
  const blend = Math.pow(up, 0.55);
  // Project onto a flat cloud deck so clouds foreshorten towards the horizon.
  const reach = 1 / (up + 0.09);
  let density = 0;
  let weight = 0.5;
  let frequency = 1.3;
  for (let octave = 0; octave < 5; octave += 1) {
    density += weight * noise(x * reach * frequency + 17, octave * 7.3, z * reach * frequency + 31);
    weight *= 0.5;
    frequency *= 2.07;
  }
  // Clouds fade into haze at the horizon.
  const cover = smooth(Math.max(0, Math.min(1, (density - 0.47) / 0.25))) * Math.min(1, up * 9);
  // Warm haze around the low sun, strongest near the horizon; clouds near it are lit from behind.
  const toward = Math.max(0, x * SUN_TOWARD[0] + y * SUN_TOWARD[1] + z * SUN_TOWARD[2]);
  const glow = 0.32 * Math.pow(toward, 10) + 0.14 * Math.pow(toward, 3) * (1 - blend)
    // The sun: a disc about 0.6 degrees across in a tight bright halo.
    + (toward > 0.99995 ? 2 : 0) + 0.9 * Math.pow(toward, 3000) + 0.35 * Math.pow(toward, 300);
  return [0, 1, 2].map(c => {
    const clear = HORIZON_COLOUR[c] + (ZENITH[c] - HORIZON_COLOUR[c]) * blend;
    const sky = clear + (CLOUD[c] - clear) * cover * 0.85;
    return Math.min(1, sky + glow * [1, 0.82, 0.58][c] * (1 - cover * 0.4));
  }) as [number, number, number];
}

export function createSky(scene: Scene): Mesh {
  const data = new Uint8Array(WIDTH * HEIGHT * 4);
  for (let j = 0; j < HEIGHT; j += 1) {
    const elevation = (j + 0.5) / HEIGHT * Math.PI - Math.PI / 2;
    for (let i = 0; i < WIDTH; i += 1) {
      const azimuth = (i + 0.5) / WIDTH * 2 * Math.PI;
      const colour = skyColour(Math.cos(elevation) * Math.sin(azimuth), Math.sin(elevation), Math.cos(elevation) * Math.cos(azimuth));
      data.set([colour[0] * 255, colour[1] * 255, colour[2] * 255, 255], (j * WIDTH + i) * 4);
    }
  }
  const texture = RawTexture.CreateRGBATexture(data, WIDTH, HEIGHT, scene, false, false, Texture.BILINEAR_SAMPLINGMODE, Engine.TEXTURETYPE_UNSIGNED_BYTE);
  texture.wrapU = Texture.WRAP_ADDRESSMODE;
  texture.wrapV = Texture.CLAMP_ADDRESSMODE;

  // An explicit grid whose first and last columns share positions, so the texture wraps cleanly.
  const columns = 96, rows = 48, radius = 95_000;
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  for (let j = 0; j <= rows; j += 1) {
    const elevation = j / rows * Math.PI - Math.PI / 2;
    for (let i = 0; i <= columns; i += 1) {
      const azimuth = i / columns * 2 * Math.PI;
      positions.push(radius * Math.cos(elevation) * Math.sin(azimuth), radius * Math.sin(elevation), radius * Math.cos(elevation) * Math.cos(azimuth));
      uvs.push(i / columns, j / rows);
    }
  }
  for (let j = 0; j < rows; j += 1) for (let i = 0; i < columns; i += 1) {
    const a = j * (columns + 1) + i;
    indices.push(a, a + 1, a + columns + 1, a + 1, a + columns + 2, a + columns + 1);
  }
  const sky = new Mesh("sky", scene);
  const data3d = new VertexData();
  data3d.positions = positions;
  data3d.uvs = uvs;
  data3d.indices = indices;
  data3d.applyToMesh(sky);
  sky.infiniteDistance = true;
  sky.isPickable = false;
  const material = new StandardMaterial("sky-material", scene);
  material.disableLighting = true;
  material.fogEnabled = false;
  material.backFaceCulling = false;
  material.diffuseColor = Color3.Black();
  material.specularColor = Color3.Black();
  material.emissiveTexture = texture;
  sky.material = material;
  return sky;
}

