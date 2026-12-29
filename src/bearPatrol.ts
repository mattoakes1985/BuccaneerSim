import { stepAutonomousAircraft, type AutonomousAircraft, type AirWaypoint } from "./autonomousAircraft.ts";
export const BEAR_ID = "aircraft:bear-patrol-1";
const FEET = 0.3048;

/**
 * One Tu-95RTs looking for Ark Royal.
 * Sourced: from a 1960s Bear intercept near USS Forrestal, a slow descent from about 20 miles out, an overflight at
 * 1,500 ft, then a climb away north (https://www.smithsonianmag.com/air-space-magazine/eye-eye-bear-bomber-180953363/).
 * Crews reported cruise levels of 280 to 300 in the Iceland-UK gap (PPRuNe), and 710 km/h is the published Tu-95 cruise.
 * Provisional: a visit this far into the Moray Firth, the exact track, the longer descent and the low-level speed.
 */
const OVERFLIGHT = 1500 * FEET, CRUISE = 28_500 * FEET, CRUISE_SPEED = 197, LOW_SPEED = 150;
const route: readonly AirWaypoint[] = [
  // Where the ship is about nine minutes into the first flight. Later visits pass over the same water.
  { north: 28_800, east: 2_500, altitude: OVERFLIGHT, speed: LOW_SPEED },
  { north: 37_000, east: -2_500, altitude: 4_000 * FEET, speed: LOW_SPEED },
  // Keeps well outside the three-mile limit off Caithness.
  { north: 62_000, east: 28_000, altitude: 12_000 * FEET, speed: CRUISE_SPEED },
  // Beyond Moray Radar's 70 NM, then round again.
  { north: 125_000, east: 85_000, altitude: CRUISE, speed: CRUISE_SPEED },
  { north: 105_000, east: 105_000, altitude: CRUISE, speed: CRUISE_SPEED },
  { north: 81_800, east: 55_500, altitude: 18_000 * FEET, speed: LOW_SPEED },
];

/** `elapsedSeconds` starts it that far into the patrol. */
export function createBearPatrol(elapsedSeconds = 0): AutonomousAircraft {
  const start = route[route.length - 1], [target] = route;
  const bear: AutonomousAircraft = { aircraftId: "tu-95rts", north: start.north, east: start.east, altitude: start.altitude, speed: start.speed,
    heading: Math.atan2(target.east - start.east, target.north - start.north), bank: 0, pitch: 0, maxBank: 25 * Math.PI / 180, route, waypoint: 0 };
  for (let t = 0; t < Math.min(elapsedSeconds, 3600); t += 1 / 30) stepAutonomousAircraft(bear, 1 / 30);
  return bear;
}
