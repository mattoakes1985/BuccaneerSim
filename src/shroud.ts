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
  timer: { x: 0.184, r: 0.028 },
  psiLeft: { x: 0.25, r: 0.026 },
  psiRight: { x: 0.308, r: 0.026 },
} as const;
export const mountY = (m: { x: number; r: number }): number => outerY(m.x) + m.r + 0.004;

/** Tilt about the aircraft axis that makes an instrument stand square to the barrel at model x. */
export const tiltAt = (x: number): number => angleAt(x) - Math.PI / 2;
/** The two pressure gauges share one housing, so share one tilt: along the line joining their centres. */
export const PSI_TILT = Math.atan2(mountY(TOP_MOUNTS.psiRight) - mountY(TOP_MOUNTS.psiLeft), TOP_MOUNTS.psiRight.x - TOP_MOUNTS.psiLeft.x);

/** One powder-coat finish for every authored casing, housing and wall in the cockpit: dark, slightly blue, matt metal. */
export const POWDER_COAT = { r: 0.1, g: 0.115, b: 0.15, metallic: 0.1, roughness: 0.75 } as const;

/** The pilot's resting eye in the detailed cockpit, and the plane of the dial faces on the coaming (model metres). */
export const RESTING_EYE = { x: -0.033, y: 1.102, z: -5.3 };
export const COAMING_FACE_Z = -5.811;
/** Height at the dial plane below which the coaming hides things from the resting eye. */
export const coamingEdge = (x: number): number => {
  const k = (RESTING_EYE.z - COAMING_FACE_Z) / (RESTING_EYE.z - (SHROUD.zRear - SHROUD.t / 2));
  return RESTING_EYE.y - (RESTING_EYE.y - outerY(RESTING_EYE.x + (x - RESTING_EYE.x) / k)) * k;
};

/**
 * The coaming row in the detailed cockpit. Each case stands square on the edge the pilot sees, so nothing sinks
 * behind the coaming or runs under the canopy bow. `dials` are offsets from the case centre along its own width.
 */
const ROW = {
  asi: { x: -0.222, halfW: 0.048, halfH: 0.05, dials: { asi: 0 } },
  placard: { x: -0.1415, halfW: 0.012, halfH: 0.025, dials: {} },
  radar: { x: 0.1035, halfW: 0.0535, halfH: 0.038, dials: { los: -0.0295, radar: 0.0205 } },
  timer: { x: 0.204, halfW: 0.037, halfH: 0.038, dials: { timer: 0 } },
  psi: { x: 0.308, halfW: 0.0595, halfH: 0.036, dials: { psiLeft: -0.0275, psiRight: 0.0275 } },
} as const;
/** How far each case base is tucked behind the edge, so it looks seated rather than balanced. */
const TUCK = 0.004;
export interface CoamingCase { x: number; y: number; tilt: number; yaw: number; halfW: number; halfH: number; dials: Partial<Record<keyof typeof TOP_MOUNTS, number>> }
export function coamingCase(name: keyof typeof ROW): CoamingCase {
  const { x, halfW, halfH, dials } = ROW[name];
  const tilt = Math.atan2(coamingEdge(x + halfW) - coamingEdge(x - halfW), 2 * halfW), rise = halfH - TUCK;
  return { x: x - Math.sin(tilt) * rise, y: coamingEdge(x) + Math.cos(tilt) * rise, tilt, yaw: (RESTING_EYE.x - x) * 0.3, halfW, halfH, dials };
}

/** Each top-mounted instrument has its own casing: real ones differ in squareness, depth, hood length and how they sit. */
export const MOUNT_STYLE = {
  asi: { tilt: 0.06, lift: 0.004, padX: 0.016, padY: 0.016, round: 0.35, hood: 0.028, yaw: 0.18, pitch: -0.3 },
  radar: { tilt: 0, lift: 0, padX: 0.012, padY: 0.02, round: 0.12, hood: 0.034, yaw: -0.08, pitch: -0.3 },
  timer: { tilt: 0.14, lift: 0.008, padX: 0.012, padY: 0.02, round: 0, hood: 0.03, yaw: -0.1, pitch: -0.36 },
  psi: { tilt: 0, lift: 0, padX: 0.004, padY: 0.018, round: 0.8, hood: 0.022, yaw: 0, pitch: -0.2 },
} as const;
