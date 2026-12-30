/**
 * The Soviet cruiser's guns. She fires at the player only, and only as RETURN_FIRE allows.
 * Sourced: six twin 100 mm mountings and many 37 mm guns (https://en.wikipedia.org/wiki/Sverdlov-class_cruiser).
 * Provisional: ranges, rates, accuracy and when she fires. Shells are not drawn, only their bursts.
 */
import { knock } from "./airframeDamage.ts";
import { sinking } from "./shipDamage.ts";
import type { FlightState } from "./simulation.ts";
import type { SurfaceShip } from "./sovietCruiser.ts";

/** The one setting. "attacked": after bombs hit or land close to her on this flight, or when her captain orders it (skirmish.ts). "off": never. */
export const RETURN_FIRE: "attacked" | "off" = "attacked";

const REACTION_SECONDS = 5, /** Her gun radar is on the target this long before she fires. */ TRACK_SECONDS = 2.5, CEASE_SECONDS = 300;
const RANGE_METRES = 7000, /** A bomb hit silences her this long: time to get clear. */ STUNNED_SECONDS = 20, SHELL_MPS = 700, SALVO_SECONDS = 1.2, SHELLS = 4;
/** Spread of the bursts along each axis: a fixed part and a part that grows with range. */
const SPREAD_METRES = 50, SPREAD_PER_METRE = 0.025;
/**
 * Low down, the sea's own echo hides an aircraft from her gun radar. Above CLEAR_METRES (about 500 ft) it makes no
 * difference; below, she can only follow at closer range and aims worse. Her radar horizon is far beyond gun range,
 * so clutter is what matters here, not the curve of the earth. All provisional.
 */
const CLEAR_METRES = 150, LOW_RANGE_METRES = 1800, LOW_SPREAD = 1.2, LOSE_SECONDS = 2.5;
const lowness = (altitude: number) => Math.max(0, Math.min(1, 1 - altitude / CLEAR_METRES));
/** How far off her gun radar can follow an aircraft this high above the sea. */
export const followRange = (altitude: number) => RANGE_METRES - (RANGE_METRES - LOW_RANGE_METRES) * lowness(altitude) ** 0.7;
/** Warning shots fall this far ahead of the aircraft, and this far to one side. */
const AHEAD_METRES = 900, ASIDE_METRES = 250, WARN_SPREAD = 60;
const LETHAL_METRES = 30;
/** Kept this long after going off, for drawing. */
export const BURST_SECONDS = 8;

export interface Burst { north: number; east: number; altitude: number; at: number; done?: boolean; /** Went into the sea: harmless. */ splash?: boolean }

