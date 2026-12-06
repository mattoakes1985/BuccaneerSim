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
  notch: { left: -0.092, right: 0.032 },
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
  radar: { x: -0.315, r: 0.032 },
  timer: { x: 0.092, r: 0.03 },
  psiLeft: { x: 0.178, r: 0.032 },
  psiRight: { x: 0.248, r: 0.032 },
  standby: { x: 0.322, r: 0.03 },
} as const;
export const mountY = (m: { x: number; r: number }): number => outerY(m.x) + m.r + 0.004;

/** Tilt about the aircraft axis that makes an instrument stand square to the barrel at model x. */
export const tiltAt = (x: number): number => angleAt(x) - Math.PI / 2;
/** The two pressure gauges share one housing, so share one tilt: along the line joining their centres. */
export const PSI_TILT = Math.atan2(mountY(TOP_MOUNTS.psiRight) - mountY(TOP_MOUNTS.psiLeft), TOP_MOUNTS.psiRight.x - TOP_MOUNTS.psiLeft.x);

/** One powder-coat finish for every authored casing, housing and wall in the cockpit: dark, slightly blue, matt metal. */
export const POWDER_COAT = { r: 0.07, g: 0.075, b: 0.085, metallic: 0.3, roughness: 0.55 } as const;

/** Each top-mounted instrument has its own casing: real ones differ in squareness, depth, hood length and how they sit. */
export const MOUNT_STYLE = {
  asi: { tilt: 0.05, lift: 0.004, padX: 0.018, padY: 0.016, round: 0.3, hood: 0.05, yaw: 0.2, pitch: -0.28 },
  radar: { tilt: -0.07, lift: -0.002, padX: 0.022, padY: 0.01, round: 0.2, hood: 0.03, yaw: 0.34, pitch: -0.08 },
  timer: { tilt: 0.1, lift: 0.006, padX: 0.012, padY: 0.012, round: 0.1, hood: 0.06, yaw: -0.04, pitch: -0.34 },
  psi: { tilt: 0, lift: 0, padX: 0.01, padY: 0.01, round: 0.6, hood: 0.04, yaw: 0, pitch: -0.2 },
  standby: { tilt: -0.05, lift: -0.002, padX: 0.008, padY: 0.008, round: 1, hood: 0.02, yaw: -0.36, pitch: -0.04 },
} as const;
