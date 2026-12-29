import type { AutonomousAircraft } from "./autonomousAircraft.ts";
export const PHANTOM_PATROL_ID = "aircraft:phantom-patrol-1";
export function createPhantomPatrol(): AutonomousAircraft {
  return { aircraftId: "phantom-fgr2", north: 4500, east: 9000, altitude: 1500, heading: 0, speed: 210, waypoint: 0,
    route: [{north:22000,east:9000,altitude:1500,speed:210},
      {north:22000,east:26000,altitude:1500,speed:210},
      {north:4500,east:26000,altitude:1500,speed:210},
      {north:4500,east:9000,altitude:1500,speed:210}] };
}
