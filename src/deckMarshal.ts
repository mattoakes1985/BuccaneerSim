/**
 * The marshal who brings the player from the wires to the service bay, then round to the bow catapult (E25.1).
 * They walk ahead of the aircraft, where the pilot is looking, and hand over to the launch director at the shuttle.
 * They read the real position, speed and heading over the moving deck, and hold the player while the ship's own aircraft
 * is in the way. Route and tolerances are game tuning. Signals follow the usual ground marshalling convention.
 */
import type { Point } from "./airfieldGeometry.ts";
import { ARK_STAND } from "./arkBuccaneer.ts";
import { CAT_START, CAT_X, ISLAND, SERVICE_BAY, carrierPose, deckPoint, deckTaxiStatus, localPoint, overDeck, wingsExtended } from "./carrier.ts";
import { deckAdvice, type DeckUse } from "./deckTraffic.ts";
import { carts, marshalPosts, parking, stations, tractors } from "./deckLayout.ts";
import { serviceBlock, servicing, type DeckService } from "./deckService.ts";
import { FUEL_CAPACITY_KG, type FlightState } from "./simulation.ts";
import { buildTrack, nearestAlong, poseAt } from "./sortiePath.ts";

export type MarshalSignal = "ahead" | "left" | "right" | "slow" | "stop" | "hold";
export interface Marshalling {
  signal: MarshalSignal;
  /** Station of whoever is in charge, an index into `stations`. */
  post: number;
  /** One line for the player. */
  text: string;
  /** Stopped with no room to turn: the crew can push the aircraft back. */
  canPushBack?: boolean;
}
export type Marshal = ReturnType<typeof createMarshal>;

/** From the bay round to port, aft, and up behind the shuttle, then on along the track so the last leg ends straight. */
const ROUTE = buildTrack([{ at: [SERVICE_BAY.x, SERVICE_BAY.z] }, { at: [SERVICE_BAY.x, 78] }, { at: [-19, 70] }, { at: [-19, -15], radius: 13 },
  { at: [CAT_X, -15], radius: 13 }, { at: [CAT_X, CAT_START + 40] }], 0.5, 11);
const SHUTTLE_AT = nearestAlong(ROUTE, [CAT_X, CAT_START], ROUTE.length - 60);
/** How far ahead along the route the player is steered. */
const LOOK = 11, LAST_LOOK = 7.5;
const DEGREE = Math.PI / 180, TURN = 12 * DEGREE, STEADY = 4 * DEGREE, SETTLE = 1.2;
const FAST = 6, CRAWL = 2.2, SLOW_WITHIN = 16, HAND_OVER = 8;
/** Where the marshal stands from the aircraft's centre: far enough from the eye that the coaming hides only their boots. */
const AHEAD = 23, CLOSEST = 15;
const WALK = 6.5;
/** Turning this much later than the signal, so a turn is ended before it has gone too far. */
const LEAD = 0.6;
/** Metres to spare after a turn away from the deck edge or island, and the hardest turn at a crawl. */
const NOSE = 7, MARGIN = 1, TIGHTEST = 1 / 9, EASY = 1 / 12;
const spoken: Record<MarshalSignal, string> = { ahead: "COME AHEAD", left: "TURN LEFT", right: "TURN RIGHT", slow: "SLOW DOWN", stop: "STOP", hold: "HOLD" };
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

