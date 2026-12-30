/**
 * The nose of the Buccaneer cuts into the cockpit as a hollow barrel; its top arc is the shroud. The
 * instrument panel is set a few inches into the mouth of the barrel, and some instruments stand on its top.
 * Coordinates are glTF model metres (x right, y up, z aft); the barrel axis runs along z.
 */
export const SHROUD = {
  cx: -0.03, cy: 0.35, R: 0.65, t: 0.022,
  zFront: -5.93, zRear: -5.73,
  /** The plane the panel plate and its flush dials sit on, a hand's breadth inside the mouth. */
  panelZ: -5.81,
  /** Where the arc is cut away for the HUD housing, and where its two runs end against the side panels. */
  notch: { left: -0.03, right: -0.03 },
  /** The runs carry on round the barrel into the body at each side (degrees from +x, anticlockwise). */
  ends: { left: -0.64, right: 0.6 },
  endAngle: { left: 168 * Math.PI / 180, right: 12 * Math.PI / 180 },
};

/** Angle (radians, anticlockwise from +x) of the point on the barrel at model x. */
export const angleAt = (x: number): number => Math.acos(Math.max(-1, Math.min(1, (x - SHROUD.cx) / SHROUD.R)));
/** Height of the inner surface (the "ceiling" over the panel) at model x. */
export const innerY = (x: number): number => SHROUD.cy + Math.sqrt(Math.max(0, SHROUD.R ** 2 - (x - SHROUD.cx) ** 2));
/** Height of the outer, top surface at model x. */
export const outerY = (x: number): number => SHROUD.cy + Math.sqrt(Math.max(0, (SHROUD.R + SHROUD.t) ** 2 - (x - SHROUD.cx) ** 2));

/** Instruments that stand on the top of the shroud: x and radius; their height follows the surface. */
export const TOP_Z = -5.78;
export const TOP_MOUNTS = {
  asi: { x: -0.215, r: 0.04 },
  // Left to right as in the museum photographs: airspeed indicator, the sight, then the radar altimeter block
  // (small green LOS dial and the big radar altimeter in one housing), the square crosshair box, the pressure-gauge pair.
  los: { x: 0.062, r: 0.017 },
  radar: { x: 0.112, r: 0.026 },
  timer: { x: 0.184, r: 0.026 },
  psiLeft: { x: 0.25, r: 0.021 },
  psiRight: { x: 0.308, r: 0.021 },
} as const;
export const mountY = (m: { x: number; r: number }): number => outerY(m.x) + m.r + 0.004;

/** Tilt about the aircraft axis that makes an instrument stand square to the barrel at model x. */
export const tiltAt = (x: number): number => angleAt(x) - Math.PI / 2;
/** The two pressure gauges share one housing, so share one tilt: along the line joining their centres. */
export const PSI_TILT = Math.atan2(mountY(TOP_MOUNTS.psiRight) - mountY(TOP_MOUNTS.psiLeft), TOP_MOUNTS.psiRight.x - TOP_MOUNTS.psiLeft.x);

/** One powder-coat finish for every authored casing, housing and wall in the cockpit: dark, slightly blue, matt metal. */
export const POWDER_COAT = { r: 0.1, g: 0.115, b: 0.15, metallic: 0.1, roughness: 0.75 } as const;

/** The rear edge of the windscreen glass, port to starboard: the bow frame rises from it (metres, model frame). */
export const WINDSCREEN_ARCH = [
  [-0.452, 0.76, -5.683], [-0.438, 0.868, -5.707], [-0.41, 1.002, -5.743], [-0.355, 1.109, -5.769], [-0.287, 1.199, -5.791],
  [-0.196, 1.263, -5.809], [-0.107, 1.289, -5.812], [-0.032, 1.297, -5.815], [0.042, 1.294, -5.813], [0.132, 1.263, -5.809],
  [0.222, 1.199, -5.789], [0.29, 1.109, -5.767], [0.345, 1.002, -5.741], [0.372, 0.868, -5.705], [0.387, 0.76, -5.681],
];
/** Control points of a side pane's outer edge: down the canopy bow, along the sill and in to the foot of the centre pane. */
export const windscreenWing = (side: -1 | 1, foot: readonly number[]): number[][] =>
  [...(side < 0 ? WINDSCREEN_ARCH.slice(1, 8).reverse() : WINDSCREEN_ARCH.slice(7, 14)), [-0.033 + side * .31, .70, -6.53], [...foot]];

