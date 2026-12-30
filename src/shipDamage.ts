/**
 * What bombs do to a ship: she loses way, burns, floods, lists towards the side that was hit and, with enough hits, sinks.
 * Kept free of the renderer. Every figure is a provisional game value.
 */
export interface ShipDamage {
  hits: number;
  /** Bombs that fell close enough to be taken as an attack. */
  nearMisses: number;
  /** World times of the first hit, of being stopped for good and of going under. */
  hitAt: number;
  disabledAt: number;
  sunkAt: number;
  /** Share of full speed she is making. */
  way: number;
  /** 0 dry, 1 going under. */
  flood: number;
  /** 0 out, 1 just hit. */
  fire: number;
  /** Where the water is: -1 port to 1 starboard, and -1 stern to 1 bow. */
  side: number;
  trim: number;
}
export const undamaged = (): ShipDamage => ({ hits: 0, nearMisses: 0, hitAt: Infinity, disabledAt: Infinity, sunkAt: Infinity, way: 1, flood: 0, fire: 0, side: 0, trim: 0 });

/** Hits that stop a ship, and how long one hit more takes to sink her. Further hits are quicker in proportion. */
const TOUGH: Readonly<Record<string, { stop: number; sinkSeconds: number }>> = { "sverdlov-1": { stop: 3, sinkSeconds: 600 } };
const ORDINARY = { stop: 2, sinkSeconds: 400 };
const tough = (id: string) => TOUGH[id] ?? ORDINARY;
/** Pumps hold the water at this level when she is stopped but not sinking. */
const HELD_FLOOD = 0.35, FLOOD_SECONDS = 300, FIRE_SECONDS = 1200, SLOW_SECONDS = 40;

/** `ahead` and `right` say where on her the bomb fell, each from -1 to 1. */
export function strikeHit(ship: ShipDamage & { id: string }, seconds: number, ahead = 0, right = 1) {
  if (isFinite(ship.sunkAt)) return;
  ship.hits++;
  ship.fire = 1;
  const towards = right < 0 ? -1 : 1;
  ship.side = ship.hits === 1 ? towards : Math.max(-1, Math.min(1, ship.side + (towards - ship.side) / ship.hits));
  ship.trim += (Math.max(-1, Math.min(1, ahead)) - ship.trim) / ship.hits;
  if (!isFinite(ship.hitAt)) ship.hitAt = seconds;
  if (!isFinite(ship.disabledAt) && ship.hits >= tough(ship.id).stop) ship.disabledAt = seconds;
}

const wantedWay = (ship: ShipDamage) => isFinite(ship.disabledAt) ? 0 : isFinite(ship.hitAt) ? 0.35 : 1;
/** She has more holes than her pumps can deal with. */
export const sinking = (ship: ShipDamage & { id: string }) => ship.hits > tough(ship.id).stop;

/** `now` is the world time at the end of the step. */
export function stepDamage(ship: ShipDamage & { id: string }, seconds: number, now: number) {
  if (!ship.hits || isFinite(ship.sunkAt)) return;
  ship.way = Math.max(wantedWay(ship), ship.way - seconds / SLOW_SECONDS);
  ship.fire = Math.max(0, ship.fire - seconds / FIRE_SECONDS);
  const { stop, sinkSeconds } = tough(ship.id);
  if (!sinking(ship)) {
    const held = HELD_FLOOD * ship.hits / stop;
    ship.flood = Math.max(ship.flood, Math.min(held, ship.flood + seconds / FLOOD_SECONDS));
    return;
  }
  ship.flood = Math.min(1, ship.flood + seconds * (ship.hits - stop) / sinkSeconds);
  if (ship.flood >= 1) Object.assign(ship, { sunkAt: now, way: 0, fire: 0 });
}

/** How she lies in the water. Angles in radians: list to starboard and bow down are positive. `sunk` is metres. */
export function attitude(ship: ShipDamage, now: number) {
  const gone = Math.max(0, now - ship.sunkAt), plunge = Math.min(1, gone / PLUNGE_SECONDS);
  return { list: ship.side * (0.45 * ship.flood + 0.5 * plunge), bowDown: ship.trim * (0.05 * ship.flood ** 2 + 0.3 * plunge),
    sunk: 1.5 * ship.flood + 3 * ship.flood ** 3 + 45 * plunge ** 2, visible: plunge < 1 };
}
const PLUNGE_SECONDS = 60;