export function createMarshal() {
  const rest = stations[marshalPosts.leader];
  /** On the deck, in metres. `walked` drives the legs: forwards is positive. */
  const leader = { x: rest[0], z: rest[1], yaw: rest[2], walked: 0, speed: 0, hurrying: false };
  let toBay = true, served = false, along = 0, last: MarshalSignal = "ahead", since = -Infinity, time = NaN, steer = 0;
  /** Turn over the deck, in radians a second, and whether the aircraft was stopped short of an edge. */
  let heading = NaN, turning = 0, halted = false;
  let call: Marshalling | undefined;
  const wantsService = (flight: FlightState, bombs: number, service: DeckService) =>
    (flight.fuelKg < 0.75 * FUEL_CAPACITY_KG && service.fuelStockKg > 0) || (bombs < 4 && service.storeStock > 0);

  function direct(flight: FlightState, bombs: number, service: DeckService, use?: DeckUse): Marshalling | undefined {
    if (flight.carrier?.phase !== "taxi") { toBay = true; served = false; along = 0; last = "ahead"; since = -Infinity; steer = 0; heading = NaN; turning = 0; halted = false; return undefined; }
    const now = flight.simulationTime, { x, z } = localPoint(carrierPose(now), flight.positionNed), taxi = deckTaxiStatus(flight);
    const dt = now - time;
    if (dt > 0 && dt < 1 && Number.isFinite(heading)) turning += (wrap(taxi.headingError - heading) / dt - turning) * Math.min(1, dt / 0.2);
    heading = taxi.headingError;
    let post = marshalPosts.leader;
    const say = (signal: MarshalSignal, detail: string): Marshalling => {
      if (signal !== last) since = now;
      last = signal;
      return { signal, post, text: `MARSHAL · ${spoken[signal]} · ${detail}` };
    };
    const wants = wantsService(flight, bombs, service), bayAway = Math.hypot(x - SERVICE_BAY.x, z - SERVICE_BAY.z);
    if (toBay) {
      if (!serviceBlock(flight)) {
        steer = 0;
        if (servicing(service)) { served = true; return say("stop", "SERVICING"); }
        if (!served && wants) return say("stop", "REFUEL OR REARM (R)");
        toBay = false;
      } else if (z > SERVICE_BAY.z + SERVICE_BAY.halfLength || (!wants && bayAway < 8)) toBay = false;
    }
    if (taxi.atCat) { toBay = false; along = SHUTTLE_AT; post = marshalPosts.shuttle; steer = 0; return say("stop", "ATTACH WITH SPACE"); }
    let metres = bayAway, target: Point = [SERVICE_BAY.x, SERVICE_BAY.z];
    if (toBay) {
      // Line up with the bay's own centreline before reaching it.
      if (bayAway > LOOK) target = [SERVICE_BAY.x, Math.min(SERVICE_BAY.z, z + Math.max(LOOK, Math.abs(SERVICE_BAY.x - x) * 1.6))];
      else target = [SERVICE_BAY.x, z + LOOK];
    } else {
      // Beyond the shuttle there is no backing up.
      if (along > SHUTTLE_AT - 20 && Math.abs(x - CAT_X) < 6 && z > CAT_START + 3.5) { along = 0; served = true; }
      along = nearestAlong(ROUTE, [x, z], along, along + 25);
      let on = poseAt(ROUTE, along);
      if (Math.hypot(on.east - x, on.north - z) > 20 && along > 0) on = poseAt(ROUTE, along = nearestAlong(ROUTE, [x, z], along));
      const next = poseAt(ROUTE, along + (SHUTTLE_AT - along < 22 ? LAST_LOOK : LOOK));
      target = [next.east, next.north];
      metres = Math.max(0, SHUTTLE_AT - along) + (Math.hypot(on.east - x, on.north - z) > 4 ? Math.hypot(on.east - x, on.north - z) : 0);
      if (SHUTTLE_AT - along < HAND_OVER) post = marshalPosts.shuttle;
    }
    const aim = wrap(Math.atan2(target[0] - x, target[1] - z) - taxi.headingError), error = wrap(aim - turning * LEAD), stopping = !toBay || wants;
    steer = aim;
    const place = `${toBay && wants ? "SERVICE BAY" : "CATAPULT"} ${Math.round(toBay && !wants ? metres + SHUTTLE_AT : metres)} M${taxi.clear ? "" : " · IN LANDING AREA"}`;
    if (use && !use.waiting && deckAdvice(flight, use).match(/HOLD|KEEP CLEAR/) && nearAhead(x, z, taxi.headingError, use)) return say("hold", "BUCCANEER CROSSING");
    // Stop while a full turn at a crawl would still stay on the deck, then ask for that turn.
    const ahead = x > -8 && z < 45 ? "ISLAND AHEAD" : "DECK EDGE AHEAD";
    const side = aim < 0 ? "left" : "right", sign = aim < 0 ? -1 : 1;
    const path = Math.max(-TIGHTEST, Math.min(TIGHTEST, turning / Math.max(taxi.speed, 0.5)));
    const angle = Math.min(Math.abs(aim), 100 * DEGREE), turn = (curvature: number) => [sign * curvature, angle / curvature] as const;
    if (!room(x, z, heading, [[path, taxi.speed * 1.5 + taxi.speed ** 2 / 2], turn(EASY), [0, MARGIN]])) {
      if (!halted && taxi.speed > 0.5) return say("stop", ahead);
      halted = true;
      if (!room(x, z, heading, [[path, taxi.speed + taxi.speed ** 2 / 2], turn(TIGHTEST)])) {
        const canPushBack = !flight.carrier.push && taxi.speed < 0.1;
        return { ...say("stop", flight.carrier.push ? "PUSHING BACK" : canPushBack ? "PUSH BACK WITH SPACE" : "NO ROOM TO TURN"), canPushBack };
      }
      return taxi.speed > CRAWL ? say("slow", ahead) : say(side, `SLOWLY, FULL TURN · ${ahead}`);
    }
    // Once stopped for an edge, finish the turn at a crawl.
    if (halted && Math.abs(aim) > TURN) return taxi.speed > CRAWL ? say("slow", ahead) : say(side, "SLOWLY, FULL TURN");
    halted = false;
    if (toBay && wants && Math.abs(x - SERVICE_BAY.x) < SERVICE_BAY.halfWidth && Math.abs(z - SERVICE_BAY.z) < SERVICE_BAY.halfLength / 2)
      return say("stop", taxi.speed > 0.5 ? "BRAKES (W)" : "POWER TO IDLE");
    if (!toBay && Math.hypot(x - CAT_X, z - CAT_START) < 2.5) {
      if (!wingsExtended(flight.carrier)) return say("stop", taxi.speed >= 0.5 ? "BRAKES (W)" : "EXTEND WINGS (Z)");
      // On the track the call above says attach. Off it, or crooked, creep on while turning.
      const square = Math.abs(taxi.headingError) < 11 * DEGREE && Math.abs(x - CAT_X) < 1.7;
      if (square) return say("stop", "BRAKES (W)");
      if (taxi.speed > 1.5) return say("slow", "LINE UP WITH THE TRACK");
      return say(Math.abs(aim) < 2 * DEGREE ? "ahead" : side, "SLOWLY, ONTO THE TRACK");
    }
    const near = !toBay && metres < SLOW_WITHIN;
    // Once turning, keep turning until nearly straight, so the signal does not flicker. The shuttle needs a closer line.
    const limit = last === "left" || last === "right" ? STEADY : near ? TURN / 2 : TURN;
    // Near a stop, lining up matters more than the last bit of speed.
    const crawl = Math.abs(error) > limit ? CRAWL + 1 : last === "slow" ? CRAWL - 0.5 : CRAWL;
    if (taxi.speed > FAST || (stopping && metres < SLOW_WITHIN && taxi.speed > crawl)) return say("slow", place);
    const wanted = Math.abs(error) > limit ? error < 0 ? "left" : "right" : "ahead";
    // Give each steering signal time to be read, unless it would now steer the wrong way.
    const wrongWay = (last === "left" && error > 0) || (last === "right" && error < 0);
    if ((last === "ahead" || last === "left" || last === "right") && !near && !wrongWay && Math.abs(error) < 2 * TURN && now - since < SETTLE) return say(last, place);
    // A long way round and barely turning.
    const lazy = wanted === last && now - since > 2 && Math.abs(aim) > 3 * TURN && Math.abs(turning) < 0.6 * TIGHTEST * taxi.speed;
    return say(wanted, lazy ? `HARDER · ${place}` : place);
  }

  /** Keeps the marshal ahead of the nose at a walk or a jog, on the deck and clear of what stands on it. */
  function walk(flight: FlightState, use?: DeckUse) {
    const dt = flight.simulationTime - time, phase = flight.carrier?.phase;
    time = flight.simulationTime;
    if (!(dt >= 0 && dt < 1)) { Object.assign(leader, { x: rest[0], z: rest[1], yaw: rest[2], speed: 0, hurrying: false }); return; }
    let x: number = rest[0], z: number = rest[1], face: number = rest[2], pace = 3;
    // Called out while the aircraft is still held by the wire.
    if (phase === "stopped" || (phase === "taxi" && call?.post === marshalPosts.leader)) {
      const at = localPoint(carrierPose(time), flight.positionNed), taxi = deckTaxiStatus(flight);
      // Within the sight glass frame. Further out, the instruments either side hide them.
      const spot = standing(at, taxi.headingError + Math.max(-5 * DEGREE, Math.min(DEGREE, steer)), leader, use);
      x = spot[0]; z = spot[1]; pace = Math.max(WALK, taxi.speed + 1.5);
      face = Math.atan2(at.x - leader.x, at.z - leader.z);
    } else if (Math.hypot(rest[0] - leader.x, rest[1] - leader.z) > 0.5) { face = Math.atan2(rest[0] - leader.x, rest[1] - leader.z); pace = WALK; }
    const dx = x - leader.x, dz = z - leader.z, far = Math.hypot(dx, dz);
    // Ease in to the spot, so they do not jitter around it.
    const step = Math.min(far, Math.min(pace, far * 5) * dt);
    if (far > 0) { leader.x += dx / far * step; leader.z += dz / far * step; }
    leader.speed = dt > 0 ? step / dt : leader.speed;
    // Hurrying to catch up, they turn to run; close enough to signal, they face the pilot.
    leader.hurrying = far > 9;
    if (leader.hurrying) face = Math.atan2(dx, dz);
    const turn = wrap(face - leader.yaw);
    leader.yaw = wrap(leader.yaw + Math.max(-4 * dt, Math.min(4 * dt, turn)));
    leader.walked += step * (far > 0 && dx * Math.sin(leader.yaw) + dz * Math.cos(leader.yaw) < 0 ? -1 : 1);
  }

  return {
    leader,
    /** The latest call, or nothing while the aircraft is not taxiing on the deck. */
    get call() { return call; },
    /** Call each frame. */
    update(flight: FlightState, bombs: number, service: DeckService, use?: DeckUse): Marshalling | undefined {
      call = direct(flight, bombs, service, use);
      walk(flight, use);
      return call;
    },
  };
}

