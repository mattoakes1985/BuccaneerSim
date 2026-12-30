/** Which airfield and runway end the player is landing on. The simulation has no wind, so "into wind" follows the drift of the clouds. */
import type { Airfield, Runway } from "./airfieldGeometry.ts";
import { WIND } from "./airLight.ts";

export interface LandingRunway {
  /** Airfield and number, such as "lossiemouth-28". */
  id: string;
  field: Airfield;
  /** Turned to face the way it is landed on: heading, numbers and displaced thresholds all start from the landing end. */
  runway: Runway;
  number: string;
  /** Metres per second down the runway towards the landing aircraft. */
  headwind: number;
}

/** The same strip seen from either end. */
export function facing(r: Runway, end: number): Runway {
  if (!end) return r;
  return { ...r, heading: (r.heading + Math.PI) % (2 * Math.PI), numbers: [r.numbers[1], r.numbers[0]], displaced: [r.displaced[1], r.displaced[0]] };
}

/** `wind` is where the air is going, metres per second east and north. */
export function landingRunway(field: Airfield, strip = 0, end = 0, wind: readonly [number, number] = WIND): LandingRunway {
  const runway = facing(field.runways[strip], end), number = runway.numbers[0];
  return { id: `${field.id}-${number}`, field, runway, number,
    headwind: -(wind[0] * Math.sin(runway.heading) + wind[1] * Math.cos(runway.heading)) };
}

/** Every runway end at a field, the one most into wind first. That is the one the tower suggests. */
export function landingRunways(field: Airfield, wind?: readonly [number, number]): LandingRunway[] {
  return field.runways.flatMap((_, strip) => [0, 1].map(end => landingRunway(field, strip, end, wind))).sort((a, b) => b.headwind - a.headwind);
}

export const findLanding = (fields: readonly Airfield[], id: string | null | undefined): LandingRunway | undefined =>
  fields.flatMap(field => landingRunways(field)).find(landing => landing.id === id);

/** Fields in order of distance from a place. */
export const nearestFields = (fields: readonly Airfield[], north: number, east: number): Airfield[] => {
  const range = ({ runways: [{ centre }] }: Airfield) => Math.hypot(centre[0] - east, centre[1] - north);
  return [...fields].sort((a, b) => range(a) - range(b));
};

export const fieldName = ({ id }: Airfield) => id[0].toUpperCase() + id.slice(1);
/** What the crew call it. */
export const shortName = (field: Airfield) => field.id === "lossiemouth" ? "Lossie" : fieldName(field);
