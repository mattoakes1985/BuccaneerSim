import { stepAutonomousAircraft, type AutonomousAircraft, type AirWaypoint } from "./autonomousAircraft.ts";
import { carrierPose } from "./carrier.ts";
export const BEAR_ID = "aircraft:bear-patrol-1";
export const FEET = 0.3048;

/**
 * One Tu-95RTs looking for Ark Royal. What else it does, and when, is decided in sovietForces.ts.
 * Sourced: from a 1960s Bear intercept near USS Forrestal, a slow descent from about 20 miles out, an overflight at
 * 1,500 ft, then a climb away north (https://www.smithsonianmag.com/air-space-magazine/eye-eye-bear-bomber-180953363/).
 * Crews reported cruise levels of 280 to 300 in the Iceland-UK gap (PPRuNe), and 710 km/h is the published Tu-95 cruise.
 * It always knows where the ship will be, which stands in for its search.
 * Provisional: a visit this far into the Moray Firth, the exact track, the longer descent, the low-level speed and how visits vary.
 */
export interface FlyingStyle {
  aircraftId: string;
  cruise: number; cruiseSpeed: number; lowSpeed: number;
  /** A look at a ship: how far out the descent begins and from what height, and how high it goes over her. */
  descentRun: number; descentFrom: number; overflight: number;
  /** Radians. */
  maxBank: number;
}
export const BEAR_STYLE: FlyingStyle = { aircraftId: "tu-95rts", cruise: 28_500 * FEET, cruiseSpeed: 197, lowSpeed: 150,
  descentRun: 65_000, descentFrom: 18_000 * FEET, overflight: 1500 * FEET, maxBank: 25 * Math.PI / 180 };
/** Places in a visit's route. */
export const ENTRY = 1, SHIP = 2;

/** Repeatable number from 0 to 1 for one choice within one visit. */
export function chance(seed: number, visit: number, choice: number): number {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(visit + 1, 0xc2b2ae35) ^ Math.imul(choice + 1, 0x27d4eb2f);
  h = Math.imul(h ^ h >>> 15, 0x2c1b3c6d);
  h = Math.imul(h ^ h >>> 12, 0x297a2d39);
  return ((h ^ h >>> 15) >>> 0) / 2 ** 32;
}

export interface Spot { north: number; east: number }
/** Where the ship is about nine minutes into a new world, for the first visit. */
const FIRST_SHIP: Spot = { north: 28_800, east: 2_500 };

/** One visit to a ship, starting and ending beyond Moray Radar's 70 NM. The same seed, number and ship always give the same visit. */
export function bearVisit(seed: number, visit: number, ship = FIRST_SHIP, style = BEAR_STYLE): AirWaypoint[] {
  const { cruise: CRUISE, cruiseSpeed: CRUISE_SPEED, lowSpeed: LOW_SPEED } = style;
  const vary = (choice: number, low: number, high: number) => low + (high - low) * chance(seed, visit, choice);
  // Out here only the distance matters: a longer leg out and back makes a longer gap between visits.
  const out = vary(0, 0, 60_000);
  // The descent needs a long run at the ship, so where she is close to its way in, it starts from farther out.
  const entry = { north: 81_800 + vary(1, -24_000, 4_000), east: 55_500 + vary(2, 0, 20_000) };
  const n = entry.north - ship.north, e = entry.east - ship.east, back = Math.max(1, style.descentRun / Math.hypot(n, e));
  return [
    { north: 105_000 + out * 0.6, east: 105_000 + out * 0.8, altitude: CRUISE, speed: CRUISE_SPEED },
    { north: ship.north + n * back, east: ship.east + e * back, altitude: style.descentFrom, speed: LOW_SPEED },
    { north: ship.north + vary(3, -1_500, 1_500), east: ship.east + vary(4, -1_500, 1_500), altitude: style.overflight, speed: LOW_SPEED },
    { north: ship.north + 8_200 + vary(5, -1_000, 4_000), east: ship.east - 5_000 + vary(6, -2_500, 1_500), altitude: 4_000 * FEET, speed: LOW_SPEED },
    // Keeps well outside the three-mile limit off Caithness.
    { north: 62_000 + vary(7, -8_000, 0), east: 28_000 + vary(8, 0, 12_000), altitude: 12_000 * FEET, speed: CRUISE_SPEED },
    { north: 125_000, east: 85_000, altitude: CRUISE, speed: CRUISE_SPEED },
  ];
}

/** `elapsedSeconds` starts it that far into its first visit, counted from about 50 NM out; negative starts it farther back. */
export function createBearPatrol(elapsedSeconds = 0, seed = 0, style = BEAR_STYLE): AutonomousAircraft {
  const route = bearVisit(seed, 0, FIRST_SHIP, style), entry = route[ENTRY], ship = route[SHIP];
  const heading = Math.atan2(ship.east - entry.east, ship.north - entry.north), back = Math.max(0, -elapsedSeconds) * entry.speed;
  const bear: AutonomousAircraft = { aircraftId: style.aircraftId, north: entry.north - Math.cos(heading) * back, east: entry.east - Math.sin(heading) * back,
    altitude: entry.altitude, speed: entry.speed, heading, bank: 0, pitch: 0, maxBank: style.maxBank, route, waypoint: back > 0 ? ENTRY : SHIP };
  for (let t = 0; t < Math.min(elapsedSeconds, 3600); t += 1 / 30) stepAutonomousAircraft(bear, 1 / 30);
  return bear;
}

/** Seconds before the first visit begins. Radar picks it up between about half a minute and five minutes into a flight. */
export const bearLeadIn = (seed: number) => 180 + 270 * chance(seed, 0, 9);

/** Seconds of flying to reach the ship's place in a route from the start of it. */
function secondsToShip(bear: AutonomousAircraft, route: readonly AirWaypoint[]): number {
  let from: Spot = bear, seconds = 0;
  for (const to of route.slice(0, SHIP + 1)) {
    seconds += Math.hypot(to.north - from.north, to.east - from.east) / to.speed;
    from = to;
  }
  return seconds;
}

/** A visit that meets Ark Royal where she will be by the time the aircraft gets there. */
export function meetShip(bear: AutonomousAircraft, seed: number, visit: number, time: number, style = BEAR_STYLE): AirWaypoint[] {
  // The time to get there depends on where she is, so close in on it.
  let sought = FIRST_SHIP;
  for (let i = 0; i < 4; i++) {
    const { north, east } = carrierPose(time + secondsToShip(bear, bearVisit(seed, visit, sought, style)));
    sought = { north, east };
  }
  return bearVisit(seed, visit, sought, style);
}
