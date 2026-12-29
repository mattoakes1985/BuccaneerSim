/**
 * Who is using what on Ark Royal's deck (E25.4). The player's claims come from where they are, so nobody has to book anything;
 * the ship's own aircraft waits for them. Distances are in deck metres and are provisional game values.
 */
import type { OtherTraffic, Sortie } from "./aiSortie.ts";
import type { AutonomousAircraft } from "./autonomousAircraft.ts";
import { ANGLE, AIM, CAT_START, CAT_X, DECK, LANDING_LANE, carrierPose, deckTaxiStatus, landingOffset, localPoint } from "./carrier.ts";
import { deckApproach } from "./carrierUi.ts";
import type { FlightState } from "./simulation.ts";
import type { Track } from "./sortiePath.ts";

/** Between the centres of two aircraft, one with folded wings. */
export const DECK_ROOM = 14;
/** Leaving the stand to launch takes about a minute, so an aircraft on a longer final than this has time to spare. */
const LEAVE_FINAL = 5000;
/** After the ship's aircraft lands it needs this much of a following player's final to get clear. */
const LAND_FINAL = 3500;

const sin = Math.sin(ANGLE), cos = Math.cos(ANGLE);
/** Metres along the angled deck from the aiming point, and to its right. */
const onLane = (x: number, z: number) => ({ along: (z - AIM.z) * cos - (x - AIM.x) * sin, across: (x - AIM.x) * cos + (z - AIM.z) * sin });
const aboard = (altitude: number) => altitude < DECK + 8;
/** The shuttle, the track ahead of it and the player's service bay, which lies on it. */
export const inCatapultZone = (x: number, z: number) => Math.abs(x - CAT_X) < DECK_ROOM && z > 5 && z < 160;
const onShuttle = (x: number, z: number) => Math.abs(x - CAT_X) < 3 && z > CAT_START - 3;
/** Wings overhanging the landing strip. An aircraft on the bow catapult is just clear of it. */
function inLandingLane(x: number, z: number) {
  const { along, across } = onLane(x, z);
  return !onShuttle(x, z) && Math.abs(across) < LANDING_LANE.halfWidth + 6 && along > LANDING_LANE.aft - 10 && along < LANDING_LANE.forward + 6;
}
const near = (x: number, z: number, track: Track, room: number) => track.east.some((e, i) => Math.hypot(e - x, track.north[i] - z) < room);

/** `player` is in deck metres: east to starboard, north forward, speeds over the deck. */
export function deckClear(step: "leave" | "launch" | "land", player: OtherTraffic | undefined, routes: readonly Track[]): boolean {
  if (!player) return true;
  const { east: x, north: z, altitude, speed } = player;
  if (Math.hypot(x, z) < 200 && aboard(altitude)) {
    if (altitude < DECK - 5) return true;
    if (step === "launch") return !inCatapultZone(x, z);
    if (step === "land") return !inLandingLane(x, z) && !near(x, z, routes[1], DECK_ROOM);
    return speed < 0.5 && !inCatapultZone(x, z) && !inLandingLane(x, z) && !routes.some(track => near(x, z, track, DECK_ROOM));
  }
  if (step === "launch") return true;
  const { along, across } = onLane(x, z), closing = (player.northMps ?? 0) * cos - (player.eastMps ?? 0) * sin;
  const final = along < 60 && along > -(step === "leave" ? LEAVE_FINAL : LAND_FINAL) && Math.abs(across) < 60 - along * 0.3
    && altitude < DECK + 60 - along * 0.15 && closing > 20;
  return !final;
}

/** The ship's aircraft leaves the approach early, while there is still height and distance between it and the player. */
const CROWDED = 1500, STRAIGHT_IN = 3200;
export function crowded(me: { north: number; east: number; altitude: number }, player: OtherTraffic | undefined, toRun: number): boolean {
  if (!player || toRun > STRAIGHT_IN || aboard(player.altitude)) return false;
  const { along, across } = onLane(player.east, player.north), closing = (player.northMps ?? 0) * cos - (player.eastMps ?? 0) * sin;
  // One ahead is left to draw away: going round early would only fly over them sooner.
  return along < onLane(me.east, me.north).along + 100 && along < 60 && Math.abs(across) < 100 - along * 0.3 && closing > 20 && player.altitude < DECK + 120 - along * 0.15
    && Math.hypot(player.east - me.east, player.north - me.north) < CROWDED;
}

