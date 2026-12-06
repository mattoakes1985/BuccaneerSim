/**
 * Paint ageing on raw RGBA pixels (no canvas needed, so it can be tested): colour unification so every painted
 * surface shares one navy-grey, dirt gathered in creases and around raised detail, and large-scale mottling and streaks.
 * The thresholds are tuned by eye against the reference photographs, not measured from them.
 */
export interface Rgb { r: number; g: number; b: number }

const luma = (r: number, g: number, b: number): number => 0.299 * r + 0.587 * g + 0.114 * b;
const clamp255 = (v: number): number => (v < 0 ? 0 : v > 255 ? 255 : v);
const smooth = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Median brightness of the painted body of a texture, ignoring near-black print and white lettering. */
export function bodyLuma(d: Uint8ClampedArray, low = 25, high = 220): number {
  const hist = new Uint32Array(256); let count = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) continue;
    const y = Math.round(luma(d[i], d[i + 1], d[i + 2]));
    if (y >= low && y <= high) { hist[y] += 1; count += 1; }
  }
  if (!count) return Number.NaN;
  let acc = 0;
  for (let y = 0; y < 256; y += 1) { acc += hist[y]; if (acc >= count / 2) return y; }
  return 128;
}

/**
 * Re-colours a texture so its painted body has the target colour (same median brightness and hue everywhere),
 * keeping its light and dark detail. Strongly coloured print (yellow stripes, orange marks) is left as it was.
 */
export function normaliseToPaint(d: Uint8ClampedArray, target: Rgb): void {
  const body = bodyLuma(d);
  const targetLuma = luma(target.r, target.g, target.b);
  if (Number.isNaN(body)) return;
  const k = targetLuma / Math.max(body, 1);
  const tint = { r: target.r / targetLuma, g: target.g / targetLuma, b: target.b / targetLuma };
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    const y = luma(r, g, b);
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const keep = mx > 40 ? smooth(0.2, 0.45, (mx - mn) / mx) : 0;
    // Bright print keeps more of its brightness, and stays closer to neutral, so lettering still reads.
    const lift = smooth(225, 255, y);
    const scale = k + (1 - k) * lift;
    const tintAmount = 1 - 0.55 * smooth(215, 255, y);
    const ys = y * scale;
    const tr = ys * (1 + (tint.r - 1) * tintAmount), tg = ys * (1 + (tint.g - 1) * tintAmount), tb = ys * (1 + (tint.b - 1) * tintAmount);
    d[i] = clamp255(tr + (r * 0.78 - tr) * keep);
    d[i + 1] = clamp255(tg + (g * 0.78 - tg) * keep);
    d[i + 2] = clamp255(tb + (b * 0.78 - tb) * keep);
  }
}

/** Running-sum box blur of a float map, two passes each way. */
function blur(map: Float32Array, w: number, h: number, radius: number): Float32Array {
  const tmp = new Float32Array(map.length), out = new Float32Array(map);
  for (let pass = 0; pass < 2; pass += 1) {
    for (let y = 0; y < h; y += 1) {
      let sum = 0; const row = y * w;
      for (let x = -radius; x <= radius; x += 1) sum += out[row + Math.max(0, Math.min(w - 1, x))];
      for (let x = 0; x < w; x += 1) {
        tmp[row + x] = sum / (2 * radius + 1);
        sum += out[row + Math.min(w - 1, x + radius + 1)] - out[row + Math.max(0, x - radius)];
      }
    }
    for (let x = 0; x < w; x += 1) {
      let sum = 0;
      for (let y = -radius; y <= radius; y += 1) sum += tmp[Math.max(0, Math.min(h - 1, y)) * w + x];
      for (let y = 0; y < h; y += 1) {
        out[y * w + x] = sum / (2 * radius + 1);
        sum += tmp[Math.min(h - 1, y + radius + 1) * w + x] - tmp[Math.max(0, y - radius) * w + x];
      }
    }
  }
  return out;
}

/** Dirt collects around edges, seams, screws and print: the texture's own detail decides where. Strength about 0..1. */
export function addCreviceDirt(d: Uint8ClampedArray, w: number, h: number, strength: number): void {
  const gray = new Float32Array(w * h);
  for (let i = 0; i < w * h; i += 1) gray[i] = luma(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
  const edge = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y += 1) for (let x = 1; x < w - 1; x += 1) {
    const o = y * w + x;
    const gx = gray[o + 1] - gray[o - 1] + 0.5 * (gray[o - w + 1] - gray[o - w - 1] + gray[o + w + 1] - gray[o + w - 1]);
    const gy = gray[o + w] - gray[o - w] + 0.5 * (gray[o + w + 1] - gray[o - w + 1] + gray[o + w - 1] - gray[o - w - 1]);
    edge[o] = Math.min(1, Math.hypot(gx, gy) / 90);
  }
  const spread = blur(edge, w, h, Math.max(2, Math.round(Math.max(w, h) / 220)));
  for (let i = 0; i < w * h; i += 1) {
    const dirt = Math.max(0, Math.min(1, spread[i] * 3.2 - 0.12)) * strength;
    if (!dirt) continue;
    const f = 1 - 0.55 * dirt;
    d[i * 4] = d[i * 4] * f; d[i * 4 + 1] = d[i * 4 + 1] * f * 0.97; d[i * 4 + 2] = d[i * 4 + 2] * f * 0.9; // grease runs warm and dark
  }
}

const hash = (x: number, y: number, seed: number): number => {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 2147483647);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
};

/** Value noise in 0..1 with its own cell size per axis. */
export function valueNoise(x: number, y: number, cellX: number, cellY: number, seed: number): number {
  const fx = x / cellX, fy = y / cellY, ix = Math.floor(fx), iy = Math.floor(fy);
  const tx = fx - ix, ty = fy - iy, sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
  const a = hash(ix, iy, seed), b = hash(ix + 1, iy, seed), c = hash(ix, iy + 1, seed), e = hash(ix + 1, iy + 1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + e) * sx * sy;
}

/** Large-scale mottling plus vertical wipe and drip streaks, multiplied over the colour. Amount about 0..1. */
export function addMottle(d: Uint8ClampedArray, w: number, h: number, seed: number, amount: number): void {
  const base = Math.max(w, h) / 5;
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    let n = 0, a = 0.5, total = 0, cell = base;
    for (let o = 0; o < 5; o += 1) { n += a * valueNoise(x, y, cell, cell, seed + o * 7); total += a; a *= 0.55; cell /= 2; }
    n = n / total - 0.5;
    const streak = valueNoise(x, y, Math.max(3, w / 55), h / 2.2, seed + 101) - 0.5;
    const f = 1 + amount * (n * 1.1 + Math.min(0, streak) * 1.2);
    const i = (y * w + x) * 4;
    d[i] = clamp255(d[i] * f); d[i + 1] = clamp255(d[i + 1] * f); d[i + 2] = clamp255(d[i + 2] * f);
  }
}
