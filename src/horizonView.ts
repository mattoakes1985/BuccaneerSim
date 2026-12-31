/** How the artificial horizon's picture sits in its dial. The picture runs from -90 degrees at the bottom to +90 at the top. */

/** Share of the picture's height seen through the dial. */
export const HORIZON_WINDOW = 0.4;

export function horizonView(pitchRadians: number, rollRadians: number): { vScale: number; vOffset: number; rotationZ: number } {
  // A disc's UVs count v downwards and the canvas is loaded counting it upwards, so a negative scale keeps the sky at the top.
  return { vScale: -HORIZON_WINDOW, vOffset: 0.5 + pitchRadians / Math.PI + HORIZON_WINDOW / 2, rotationZ: -rollRadians };
}