const fixed = stations.filter(s => s[3] !== "marshal");
/** Whether a marshal can stand here: on the deck and clear of parked aircraft, vehicles, crew and the island. */
export function standable(x: number, z: number, use?: DeckUse): boolean {
  const ship = carrierPose(0);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const p = deckPoint(ship, x + dx, z + dz); if (!overDeck(ship, p.x, p.y)) return false; }
  if (x > 14 && Math.abs(z - 6) < 32) return false;
  if ([...parking, ARK_STAND].some(p => {
    const dx = x - p.x, dz = z - p.z, side = dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw), fore = dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw);
    return Math.abs(side) < 4.5 && Math.abs(fore) < 11;
  })) return false;
  return !(use && Math.hypot(use.x - x, use.z - z) < 11) && ![...tractors, ...carts].some(([cx, cz]) => Math.hypot(cx - x, cz - z) < 3)
    && !fixed.some(([sx, sz, , , , travel = 0]) => Math.hypot(sx - x, Math.max(0, Math.abs(sz - z) - travel)) < 1);
}
/** Whether the aircraft stays on the deck and off the island along these arcs, each a curvature and a length. */
function room(x: number, z: number, heading: number, arcs: readonly (readonly [curvature: number, metres: number])[]): boolean {
  const ship = carrierPose(0);
  for (const [curvature, metres] of arcs) for (let left = metres; left > 0; left -= 1) {
    const step = Math.min(1, left);
    heading += curvature * step;
    x += Math.sin(heading) * step; z += Math.cos(heading) * step;
    // The nose wheel leads the centre, and dropping it over the edge is as bad.
    const p = deckPoint(ship, x + NOSE * Math.sin(heading), z + NOSE * Math.cos(heading));
    if (!overDeck(ship, p.x, p.y) || (Math.abs(x - ISLAND.x) < ISLAND.width / 2 + 6.3 && Math.abs(z - ISLAND.z) < ISLAND.length / 2 + 4.3)) return false;
  }
  return true;
}
/** The call without its keyboard keys, for a touch screen where the buttons say the same. */
export const withoutKeys = (text: string) => text.replace(/ WITH SPACE| \([A-Z]\)/g, "");

/** The best free place ahead of the aircraft: near the line of sight, and near where the marshal already is. */
function standing(at: { x: number; z: number }, heading: number, from: { x: number; z: number }, use?: DeckUse): Point {
  const ideal: Point = [at.x + AHEAD * Math.sin(heading), at.z + AHEAD * Math.cos(heading)];
  if (standable(...ideal, use)) return ideal;
  let best = ideal, least = Infinity;
  for (let d = AHEAD; d >= CLOSEST; d -= 1.5) for (let a = -45; a <= 45; a += 5) {
    const h = heading + a * DEGREE, p: Point = [at.x + d * Math.sin(h), at.z + d * Math.cos(h)];
    const cost = Math.abs(a) / 5 + (AHEAD - d) + 0.3 * Math.hypot(p[0] - from.x, p[1] - from.z);
    if (cost < least && standable(...p, use)) { least = cost; best = p; }
  }
  return best;
}
/** In the half ahead of the aircraft, or right beside it. */
function nearAhead(x: number, z: number, heading: number, use: DeckUse): boolean {
  const dx = use.x - x, dz = use.z - z, distance = Math.hypot(dx, dz);
  return distance < 45 && (distance < 15 || dx * Math.sin(heading) + dz * Math.cos(heading) > 0);
}
