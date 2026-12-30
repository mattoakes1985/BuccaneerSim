/**
 * The Soviet cruiser's guns. She fires at the player only, and only as RETURN_FIRE allows.
 * Sourced: six twin 100 mm mountings and many 37 mm guns (https://en.wikipedia.org/wiki/Sverdlov-class_cruiser).
 * Provisional: ranges, rates, accuracy and when she fires. Shells are not drawn, only their bursts.
 */
import { knock } from "./airframeDamage.ts";
import { sinking } from "./shipDamage.ts";
import type { FlightState } from "./simulation.ts";
import type { SurfaceShip } from "./sovietCruiser.ts";

/** The one setting. "attacked": only after bombs hit or land close to her on this flight. "off": never. */
export const RETURN_FIRE: "attacked" | "off" = "attacked";

const REACTION_SECONDS = 5, /** Her gun radar is on the target this long before she fires. */ TRACK_SECONDS = 2.5, CEASE_SECONDS = 300;
const RANGE_METRES = 7000, SHELL_MPS = 700, SALVO_SECONDS = 1.2, SHELLS = 4;
/** Spread of the bursts along each axis: a fixed part and a part that grows with range. */
const SPREAD_METRES = 40, SPREAD_PER_METRE = 0.025;
const LETHAL_METRES = 30;
/** Kept this long after going off, for drawing. */
export const BURST_SECONDS = 8;

export interface Burst { north: number; east: number; altitude: number; at: number; done?: boolean }

export function createShipGuns(ship: SurfaceShip, seed = 1, mode: typeof RETURN_FIRE = RETURN_FIRE) {
  let attacks = ship.hits + ship.nearMisses, provokedAt = -Infinity, openAt = Infinity, nextAt = 0, random = seed >>> 0 || 1;
  const bursts: Burst[] = [];
  const chance = () => {
    random = Math.imul(random ^ random >>> 15, 0x2c1b3c6d) + 0x6d2b79f5 | 0;
    let h = random;
    h = Math.imul(h ^ h >>> 13, 0x297a2d39);
    return ((h ^ h >>> 16) >>> 0) / 2 ** 32;
  };
  const spread = () => Math.sqrt(-2 * Math.log(1 - chance())) * Math.cos(2 * Math.PI * chance());
  const firing = (now: number) => mode === "attacked" && now >= openAt && now - provokedAt < CEASE_SECONDS
    && !isFinite(ship.disabledAt) && !isFinite(ship.sunkAt) && !sinking(ship);
  return {
    /** Shells in the air and recent bursts. `at` is when each goes off. */
    bursts: bursts as readonly Burst[],
    firing,
    /** Whether her gun radar is following this target, which the crew can hear. */
    tracking: (flight: FlightState) => firing(flight.simulationTime + TRACK_SECONDS) && !flight.onGround
      && Math.hypot(ship.motion.north - flight.positionNed.x, ship.motion.east - flight.positionNed.y, flight.positionNed.z) <= RANGE_METRES,
    /** Where her light guns' tracer comes from. */
    muzzle: () => ({ north: ship.motion.north, east: ship.motion.east, altitude: 15 }),
    /** Call after the ship and the bombs have been stepped. */
    step(flight: FlightState) {
      const now = flight.simulationTime, total = ship.hits + ship.nearMisses;
      if (total > attacks) {
        if (now - provokedAt >= CEASE_SECONDS) openAt = now + REACTION_SECONDS;
        provokedAt = now;
        attacks = total;
      }
      while (bursts.length && now - bursts[0].at > BURST_SECONDS) bursts.shift();
      const { x: north, y: east } = flight.positionNed, altitude = -flight.positionNed.z;
      for (const b of bursts) {
        if (b.done || now < b.at) continue;
        b.done = true;
        const range = Math.hypot(b.north - north, b.east - east, b.altitude - altitude);
        if (range >= LETHAL_METRES || flight.onGround) continue;
        const force = 0.4 + 0.6 * (1 - range / LETHAL_METRES), part = chance();
        const side = (b.east - east) * Math.cos(flight.headingRadians) - (b.north - north) * Math.sin(flight.headingRadians) < 0 ? -1 : 1;
        knock(flight, { drag: 0.2 * force, ...(part < 0.4 ? { wing: side * 0.4 * force } : part < 0.6 ? { engine: 0.4 * force } : part < 0.8 ? { leak: 3 * force } : { controls: 0.3 * force }) });
      }
      const range = Math.hypot(ship.motion.north - north, ship.motion.east - east, altitude);
      if (!firing(now) || flight.onGround || range > RANGE_METRES || now < nextAt) return;
      // Hits put guns out of action. She aims where a steady course would take the target, so turning spoils her aim.
      nextAt = now + SALVO_SECONDS * (1 + 0.5 * ship.hits);
      const seconds = range / SHELL_MPS, width = SPREAD_METRES + SPREAD_PER_METRE * range;
      for (let i = 0; i < SHELLS; i++) bursts.push({ at: now + seconds + 0.05 * i,
        north: north + flight.velocityNed.x * seconds + spread() * width, east: east + flight.velocityNed.y * seconds + spread() * width,
        altitude: Math.max(5, altitude - flight.velocityNed.z * seconds + spread() * width) });
    },
  };
}
export type ShipGuns = ReturnType<typeof createShipGuns>;
