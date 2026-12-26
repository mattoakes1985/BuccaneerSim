import { SUN_TOWARD } from "./sun.ts";

export const CLOUD_HEIGHT = 2100;
export const CLOUD_SPAN = 24576;
export const WIND = [12, 4] as const;
export const HORIZON_COLOUR: [number, number, number] = [0.73, 0.79, 0.85];

const hash = (i: number, j: number) => {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
const smooth = (x: number) => x * x * (3 - 2 * x);
const unit = (x: number) => Math.max(0, Math.min(1, x));

function noise(u: number, v: number, period: number) {
  const x = u * period, y = v * period;
  const i = Math.floor(x), j = Math.floor(y);
  const a = smooth(x - i), b = smooth(y - j);
  const at = (di: number, dj: number) => hash((i + di) % period, (j + dj) % period);
  return (at(0,0) * (1-a) + at(1,0) * a) * (1-b) + (at(0,1) * (1-a) + at(1,1) * a) * b;
}

// One mipmapped tile. R is cloud density, G grass tufts, B broken rock strata,
// A clumped scrub. The surface channels are sampled in metres independently of R.
export function landscapeTexel(u: number, v: number) {
  const n = (p: number) => noise(u, v, p);
  const broad = n(5) * .43 + n(12) * .26 + n(25) * .15 + n(51) * .09 + n(99) * .07;
  const clumps = n(19) * .4 + n(37) * .35 + n(75) * .25;
  const speckle = n(220) - .5;
  const seam = noise(u + 1, v * 3 + clumps * .047, 38);
  return [
    unit((broad - .31) * 2.6),
    unit(.5 + (n(85) - .5) * .65 + speckle * .65 + (clumps - .5) * .36),
    unit(.49 + (seam - .5) * .78 + (clumps - .5) * .43 + speckle * .36),
    unit(.5 + (clumps - .5) * 1.18 + (n(110) - .5) * .52 + speckle * .3),
  ].map(x => Math.round(x * 255));
}

// Static distant-light probe, with the cloud field viewed from the region origin.
// Nearby terrain and moving objects are deliberately excluded.
export function probeColour(x: number, y: number, z: number, density: number) {
  const mu = Math.max(0, x * SUN_TOWARD[0] + y * SUN_TOWARD[1] + z * SUN_TOWARD[2]);
  const haze = Math.pow(mu, 10);
  const cloud = smooth(unit((density - .44) / .31)) * unit(y * 8) * .46;
  return HORIZON_COLOUR.map((h, i) => {
    const sky = h + ([.20,.39,.64][i] - h) * Math.sqrt(Math.max(y, 0));
    const lower = h + ([.18,.22,.22][i] - h) * unit(-y * 5);
    const lit = sky * (1 - cloud) + [.88,.89,.91][i] * cloud + [.32,.21,.10][i] * haze;
    return Math.round(255 * unit(y >= 0 ? lit : lower));
  });
}

// Visible condensation is an illustration of moist maritime air. Thresholds
// are visual tuning, not a measured S.2 envelope. A bank alone produces none.
export function condensation(load: number, speedKnots: number, agl: number, humidity: number) {
  return smooth(unit((humidity - .74) / .18)) * smooth(unit((load - 1.32) / 1.35))
    * smooth(unit((speedKnots - 90) / 60)) * smooth(unit(agl / 12));
}
