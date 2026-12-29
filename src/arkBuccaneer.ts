/**
 * Ark Royal's own Buccaneer (E25.3): parks on the port bow, taxies aft round to the bow catapult, flies a short circuit of
 * the ship, is caught by the wires and taxies back to its stand. The lifecycle is aiSortie.ts; this is only the ship's plan.
 * Everything is in deck metres, [starboard, forward], so it follows the ship wherever she steams.
 * Route, circuit, speeds and turn-round time are provisional game values.
 */
import type { Point } from "./airfieldGeometry.ts";
import { type Sortie, type SortiePlan, createSortie, createSortieAircraft, stepSortie } from "./aiSortie.ts";
import type { AutonomousAircraft } from "./autonomousAircraft.ts";
import { ANGLE, CAT_END, CAT_START, CAT_X, CLOSURE, DECK, EXIT_SPEED, GLIDE, LANDING_LANE, carrierPose, deckVelocity, landingPoint } from "./carrier.ts";
import { crowded, deckClear } from "./deckTraffic.ts";
import { buildTrack, heightProfile, nearestAlong, speedProfile } from "./sortiePath.ts";

export const ARK_BUCCANEER_ID = "aircraft:ark-buccaneer-1";
/** Its place in the forward aircraft line. */
export const ARK_STAND = { x: -8.4, z: 96.6, yaw: 0.35 };
/** Where the aircraft waits, clear of the catapult, until it may be used. */
export const CAT_HOLD: Point = [-19, 8];
/** Third-wire catch: the hook hangs this far behind the aircraft's centre. Same cable run as the player's. */
const HOOK_BACK = 6.7, ROLLOUT = 84;
const CIRCUIT_HEIGHT = 250, PATROL_ALTITUDE = 700, BREAK = 1200, DOWNWIND = -2600;
const FOLD_SECONDS = 4;

