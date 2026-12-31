import { CRUISER_TARGET, type ExerciseTarget, shipMotion, type FleetShip, type ShipMotion } from "./fleet.ts";
import { stepDamage, undamaged, type ShipDamage } from "./shipDamage.ts";
import type { RadarSpec } from "./radarSensor.ts";

export const CRUISER_ID = "ship:sverdlov-1";
/** A ship outside the practice patrol. It steams its own track and can be bombed. */
export interface SurfaceShip extends FleetShip, ShipDamage {
  id: typeof CRUISER_TARGET | ExerciseTarget;
  trackTime: number;
  motion: ShipMotion;
  /** What her captain has ordered. Until then she keeps to the circle she started on. */
  helm?: { heading: number; /** Metres per second. */ speed: number };
  /** What her guns may do. `track`: follow an aircraft. `warn`: one salvo into the sea ahead of it. Without orders she only answers bombs. */
  guns?: { order: "hold" | "track" | "warn" | "free"; /** World time. */ since: number };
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
export const CRUISER_CRUISE = track.speedMps;
/** A big ship: she turns on a wide circle and takes minutes to gather way. Provisional. */
const TURN_RADIUS = 1200, GATHER = 0.03;
/** Move her as ordered, without anything happening to her damage. */
export function sail(ship: SurfaceShip, seconds: number): void {
  if (!ship.helm) {
    ship.trackTime += seconds * ship.way;
    const motion = shipMotion(ship, ship.trackTime);
    ship.motion = { ...motion, northMps: motion.northMps * ship.way, eastMps: motion.eastMps * ship.way };
    return;
  }
  const { motion, helm } = ship, was = Math.hypot(motion.northMps, motion.eastMps), wanted = helm.speed * ship.way;
  // Damage takes the way off her at once; otherwise she is slow to change speed.
  const speed = ship.way < 1 ? Math.min(was, wanted) : was + Math.max(-GATHER * seconds, Math.min(GATHER * seconds, wanted - was));
  const turn = Math.atan2(Math.sin(helm.heading - motion.heading), Math.cos(helm.heading - motion.heading)), most = speed / TURN_RADIUS * seconds;
  const heading = motion.heading + Math.max(-most, Math.min(most, turn)), northMps = speed * Math.cos(heading), eastMps = speed * Math.sin(heading);
  ship.trackTime += seconds * ship.way;
  ship.motion = { north: motion.north + northMps * seconds, east: motion.east + eastMps * seconds, heading, northMps, eastMps };
}
export function stepSurfaceShip(ship: SurfaceShip, seconds: number, now = 0): void {
  stepDamage(ship, seconds, now);
  sail(ship, seconds);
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
/** A Shackleton standing in. That she sees less far is a game value, not a sourced one. */
export const standInSearchSpec: RadarSpec = { ...surfaceSearchSpec, rangeNm: 25 };
/**
 * The Shackleton watching for aircraft. It looks down, so it finds low ones that the station ashore cannot.
 * All its figures are provisional game values, and sea clutter is not modelled.
 */
export const airSearchSpec: RadarSpec = { ...surfaceSearchSpec, rangeNm: 60, ceilingFt: 40_000, sweepSeconds: 4, heightError: 150 };
