import { createLightningPair, LIGHTNING_LEADER, LIGHTNING_WINGMAN } from "./lightningPatrol.ts";
import { createPhantomPair, PHANTOM_PATROL_ID, PHANTOM_WINGMAN_ID } from "./phantomPatrol.ts";
import { BEAR_ID, bearLeadIn, createBearPatrol } from "./bearPatrol.ts";
import { BADGER_ID, createBadgerPatrol } from "./badgerPatrol.ts";
import { ARK_BUCCANEER_ID, createArkBuccaneer } from "./arkBuccaneer.ts";
import type { AutonomousAircraft } from "./autonomousAircraft.ts";
export interface AirTrafficEntry { id: string; label: string; model: string; state: AutonomousAircraft;
  /** Not shown as a known contact until someone has identified it. */
  unidentified?: boolean }
const PHANTOM_MODEL = "/models/phantom-patrol.glb";
/** Without `bearSeconds` the first visit begins after a delay set by the seed. Without `badgerSeconds` the Badger comes when its crew decides to. */
export function createMorayAirTraffic(phantomSeconds = 0, bearSeconds?: number, seed = 0, arkSeconds = 0, badgerSeconds?: number): AirTrafficEntry[] {
  const [leader, wingman] = createPhantomPair(phantomSeconds);
  const [lightning, lightningWingman] = createLightningPair();
  return [
    { id: PHANTOM_PATROL_ID, label: "Phantom leader", model: PHANTOM_MODEL, state: leader },
    { id: PHANTOM_WINGMAN_ID, label: "Phantom wingman", model: PHANTOM_MODEL, state: wingman },
    { id: "aircraft:nimrod-patrol-1", label: "Nimrod maritime patrol", model: "/models/nimrod-mr2.glb",
      state: { aircraftId: "nimrod-mr2", north: 12000, east: 18000, altitude: 900, heading: 0, speed: 145, waypoint: 0, gear: 0,
        route: [{north:32000,east:18000,altitude:900,speed:145},{north:32000,east:35000,altitude:900,speed:145},{north:12000,east:35000,altitude:900,speed:145},{north:12000,east:18000,altitude:900,speed:145}] } },
    { id: "aircraft:shackleton-patrol-1", label: "Shackleton patrol", model: "/models/shackleton-mr3.glb",
      state: { aircraftId: "shackleton-mr3", north: 9000, east: 24000, altitude: 1200, heading: 0, speed: 105, waypoint: 0, gear: 0,
        route: [{north:27000,east:24000,altitude:1200,speed:105},{north:27000,east:41000,altitude:1200,speed:105},{north:9000,east:41000,altitude:1200,speed:105},{north:9000,east:24000,altitude:1200,speed:105}] } },
    { id: BEAR_ID, label: "Soviet Bear", model: "/models/bear-d.glb", state: createBearPatrol(bearSeconds ?? -bearLeadIn(seed), seed), unidentified: true },
    { id: ARK_BUCCANEER_ID, label: "Ark Royal Buccaneer", model: "/models/buccaneer-rigged.glb", state: createArkBuccaneer(arkSeconds) },
    { id: BADGER_ID, label: "Soviet Badger", model: "/models/badger.glb", state: createBadgerPatrol(badgerSeconds, seed), unidentified: true },
    { id: LIGHTNING_LEADER, label: "Lightning leader", model: "/models/lightning-f6.glb", state: lightning },
    { id: LIGHTNING_WINGMAN, label: "Lightning wingman", model: "/models/lightning-f6.glb", state: lightningWingman },
  ];
}
