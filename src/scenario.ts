/** Start positions in flight-model coordinates (north/east metres from the runway midpoint). */
import { region } from "./regions.ts";
const manifest = region.manifest;

/** Moray: over the Firth off Lossiemouth, heading west with the coast to the left. Other regions: see regions.ts. */
export const AIR_START = Object.freeze({ ...region.airStart });

const heading = manifest.runway.headingRadians;
const fromThreshold = manifest.runway.lengthMetres / 2 - 80;
/** Lined up on runway 05. */
export const RUNWAY_START = Object.freeze({
  northMetres: -Math.cos(heading) * fromThreshold,
  eastMetres: -Math.sin(heading) * fromThreshold,
  headingRadians: heading,
});