/** The pilot's resting eye in the detailed cockpit (model metres). */
export const RESTING_EYE = { x: -0.033, y: 1.102, z: -5.3 };
/** Height below which the coaming hides things at depth z from the resting eye. */
export const coamingEdge = (x: number, z: number): number => {
  const k = Math.max(1, (RESTING_EYE.z - z) / (RESTING_EYE.z - (SHROUD.zRear - SHROUD.t / 2)));
  return RESTING_EYE.y - (RESTING_EYE.y - outerY(RESTING_EYE.x + (x - RESTING_EYE.x) / k)) * k;
};

/**
 * The coaming row in the detailed cockpit. Each case stands square on the edge the pilot sees, so nothing sinks
 * behind the coaming. The windscreen closes in on the starboard end, so the pressure gauges stand further aft in a
 * shallow case, following the coaming down inside the glass as in the museum photographs.
 * `dials` are offsets from the case centre along its own width; `z` is the case origin and `back` its rear face.
 */
const ROW = {
  asi: { x: -0.222, z: -5.833, back: -0.025, halfW: 0.048, halfH: 0.05, dials: { asi: 0 } },
  placard: { x: -0.1415, z: -5.833, back: -0.025, halfW: 0.012, halfH: 0.025, dials: {} },
  radar: { x: 0.099, z: -5.833, back: -0.025, halfW: 0.051, halfH: 0.038, dials: { los: -0.029, radar: 0.02 } },
  timer: { x: 0.187, z: -5.825, back: -0.02, halfW: 0.0325, halfH: 0.034, dials: { timer: 0 } },
  psi: { x: 0.267, z: -5.779, back: -0.008, halfW: 0.047, halfH: 0.028, dials: { psiLeft: -0.0228, psiRight: 0.0228 } },
} as const;
/** Case depths ahead of the origin: the dial mounting face and the hood's rim, and the nod towards the pilot. */
export const CASE = { face: 0.018, rim: 0.033, pitch: -0.19 };
/** How far each case base is tucked behind the edge, so it looks seated rather than balanced. */
const TUCK = 0.004;
export interface CoamingCase { x: number; y: number; z: number; back: number; tilt: number; yaw: number; halfW: number; halfH: number; dials: Partial<Record<keyof typeof TOP_MOUNTS, number>> }
export function coamingCase(name: keyof typeof ROW): CoamingCase {
  const { x, z, back, halfW, halfH, dials } = ROW[name], edge = (at: number): number => coamingEdge(at, z + CASE.face);
  const tilt = Math.atan2(edge(x + halfW) - edge(x - halfW), 2 * halfW), rise = halfH - TUCK;
  return { x: x - Math.sin(tilt) * rise, y: edge(x) + Math.cos(tilt) * rise, z, back, tilt, yaw: (RESTING_EYE.x - x) * 0.3, halfW, halfH, dials };
}

/** Each top-mounted instrument has its own casing: real ones differ in squareness, depth, hood length and how they sit. */
export const MOUNT_STYLE = {
  asi: { tilt: 0.06, lift: 0.004, padX: 0.016, padY: 0.016, round: 0.35, hood: 0.028, yaw: 0.18, pitch: -0.3 },
  radar: { tilt: 0, lift: 0, padX: 0.012, padY: 0.02, round: 0.12, hood: 0.034, yaw: -0.08, pitch: -0.3 },
  timer: { tilt: 0.14, lift: 0.008, padX: 0.012, padY: 0.02, round: 0, hood: 0.03, yaw: -0.1, pitch: -0.36 },
  psi: { tilt: 0, lift: 0, padX: 0.004, padY: 0.018, round: 0.8, hood: 0.022, yaw: 0, pitch: -0.2 },
} as const;
