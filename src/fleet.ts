/** Ship movement, kept free of the renderer so it can be tested. Ships steam on circles, so they never leave the sea or turn sharply. */
export type ShipKind = "coaster" | "frigate" | "tanker" | "trawler" | "cruiser";

export interface FleetShip {
  id: string;
  kind: ShipKind;
  /** Start position in metres north and east, and the heading there in radians from north. */
  north0: number;
  east0: number;
  heading0: number;
  speedMps: number;
  /** Radius of the circle it steams on, in metres. */
  radiusMetres: number;
}

export interface ShipMotion { north: number; east: number; heading: number; northMps: number; eastMps: number }

export const contacts = {
  alpha: { name: "Alpha", kind: "coaster", north0: 21_000, east0: -13_000, heading0: 0, speedMps: 6, radiusMetres: 2500 },
  bravo: { name: "Bravo", kind: "frigate", north0: 25_000, east0: 10_000, heading0: 0, speedMps: 8.5, radiusMetres: 3000 },
  charlie: { name: "Charlie", kind: "tanker", north0: 29_000, east0: 30_000, heading0: 0, speedMps: 4.5, radiusMetres: 3000 },
} as const;
export type Contact = keyof typeof contacts;
export const contactIds = Object.keys(contacts) as Contact[];
/** The Soviet cruiser can be chosen as a target too, but she is not one of the practice ships. */
export const CRUISER_TARGET = "sverdlov-1";
export type StrikeId = Contact | typeof CRUISER_TARGET;
export const strikeName = (id: StrikeId) => id === CRUISER_TARGET ? "Cruiser" : contacts[id].name;
export const FLEET: readonly FleetShip[] = [
  ...contactIds.map(id => ({id, ...contacts[id]})),
  { id: "coaster-east", kind: "coaster", north0: 6_200, east0: 9_500, heading0: -1.7, speedMps: 5, radiusMetres: 4_000 },
  { id: "coaster-west", kind: "coaster", north0: 7_000, east0: -8_000, heading0: -1.4, speedMps: 5, radiusMetres: 3_000 },
  { id: "trawler-a", kind: "trawler", north0: 5_200, east0: -1_500, heading0: 2.2, speedMps: 2.5, radiusMetres: 1_200 },
  { id: "trawler-b", kind: "trawler", north0: 5_600, east0: 6_500, heading0: -0.4, speedMps: 2.2, radiusMetres: 1_500 },
];

/** Position, heading and velocity after `seconds` of steaming clockwise on the ship's circle. */
export function shipMotion(ship: Pick<FleetShip, "north0" | "east0" | "heading0" | "speedMps" | "radiusMetres">, seconds: number): ShipMotion {
  const heading = ship.heading0 + ship.speedMps * seconds / ship.radiusMetres;
  const centreEast = ship.east0 + ship.radiusMetres * Math.cos(ship.heading0);
  const centreNorth = ship.north0 - ship.radiusMetres * Math.sin(ship.heading0);
  return {
    east: centreEast - ship.radiusMetres * Math.cos(heading),
    north: centreNorth + ship.radiusMetres * Math.sin(heading),
    heading,
    eastMps: ship.speedMps * Math.sin(heading),
    northMps: ship.speedMps * Math.cos(heading),
  };
}

/** What a ship has suffered. Times are on the world clock. */
export interface ShipDamage {
  hits: number;
  /** Bombs that fell close enough to be taken as an attack. */
  nearMisses: number;
  hitAt: number;
  /** Stopped for good. */
  disabledAt: number;
}
export const undamaged = (): ShipDamage => ({ hits: 0, nearMisses: 0, hitAt: Infinity, disabledAt: Infinity });
/** Hits that stop a ship. Provisional game values. */
const HITS_TO_STOP = 2, CRUISER_HITS_TO_STOP = 4;
export function strikeHit(ship: ShipDamage & { id: string }, seconds: number) {
  ship.hits++;
  if (!isFinite(ship.hitAt)) ship.hitAt = seconds;
  if (!isFinite(ship.disabledAt) && ship.hits >= (ship.id === CRUISER_TARGET ? CRUISER_HITS_TO_STOP : HITS_TO_STOP)) ship.disabledAt = seconds;
}

// Integrate time along each track independently so speed changes never teleport a hull.
export function createPatrol() {
  return contactIds.map(id => ({
    id, trackTime: 0, motion: shipMotion(contacts[id], 0),
    ...undamaged(),
  }));
}
export type PatrolShip = ReturnType<typeof createPatrol>[number];
export const speedFactor = (ship: Pick<ShipDamage, "hitAt" | "disabledAt">) => isFinite(ship.disabledAt) ? 0 : isFinite(ship.hitAt) ? 0.35 : 1;
export function advancePatrol(ships: PatrolShip[], dt: number) {
  for (const ship of ships) steam(ship, contacts[ship.id], dt);
}
/** Move a ship along its track at whatever speed its damage allows. */
export function steam(ship: ShipDamage & { trackTime: number; motion: ShipMotion }, track: Parameters<typeof shipMotion>[0], dt: number) {
  const speed = speedFactor(ship);
  ship.trackTime += dt * speed;
  ship.motion = shipMotion(track, ship.trackTime);
  ship.motion.northMps *= speed;
  ship.motion.eastMps *= speed;
}
export function strikeHeading(id: Contact, start: { northMetres: number; eastMetres: number }, trackTime = 0) {
  const ship = shipMotion(contacts[id], trackTime);
  return Math.atan2(ship.east - start.eastMetres, ship.north - start.northMetres);
}
