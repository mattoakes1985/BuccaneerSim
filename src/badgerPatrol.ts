/**
 * One Tu-16R Badger, a jet that photographs ships and tests the coast. It is faster than the Bear and comes lower over a ship.
 * What it does, and when, is decided in sovietForces.ts. A Badger flying very low past a carrier is on record: one crashed after
 * passing USS Essex in the Norwegian Sea in 1968 (https://theaviationist.com/2016/04/14/that-time-a-soviet-bomber-crashed-into-the-sea-after-buzzing-a-u-s-aircraft-carrier/).
 * Heights, speeds and how often it comes are provisional game values.
 */
import type { AutonomousAircraft } from "./autonomousAircraft.ts";
import { BEAR_ID, createBearPatrol, FEET, type FlyingStyle } from "./bearPatrol.ts";
export const BADGER_ID = "aircraft:badger-patrol-1";
export const BADGER_STYLE: FlyingStyle = { aircraftId: "tu-16r", cruise: 30_000 * FEET, cruiseSpeed: 215, lowSpeed: 180,
  descentRun: 80_000, descentFrom: 16_000 * FEET, overflight: 800 * FEET, maxBank: 30 * Math.PI / 180 };

/** Every Soviet aircraft there is. Nobody ashore can name one until someone has seen it. */
export const SOVIET_AIRCRAFT = [BEAR_ID, BADGER_ID] as const;
export const isSovietAircraft = (id: string): boolean => (SOVIET_AIRCRAFT as readonly string[]).includes(id);

/** Far out of sight and in no hurry, unless `elapsedSeconds` starts it that far into a visit to Ark Royal, as for the Bear. */
export function createBadgerPatrol(elapsedSeconds?: number, seed = 0): AutonomousAircraft {
  if (elapsedSeconds !== undefined) return createBearPatrol(elapsedSeconds, seed, BADGER_STYLE);
  const { aircraftId, cruise, cruiseSpeed, maxBank } = BADGER_STYLE, route = restingTrack(BADGER_STYLE);
  return { aircraftId, ...route[0], altitude: cruise, speed: cruiseSpeed, heading: -0.6, bank: 0, pitch: 0, maxBank, route, waypoint: 1 };
}
/** To and fro beyond Moray Radar's reach, between one venture and the next. */
export const restingTrack = ({ cruise: altitude, cruiseSpeed: speed }: FlyingStyle) => [{ north: 150_000, east: 115_000, altitude, speed }, { north: 185_000, east: 90_000, altitude, speed }];
