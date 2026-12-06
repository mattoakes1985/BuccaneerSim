/** Start positions in flight-model coordinates (north/east metres from the runway midpoint). */
import manifest from "./terrainManifest.json" with { type: "json" };

/** Over the Moray Firth off Lossiemouth, heading west with the coast to the left. */
export const AIR_START = Object.freeze({ northMetres: 4_500, eastMetres: 6_000, headingRadians: 3 * Math.PI / 2, altitudeMetres: 145 });

const heading = manifest.runway.headingRadians;
const fromThreshold = manifest.runway.lengthMetres / 2 - 80;
/** Lined up on runway 05. */
export const RUNWAY_START = Object.freeze({
  northMetres: -Math.cos(heading) * fromThreshold,
  eastMetres: -Math.sin(heading) * fromThreshold,
  headingRadians: heading,
});
