import { createPhantomPatrol, PHANTOM_PATROL_ID } from "./phantomPatrol.ts";
import type { AutonomousAircraft } from "./autonomousAircraft.ts";
export interface AirTrafficEntry { id: string; label: string; model: string; state: AutonomousAircraft }
export function createMorayAirTraffic(): AirTrafficEntry[] {
  return [
    { id: PHANTOM_PATROL_ID, label: "Phantom patrol", model: "/models/phantom-ai-aligned.glb", state: createPhantomPatrol() },
    { id: "aircraft:nimrod-patrol-1", label: "Nimrod maritime patrol", model: "/models/nimrod-mr2.glb",
      state: { aircraftId: "nimrod-mr2", north: 12000, east: 18000, altitude: 900, heading: 0, speed: 145, waypoint: 0,
        route: [{north:32000,east:18000,altitude:900,speed:145},{north:32000,east:35000,altitude:900,speed:145},{north:12000,east:35000,altitude:900,speed:145},{north:12000,east:18000,altitude:900,speed:145}] } },
    { id: "aircraft:shackleton-patrol-1", label: "Shackleton patrol", model: "/models/shackleton-mr3.glb",
      state: { aircraftId: "shackleton-mr3", north: 9000, east: 24000, altitude: 1200, heading: 0, speed: 105, waypoint: 0,
        route: [{north:27000,east:24000,altitude:1200,speed:105},{north:27000,east:41000,altitude:1200,speed:105},{north:9000,east:41000,altitude:1200,speed:105},{north:9000,east:24000,altitude:1200,speed:105}] } },
  ];
}
