/** Two-bar visual approach slope indicator: bar positions and colour rule. */
/** VASI bar positions from the threshold and the angle at which each turns from red to white. */
export const VASI_BARS = [{ fromThreshold: 150, degrees: 2.5 }, { fromThreshold: 360, degrees: 3.5 }] as const;

/** A VASI unit shows white to an eye above its angle and red to one below. */
export function vasiIsWhite(eyeHeightAbove: number, horizontalDistance: number, degrees: number): boolean {
  return Math.atan2(eyeHeightAbove, horizontalDistance) * 180 / Math.PI > degrees;
}