export interface DeckUse {
  /** On the deck and moving, or about to. */
  moving: boolean;
  /** Landing, or standing or moving where a landing aircraft would hit it. */
  landing: boolean;
  /** Close to the shuttle or being launched. */
  catapult: boolean;
  /** Anywhere on the catapult track, including ahead of the shuttle. */
  track: boolean;
  /** Stopped to let someone by. */
  waiting: boolean;
  x: number; z: number;
}
const LANDING_SOON = 2500;
/** What the ship's own aircraft is using now. */
export function deckUse(state: AutonomousAircraft | undefined, seconds: number): DeckUse | undefined {
  const sortie: Sortie | undefined = state?.sortie;
  if (!state || !sortie) return undefined;
  const { x, z } = localPoint(carrierPose(seconds), { x: state.north, y: state.east });
  const { leg, along, plan: { air } } = sortie, onDeck = leg !== "air" || along <= air.liftoff || along >= air.touchdown;
  const launching = leg === "air" && along < air.liftoff + 300, track = onDeck && inCatapultZone(x, z);
  return {
    x, z, waiting: onDeck && leg !== "parked" && state.speed < 0.2 && sortie.wait === 0, track: track || launching, catapult: launching || (track && z < CAT_START + DECK_ROOM + 10), moving: onDeck && leg !== "parked",
    landing: leg === "taxiOut" || (leg === "air" && along > air.touchdown - LANDING_SOON) || (onDeck && inLandingLane(x, z)),
  };
}

const player = (flight: FlightState) => localPoint(carrierPose(flight.simulationTime), flight.positionNed);
/** Whether Space may attach the player to the shuttle, or start the launch once attached. */
export function catapultFree(flight: FlightState, use: DeckUse | undefined): boolean {
  if (!use) return true;
  if (flight.carrier?.phase === "ready") return !use.track;
  return flight.carrier?.phase !== "taxi" || !use.catapult;
}

/** An approaching player should not land: someone is in the way, and there are only seconds left. */
export function foulDeck(flight: FlightState, use: DeckUse | undefined): boolean {
  if (!use?.landing || !use.moving || flight.carrier?.phase !== "flying" || flight.onGround) return false;
  const { along } = landingOffset(carrierPose(flight.simulationTime), flight.positionNed);
  return deckApproach(flight).final && along > -1500;
}

/** What the player needs to know about the other aircraft, or nothing. */
export function deckAdvice(flight: FlightState, use: DeckUse | undefined): string {
  const phase = flight.carrier?.phase;
  if (!use || !phase) return "";
  if (foulDeck(flight, use)) return "FOUL DECK · GO AROUND";
  if (phase === "flying") return deckApproach(flight).final && use.landing ? use.moving ? "DECK IN USE" : "BUCCANEER LANDING AHEAD" : "";
  if (phase === "ready") return use.track ? "HOLD · BUCCANEER ON THE CATAPULT TRACK" : use.landing && !use.moving ? "BUCCANEER LANDING TO PORT" : "";
  if (phase !== "taxi") return "";
  if (deckTaxiStatus(flight).distance < 60 && use.catapult) return "CATAPULT IN USE · HOLD CLEAR";
  const { x, z } = player(flight);
  return use.moving && Math.hypot(use.x - x, use.z - z) < 45 ? "BUCCANEER TAXIING · KEEP CLEAR" : use.landing && !deckTaxiStatus(flight).clear ? "BUCCANEER LANDING · CLEAR THE LANDING AREA" : "";
}

/** The ship's aircraft would be in the way of a flight starting on the catapult or on final. */
export function deckBlocksStart(flight: FlightState, state: AutonomousAircraft | undefined): boolean {
  const use = deckUse(state, flight.simulationTime), sortie = state?.sortie;
  if (!use || !sortie || !flight.carrier) return false;
  if (flight.carrier.phase === "ready") return use.track || sortie.leg === "taxiOut";
  if (!deckApproach(flight).final) return false;
  const { leg, along, plan: { air } } = sortie;
  return use.landing || leg === "taxiIn" || (leg === "air" && (along < air.liftoff + 3000 || along > air.touchdown - 9000));
}
