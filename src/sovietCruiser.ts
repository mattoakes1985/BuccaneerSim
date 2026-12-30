import { CRUISER_TARGET, type ExerciseTarget, shipMotion, steam, type FleetShip, type ShipMotion } from "./fleet.ts";
import { undamaged, type ShipDamage } from "./shipDamage.ts";
import type { RadarSpec } from "./radarSensor.ts";

export const CRUISER_ID = "ship:sverdlov-1";
/** A ship outside the practice patrol. It steams its own track and can be bombed. */
export interface SurfaceShip extends FleetShip, ShipDamage {
  id: typeof CRUISER_TARGET | ExerciseTarget;
  trackTime: number;
  motion: ShipMotion;
  /** The player knows what it is, so it can be chosen as a target by name. */
  named?: boolean;
}

/**
 * One Sverdlov-class cruiser watching the approaches to the Moray Firth.
 * Sourced: 27 Soviet warships were sighted within 50 miles of the UK in 1977
 * (https://api.parliament.uk/historic-hansard/written-answers/1978/jun/22/ussr-naval-activity).
 * 18 knots is the class's published cruising speed (https://en.wikipedia.org/wiki/Sverdlov-class_cruiser).
 * Provisional: that one was a Sverdlov, that it came here, and its track.
 */
const track = { id: CRUISER_TARGET, kind: "cruiser", north0: 46_750, east0: 40_700, heading0: 3.9, speedMps: 9.26, radiusMetres: 12_000 } as const;
/** About 7 NM off the airborne start's right bow, clear of every other ship's track. */
const closeTrack = { ...track, north0: 14_000, east0: -4_000, heading0: -0.5, radiusMetres: 3_000 };

export function createCruiser(close = false): SurfaceShip {
  const ship = close ? closeTrack : track;
  return { ...ship, trackTime: 0, motion: shipMotion(ship, 0), ...undamaged() };
}
export function stepSurfaceShip(ship: SurfaceShip, seconds: number, now = 0): void {
  steam(ship, ship, seconds, now);
}

/** Height of the part of a cruiser that shows on radar, metres. Provisional. */
export const SURFACE_TARGET_HEIGHT = 20;
/**
 * The Nimrod looking down at ships. The horizon comes from its height, and land hides whatever is behind it.
 * Range: 40 NM is published for the earlier ASV 13 against a destroyer in a calm sea (https://en.wikipedia.org/wiki/ASV_radar).
 * Using it for a cruiser and a later radar is an estimate, as are the sweep time, resolution and errors.
 * The site is replaced by the aircraft's position. Sea state and other ships are not modelled.
 */
export const surfaceSearchSpec: RadarSpec = {
  site: { north: 0, east: 0, altitude: 0 },
  rangeNm: 40, ceilingFt: 200, sweepSeconds: 6,
  minElevation: -Math.PI / 2, beamWidth: 2.5 * Math.PI / 180, rangeResolution: 300,
  rangeError: 150, bearingError: 0.4 * Math.PI / 180, heightError: 0,
};
