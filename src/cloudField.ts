import { SUN_TOWARD } from "./sun.ts";
import { CLOUD_SPAN } from "./airLight.ts";
import type { Weather } from "./missions.ts";

// Visual presets for low-level flying. Heights are metres above mean sea level.
// The two cloudy presets share a vertical scale so the sunlight paths agree.
export const layerDepth = 1050;
export const conditions = {
  clear:  { base: 950, cover: 0, mist: 0 },
  broken: { base: 920, cover: 1, mist: .14 },
  mist:   { base: 560, cover: 2, mist: 1 },
} satisfies Record<Weather, object>;

// Keep the sun several texels wide on small screens. Bound the cost of
// integrating the cloud volume on high pixel density and ultrawide displays.
export function skyBufferSize(width: number, height: number) {
  const scale = Math.min(.625, 1080 / width, 640 / height);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

// Successive tiles hold accumulated cloud light and transmission along the
// camera rays. Spend more depth samples on the first few hundred metres.
export const cloudAtlas = { columns: 6, rows: 4, near: 120, reach: 21500 };
export const cloudStep = Math.log2(1 + cloudAtlas.reach / cloudAtlas.near) / (cloudAtlas.columns * cloudAtlas.rows - 1);

// Limit the cost on phones as well as large displays. Round each tile
// separately so every depth starts on a whole texel, even after a resize.
export function cloudAtlasSize(width: number, height: number) {
  const scale = Math.min(1 / 12, 160 / Math.max(width, height), 90 / Math.min(width, height));
  return {
    width: cloudAtlas.columns * Math.max(1, Math.round(width * scale)),
    height: cloudAtlas.rows * Math.max(1, Math.round(height * scale)),
  };
}

const unit = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => unit(x) ** 2 * (3 - 2 * unit(x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

// Periodic value noise. A different number of cells vertically keeps the
// billows round even though the volume is much wider than it is deep.
function noise(period: number, levels: number) {
  let seed = 713 + period;
  const plane = period * period;
  const field = Float32Array.from({ length: plane * (levels + 1) }, () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  });
  return (u: number, v: number, h: number) => {
    const x = u * period, z = v * period, y = h * levels;
    const i = Math.floor(x), j = Math.floor(z), k = Math.floor(y);
    const a = ease(x - i), b = ease(z - j), c = ease(y - k);
    const dx = i + 1 === period ? 1 - period : 1;
    const dz = j + 1 === period ? period - plane : period;
    const n = i + j * period + k * plane;
    return mix(
      mix(mix(field[n], field[n+dx], a), mix(field[n+dz], field[n+dz+dx], a), b),
      mix(mix(field[n+plane], field[n+plane+dx], a), mix(field[n+plane+dz], field[n+plane+dz+dx], a), b), c);
  };
}

export const cloudWidth = 192, cloudLayers = 32;

// RG and BA each store density and sun transmission for a complete weather
// preset. Advection moves the volume as a unit, so its lighting is stable.
export function buildCloudField(coverage: (u: number, v: number) => number) {
  const side = cloudWidth, plane = side * side;
  const data = new Uint8Array(plane * cloudLayers * 4);
  const billow = noise(17, 2), tuft = noise(41, 4), wisps = noise(89, 8);
  const bank = new Float32Array(plane);
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++)
    bank[j * side + i] = coverage((i + .5) / side, (j + .5) / side);
  const [sx, sy, sz] = SUN_TOWARD;
  const step = layerDepth / cloudLayers / sy;
  const dx = sx * step * side / CLOUD_SPAN, dz = sz * step * side / CLOUD_SPAN;
  const x0 = Math.floor(dx), z0 = Math.floor(dz);
  for (let k = cloudLayers - 1; k >= 0; k--) {
    const h = (k + .5) / cloudLayers;
    const envelope = ease((h - .02) / .16) * ease((.98 - h) / .49);
    for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
      const n = 4 * (k * plane + j * side + i);
      const u = (i + .5) / side, v = (j + .5) / side;
      const shape = bank[j * side + i] * .55 + billow(u,v,h) * .21 + tuft(u,v,h) * .15 + wisps(u,v,h) * .09;
      const value = shape - .38 * (1 - envelope);
      data[n] = Math.round(255 * ease((value - .49) / .19) * envelope);
      data[n+2] = Math.round(255 * ease((value - .34) / .21) * envelope);
      // March from the sun-facing slice downwards, gathering light from the
      // four adjacent voxels one step sunward. Wrap across both horizontal seams.
      const x = (i + side + x0) % side, z = (j + side + z0) % side;
      const p = 4 * ((k + 1) * plane + z * side + x);
      const east = x === side - 1 ? 4 * (1 - side) : 4;
      const north = z === side - 1 ? 4 * (side - plane) : 4 * side;
      for (let m = 1; m <= 3; m += 2) {
        const t = p + m;
        const incoming = k === cloudLayers - 1 ? 255 : mix(
          mix(data[t], data[t+east], dx-x0), mix(data[t+north], data[t+north+east], dx-x0), dz-z0);
        data[n+m] = Math.round(incoming * Math.exp(-data[n+m-1] / 255 * step * .0032));
      }
    }
  }
  return data;
}
