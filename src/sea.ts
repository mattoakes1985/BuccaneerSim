import type { SeaState } from "./missions.ts";

// Visual wind presets. These do not feed the aircraft, ship or altimeter models.
export const seas = {
  calm:   { height: .17, chop: .29, drift: .48, roughness: .14, spray: .28 },
  breeze: { height: 1,   chop: .72, drift: 1,   roughness: .21, spray: .76 },
  rough:  { height: 1.72,chop: 1.1, drift: 1.4, roughness: .29, spray: 1.2 },
} satisfies Record<SeaState, object>;

// Wavelength in metres, amplitude in metres, angle from east and initial phase.
// Crossing wave trains around the prevailing ENE drift. Dispersion is deep-water.
export const waves = [
  [86, .44, .26, 1.2], [55, .32, .68, 4.1], [38, .24, -.22, 2.6],
  [28, .21, .41, .2], [21, .16, 1.05, 4.7], [16, .12, -.48, 2],
  [12, .09, .12, 5.5], [9, .068, .79, 3.2],
].map(([length, amplitude, angle, phase]) => {
  const k = 2 * Math.PI / length;
  return { length, amplitude, k, dx: Math.cos(angle), dz: Math.sin(angle), omega: Math.sqrt(9.81 * k), phase };
});

export const seaSize = 160_000;

// Babylon derives ripple direction from screen-space differences of world position
// and UV. Kilometres from the origin those differences are mostly rounding error a
// few metres from the eye, which reseeds as grain on every frame. Water UVs always
// run east and north, so state the frame directly, with the engine's own sign.
// One pattern matches both backends.
export const derivedWaterFrame = "cotangent_frame\\(normalW\\*normalScale,[^;]*;";
export const waterFrame = (gpu: boolean): string => {
  const [matrix, triple] = gpu ? ["mat3x3f", "vec3f"] : ["mat3", "vec3"];
  return `${matrix}(normalize(normalW * normalW.x - ${triple}(1.0,0.0,0.0)), normalize(normalW * normalW.z - ${triple}(0.0,0.0,1.0)), normalW * normalScale);`;
};

/** Where Babylon's fragment shaders read the vertex normal, on both backends. */
export const interpolatedNormal = "normalW(?:: vec3f)?=normalize\\((?:input\\.)?vNormalW\\);";

/** Whole repeats of every inland wave tile (220, 10 and 6 m), so chunks can use small UVs and still match at seams. */
export const inlandRepeat = 660;
export const inlandUv = (origin: number, offset: number): number => origin - Math.floor(origin / inlandRepeat) * inlandRepeat + offset;

const innerStep = 1.25, stretch = .000004;
/** Distance at which the grid still places `samples` vertices along a wave. Neighbours are innerStep + 4 * stretch * i^3 apart. */
export function carriedTo(length: number, samples: number): number {
  const i = Math.cbrt(Math.max(0, length / samples - innerStep) / (4 * stretch));
  return i * (innerStep + stretch * i ** 3);
}

// One continuous grid. Dense under the camera, stretching towards the horizon.
// All wave bands fade to flat before the final two rings.
export function oceanGrid() {
  const half = 122, side = 2 * half + 1;
  const positions = new Float32Array(side * side * 3);
  const normals = new Float32Array(positions.length);
  const uvs = new Float32Array(side * side * 2);
  const indices = new Uint16Array((side - 1) ** 2 * 6);
  let n = 0, index = 0;
  for (let j = -half; j <= half; j++) {
    for (let i = -half; i <= half; i++, n++) {
      const r = Math.max(Math.abs(i), Math.abs(j));
      const step = r === half ? seaSize / (2 * r) : r === half - 1 ? 36 : innerStep + stretch * r ** 3;
      const x = i * step, z = j * step;
      positions[n * 3] = x;
      positions[n * 3 + 2] = z;
      normals[n * 3 + 1] = 1;
      // Zero under the camera, where single-precision texture coordinates must be finest.
      uvs[n * 2] = x / seaSize;
      uvs[n * 2 + 1] = z / seaSize;
      if (i < half && j < half) {
        indices[index++] = n;
        indices[index++] = n + 1;
        indices[index++] = n + side;
        indices[index++] = n + side;
        indices[index++] = n + 1;
        indices[index++] = n + side + 1;
      }
    }
  }
  return { positions, normals, uvs, indices };
}

// Undisturbed coordinates at a nearby bow, before horizontal crest displacement.
// A single point is enough to modulate the spray as the bow meets a wave.
export function bowHeight(east: number, north: number, seconds: number, state: SeaState) {
  let y = 0;
  for (const w of waves) {
    y += w.amplitude * Math.sin((east * w.dx + north * w.dz) * w.k + w.phase - w.omega * seconds);
  }
  return y * seas[state].height;
}