export function createShipGuns(ship: SurfaceShip, seed = 1, mode: typeof RETURN_FIRE = RETURN_FIRE) {
  let attacks = ship.hits + ship.nearMisses, struck = ship.hits, stunnedUntil = -Infinity, provokedAt = -Infinity, openAt = Infinity, nextAt = 0, random = seed >>> 0 || 1;
  let followedFrom = Infinity, followedAt = -Infinity;
  const bursts: Burst[] = [];
  const chance = () => {
    random = Math.imul(random ^ random >>> 15, 0x2c1b3c6d) + 0x6d2b79f5 | 0;
    let h = random;
    h = Math.imul(h ^ h >>> 13, 0x297a2d39);
    return ((h ^ h >>> 16) >>> 0) / 2 ** 32;
  };
  const spread = () => Math.sqrt(-2 * Math.log(1 - chance())) * Math.cos(2 * Math.PI * chance());
  let warnedAt = -Infinity;
  /** Told to stop, she does, until she is bombed again. */
  const angry = (now: number) => now >= openAt && now - provokedAt < CEASE_SECONDS && !(ship.guns?.order === "hold" && ship.guns.since > provokedAt);
  const firing = (now: number) => mode === "attacked" && (ship.guns?.order === "free" ? now >= ship.guns.since + REACTION_SECONDS || angry(now) : angry(now))
    && !isFinite(ship.disabledAt) && !isFinite(ship.sunkAt) && !sinking(ship);
  return {
    /** Shells in the air and recent bursts. `at` is when each goes off. */
    bursts: bursts as readonly Burst[],
    firing,
    /** Whether her gun radar is following the target, as of the last step. The crew can hear it. */
    tracking: (now: number) => (firing(now + TRACK_SECONDS) || (mode === "attacked" && !isFinite(ship.disabledAt) && (ship.guns?.order === "track" || ship.guns?.order === "warn"))) && now + TRACK_SECONDS >= followedFrom + REACTION_SECONDS,
    /** Whether she is shooting at it. */
    engaging: (now: number) => firing(now) && now >= followedFrom + REACTION_SECONDS,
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
      if (ship.hits > struck) stunnedUntil = now + STUNNED_SECONDS;
      struck = ship.hits;
      while (bursts.length && now - bursts[0].at > BURST_SECONDS) bursts.shift();
      const { x: north, y: east } = flight.positionNed, altitude = -flight.positionNed.z;
      for (const b of bursts) {
        if (b.done || now < b.at) continue;
        b.done = true;
        if (b.splash) continue;
        const range = Math.hypot(b.north - north, b.east - east, b.altitude - altitude);
        if (range >= LETHAL_METRES || flight.onGround) continue;
        const force = 0.6 * (0.4 + 0.6 * (1 - range / LETHAL_METRES)), part = chance();
        const side = (b.east - east) * Math.cos(flight.headingRadians) - (b.north - north) * Math.sin(flight.headingRadians) < 0 ? -1 : 1;
        knock(flight, { drag: 0.2 * force, ...(part < 0.4 ? { wing: side * 0.4 * force } : part < 0.6 ? { engine: 0.4 * force } : part < 0.8 ? { leak: 3 * force } : { controls: 0.3 * force }) });
      }
      const range = Math.hypot(ship.motion.north - north, ship.motion.east - east, altitude);
      // Slipping out of her radar's reach for a moment is not enough, but once lost she has to find the target again.
      if (!flight.onGround && range <= followRange(altitude)) {
        followedFrom = Math.min(followedFrom, now);
        followedAt = now;
      } else if (now - followedAt > LOSE_SECONDS) followedFrom = Infinity;
      if (mode === "attacked" && ship.guns?.order === "warn" && ship.guns.since > warnedAt && !flight.onGround && range <= RANGE_METRES && !isFinite(ship.disabledAt)) {
        warnedAt = ship.guns.since;
        const seconds = range / SHELL_MPS, { x: vn, y: ve } = flight.velocityNed, speed = Math.max(1, Math.hypot(vn, ve)), side = chance() < 0.5 ? -1 : 1;
        for (let i = 0; i < SHELLS; i++) {
          const ahead = speed * seconds + AHEAD_METRES + spread() * WARN_SPREAD, aside = side * ASIDE_METRES + spread() * WARN_SPREAD;
          bursts.push({ at: now + seconds + 0.2 * i, north: north + (vn * ahead - ve * aside) / speed, east: east + (ve * ahead + vn * aside) / speed, altitude: 0, splash: true });
        }
      }
      if (!firing(now) || now < followedFrom + REACTION_SECONDS || flight.onGround || range > RANGE_METRES || now < stunnedUntil || now < nextAt) return;
      // Hits put guns out of action. She aims where a steady course would take the target, so turning spoils her aim.
      nextAt = now + SALVO_SECONDS * (1 + 0.5 * ship.hits);
      const seconds = range / SHELL_MPS, width = (SPREAD_METRES + SPREAD_PER_METRE * range) * (1 + LOW_SPREAD * lowness(altitude));
      for (let i = 0; i < SHELLS; i++) {
        const height = altitude - flight.velocityNed.z * seconds + spread() * width;
        bursts.push({ at: now + seconds + 0.05 * i, north: north + flight.velocityNed.x * seconds + spread() * width, east: east + flight.velocityNed.y * seconds + spread() * width,
          altitude: Math.max(0, height), ...(height <= 0 ? { splash: true } : {}) });
      }
    },
  };
}
export type ShipGuns = ReturnType<typeof createShipGuns>;
