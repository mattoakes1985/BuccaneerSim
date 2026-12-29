/**
 * Marshals who bring the player from the wires to the service bay, then round to the bow catapult (E25.1).
 * Each marshal keeps to one place and takes over as the aircraft comes to face them. They read the real position, speed
 * and heading over the moving deck, and hold the player while the ship's own aircraft is in the way.
 * Places, route and tolerances are game tuning. Signals follow the usual ground marshalling convention.
 */
import { CAT_START, CAT_X, SERVICE_BAY, carrierPose, deckTaxiStatus, localPoint, wingsExtended } from "./carrier.ts";
import { deckAdvice, type DeckUse } from "./deckTraffic.ts";
import { marshalPosts } from "./deckLayout.ts";
import { serviceBlock, servicing, type DeckService } from "./deckService.ts";
import { FUEL_CAPACITY_KG, type FlightState } from "./simulation.ts";

export type MarshalSignal = "ahead" | "left" | "right" | "slow" | "stop" | "hold";
export interface Marshalling {
  signal: MarshalSignal;
  /** Station of the marshal in charge, an index into `stations`. */
  post: number;
  /** One line for the player. */
  text: string;
}
export type Marshal = ReturnType<typeof createMarshal>;

/** The route in deck metres, and who watches each part: the bay, loop to port, aft, round behind the shuttle, the shuttle. */
export const MARSHAL_ROUTE = [
  { x: SERVICE_BAY.x, z: SERVICE_BAY.z, post: marshalPosts.bow },
  { x: -10, z: 78, post: marshalPosts.port },
  { x: -20, z: 30, post: marshalPosts.aft },
  { x: -17, z: -5, post: marshalPosts.island },
  { x: -7, z: -17, post: marshalPosts.island },
  { x: 4, z: -9, post: marshalPosts.island },
  { x: CAT_X, z: 5, post: marshalPosts.shuttle },
  { x: CAT_X, z: CAT_START, post: marshalPosts.shuttle },
] as const;
const BAY = 0, SHUTTLE = MARSHAL_ROUTE.length - 1;
const NEAR = 6, TURN = 9 * Math.PI / 180, STEADY = 4 * Math.PI / 180, FAST = 6, CRAWL = 2.2, SLOW_WITHIN = 16;
const spoken: Record<MarshalSignal, string> = { ahead: "COME AHEAD", left: "TURN LEFT", right: "TURN RIGHT", slow: "SLOW DOWN", stop: "STOP", hold: "HOLD" };

export function createMarshal() {
  let leg = BAY, served = false, last: MarshalSignal = "ahead";
  const wantsService = (flight: FlightState, bombs: number, service: DeckService) =>
    (flight.fuelKg < 0.75 * FUEL_CAPACITY_KG && service.fuelStockKg > 0) || (bombs < 4 && service.storeStock > 0);
  return {
    /** Call each frame. Nothing while the aircraft is not taxiing on the deck. */
    update(flight: FlightState, bombs: number, service: DeckService, use?: DeckUse): Marshalling | undefined {
      if (flight.carrier?.phase !== "taxi") { leg = BAY; served = false; last = "ahead"; return undefined; }
      const ship = carrierPose(flight.simulationTime), { x, z } = localPoint(ship, flight.positionNed), taxi = deckTaxiStatus(flight);
      const say = (signal: MarshalSignal, detail: string): Marshalling => {
        last = signal;
        return { signal, post: MARSHAL_ROUTE[leg].post, text: `MARSHAL · ${spoken[signal]} · ${detail}` };
      };
      if (leg === BAY) {
        if (!serviceBlock(flight)) {
          if (servicing(service)) { served = true; return say("stop", "SERVICING"); }
          if (!served && wantsService(flight, bombs, service)) return say("stop", "REFUEL OR REARM (R)");
          leg++;
        } else if (z > SERVICE_BAY.z + SERVICE_BAY.halfLength || (!wantsService(flight, bombs, service) && Math.hypot(x - SERVICE_BAY.x, z - SERVICE_BAY.z) < NEAR)) leg++;
      }
      if (taxi.atCat) { leg = SHUTTLE; return say("stop", "ATTACH WITH SPACE"); }
      // A place is behind once it is close, or the aircraft has gone by it towards the next.
      while (leg > BAY && leg < SHUTTLE) {
        const at = MARSHAL_ROUTE[leg], next = MARSHAL_ROUTE[leg + 1];
        const by = (x - at.x) * (next.x - at.x) + (z - at.z) * (next.z - at.z) > 0;
        if (Math.hypot(x - at.x, z - at.z) > (by ? 2 * NEAR : NEAR)) break;
        leg++;
      }
      // Beyond the shuttle there is no backing up.
      if (leg === SHUTTLE && z > CAT_START + 3.5) { leg = BAY + 1; served = true; }
      const target = MARSHAL_ROUTE[leg], stopping = (leg === BAY && wantsService(flight, bombs, service)) || leg === SHUTTLE;
      const metres = Math.hypot(target.x - x, target.z - z);
      const turn = Math.atan2(target.x - x, target.z - z) - taxi.headingError, error = Math.atan2(Math.sin(turn), Math.cos(turn));
      const place = `${leg === BAY && stopping ? "SERVICE BAY" : "CATAPULT"} ${Math.round(remaining(leg, metres))} M${taxi.clear ? "" : " · IN LANDING AREA"}`;
      if (use && !use.waiting && deckAdvice(flight, use).match(/HOLD|KEEP CLEAR/) && nearAhead(x, z, taxi.headingError, use)) return say("hold", "BUCCANEER CROSSING");
      if (leg === BAY && stopping && Math.abs(x - SERVICE_BAY.x) < SERVICE_BAY.halfWidth && Math.abs(z - SERVICE_BAY.z) < SERVICE_BAY.halfLength / 2)
        return say("stop", taxi.speed > 0.5 ? "BRAKES (W)" : "POWER TO IDLE");
      if (leg === SHUTTLE && metres < 2.5) return say("stop", taxi.speed >= 2 ? "BRAKES (W)" : wingsExtended(flight.carrier) ? "CENTRE ON THE TRACK" : "EXTEND WINGS (Z)");
      // Once turning, keep turning until nearly straight, so the signal does not flicker. The shuttle needs a closer line.
      const limit = last === "left" || last === "right" ? STEADY : leg === SHUTTLE ? TURN / 2 : TURN;
      // Near a stop, lining up matters more than the last bit of speed.
      const crawl = Math.abs(error) > limit ? CRAWL + 1 : CRAWL;
      if (taxi.speed > FAST || (stopping && metres < SLOW_WITHIN && taxi.speed > crawl)) return say("slow", place);
      if (Math.abs(error) > limit) return say(error < 0 ? "left" : "right", place);
      return say("ahead", place);
    },
  };
}

function remaining(leg: number, metres: number): number {
  const end = leg === BAY ? BAY : SHUTTLE;
  for (let i = leg; i < end; i++) metres += Math.hypot(MARSHAL_ROUTE[i + 1].x - MARSHAL_ROUTE[i].x, MARSHAL_ROUTE[i + 1].z - MARSHAL_ROUTE[i].z);
  return metres;
}
/** In the half ahead of the aircraft, or right beside it. */
function nearAhead(x: number, z: number, heading: number, use: DeckUse): boolean {
  const dx = use.x - x, dz = use.z - z, distance = Math.hypot(dx, dz);
  return distance < 45 && (distance < 15 || dx * Math.sin(heading) + dz * Math.cos(heading) > 0);
}