function createPlan(): SortiePlan {
  const lane = (along: number, across = 0): Point => { const p = landingPoint(across, along); return [p.x, p.z]; };
  const { x, z, yaw } = ARK_STAND, stand: Point = [x, z], cat: Point = [CAT_X, CAT_START];
  const ahead = (d: number): Point => [x + d * Math.sin(yaw), z + d * Math.cos(yaw)];

  // Round to starboard, across to the port side, then aft and round behind the shuttle.
  const out = buildTrack([{ at: stand }, { at: ahead(9) }, { at: [9.7, 107] }, { at: [9.7, 86], radius: 12 }, { at: [-19, 48], radius: 14 },
    { at: [-19, -14], radius: 13.1 }, { at: [CAT_X, -14], radius: 13.1 }, { at: cat }], 0.5, 8);
  const taxiOut = {
    track: out, holds: [], runwayHold: nearestAlong(out, CAT_HOLD),
    limits: speedProfile(out, [{ from: 0, speed: 3 }, { from: 45, speed: 6 }, { from: out.length - 12, speed: 2 }, { from: out.length - 1, speed: 0.6 }], () => 0.8, 1.6),
  };

  const stop = HOOK_BACK + ROLLOUT;
  const air = buildTrack([
    { at: cat }, { at: [CAT_X, 5000], radius: 2200 }, { at: [10_000, 5000], radius: 3000 }, { at: [10_000, -13_000], radius: 3000 },
    { at: lane(-13_000), radius: 3000 }, { at: lane(BREAK), radius: 1250 }, { at: lane(BREAK, DOWNWIND), radius: 1250 },
    { at: lane(-4500, DOWNWIND), radius: 1250 }, { at: lane(-4500), radius: 1250 }, { at: lane(stop) },
  ], 4, 1250);
  const L = air.length, half = L / 2, liftoff = CAT_END - CAT_START;
  const touchdown = L - ROLLOUT;
  const overhead = nearestAlong(air, lane(HOOK_BACK), half, L - 9000);
  const breakTurn = nearestAlong(air, lane(BREAK - 1250), half, L - 9000);
  const downwind = nearestAlong(air, lane(0, DOWNWIND), half);
  const heights = heightProfile([
    { s: liftoff, height: DECK, slope: 0 },
    { s: liftoff + 900, height: DECK + 60, slope: 0.1 },
    { s: liftoff + 9000, height: PATROL_ALTITUDE, slope: 0 },
    { s: overhead - 14_000, height: PATROL_ALTITUDE, slope: 0 },
    { s: overhead - 4000, height: DECK + CIRCUIT_HEIGHT, slope: 0 },
    { s: touchdown - 5500, height: DECK + CIRCUIT_HEIGHT, slope: 0 },
    { s: touchdown - 2400, height: DECK + 2400 * GLIDE, slope: -GLIDE },
    { s: touchdown, height: DECK, slope: -GLIDE },
    { s: touchdown + 1, height: DECK, slope: 0 },
  ], air.heading.length, air.spacing);
  const limits = speedProfile(air, [
    { from: 0, speed: EXIT_SPEED }, { from: liftoff, speed: 130 }, { from: liftoff + 8000, speed: 170 }, { from: overhead - 5000, speed: 140 },
    { from: breakTurn + 1200, speed: 110 }, { from: downwind + 1500, speed: 75 }, { from: touchdown - 2800, speed: CLOSURE },
    { from: L - 1.5, speed: 1.5 },
  ], s => s > touchdown ? CLOSURE ** 2 / (2 * ROLLOUT) : 1.4);

  // Forward past the port side of the catapult, wings folded, and into the stand from behind.
  const into = buildTrack([{ at: lane(stop) }, { at: lane(stop + 14), radius: 30 }, { at: [-11.5, 62], radius: 40 }, { at: ahead(-11), radius: 25 }, { at: stand }], 0.5, 25);
  const taxiIn = {
    track: into, holds: [], pause: 9,
    limits: speedProfile(into, [{ from: 0, speed: 3 }, { from: 8, speed: 6 }, { from: into.length - 14, speed: 2.5 }, { from: into.length - 1, speed: 0.6 }], () => 0.7, 1.6),
  };
  const [cx, cz] = lane((LANDING_LANE.aft + LANDING_LANE.forward) / 2);
  return {
    elevation: DECK, crossingRunways: [], taxiOut, taxiIn, turnaroundSeconds: 240,
    runway: { centre: [cx, cz], heading: -ANGLE, length: LANDING_LANE.forward - LANDING_LANE.aft, width: 2 * LANDING_LANE.halfWidth, numbers: ["", ""], displaced: [0, 0] },
    air: { track: air, limits, heights, liftoff, overhead, breakTurn, downwind, touchdown, decision: touchdown - 900, pause: 8,
      divert: 0, rejoin: overhead - 8000, acceleration: EXIT_SPEED ** 2 / (2 * liftoff), brakes: CLOSURE ** 2 / (2 * ROLLOUT) * 1.1 },
    deck: {
      pose: carrierPose, room: 14, lookAhead: 30,
      velocity: (ship, north, east) => { const v = deckVelocity(ship, { x: north, y: east }); return { north: v.x, east: v.y }; },
      crowded,
      clear: (step, player) => deckClear(step, player, [out, into]),
    },
  };
}

/** Airborne about a minute and a half from landing, or `elapsedSeconds` after that. */
export function createArkBuccaneer(elapsedSeconds = 0): AutonomousAircraft {
  const plan = createPlan(), sortie = createSortie(plan, 0), state = createSortieAircraft("buccaneer-s2b", sortie);
  sortie.leg = "air";
  sortie.along = plan.air.touchdown - 5500;
  Object.assign(state, { phase: "approach", speed: 75, altitude: DECK + CIRCUIT_HEIGHT });
  const step = 1 / 30;
  for (let t = 0; t < Math.max(step, Math.min(elapsedSeconds, 7200)); t += step) stepSortie(state, step);
  return state;
}

/** 1 folded, 0 spread. Wings move only while standing on the catapult or in the wires. */
export function wingFold({ leg, wait }: Sortie): number {
  const part = (seconds: number) => Math.max(0, Math.min(1, seconds / FOLD_SECONDS));
  return leg === "air" || leg === "away" ? part(leg === "air" ? wait - 3 : 0) : leg === "taxiIn" ? part(FOLD_SECONDS + 1 - wait) : 1;
}
/** The hook comes down for the approach and is raised once the wire is off. */
export const hookDown = ({ leg, along, wait, plan }: Sortie) => leg === "air" ? along > plan.air.downwind : leg === "taxiIn" && wait > FOLD_SECONDS + 1;
