import { stepDamage, undamaged, type ShipDamage } from "./shipDamage.ts";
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
/** The hulk used as a target in exercises. */
export const HULK = "hulk";
/** The mark on Tain range. */
export const RANGE_TARGET = "tain-range";
/** Ark Royal, when she is attacked in an exercise. Bombs for her are always simulated. */
export const ARK_DRILL = "ark-drill";
export type ExerciseTarget = typeof HULK | typeof RANGE_TARGET | typeof ARK_DRILL;
export type StrikeId = Contact | typeof CRUISER_TARGET | ExerciseTarget;
const otherNames = { [CRUISER_TARGET]: "Cruiser", [HULK]: "Exercise target", [RANGE_TARGET]: "Range target", [ARK_DRILL]: "Ark Royal" };
export const isExerciseTarget = (id: string | undefined): id is ExerciseTarget => id === HULK || id === RANGE_TARGET || id === ARK_DRILL;
export const strikeName = (id: StrikeId) => id === CRUISER_TARGET || isExerciseTarget(id) ? otherNames[id] : contacts[id].name;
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

// Integrate time along each track independently so speed changes never teleport a hull.
export function createPatrol() {
  return contactIds.map(id => ({
    id, trackTime: 0, motion: shipMotion(contacts[id], 0),
    ...undamaged(),
  }));
}
export type PatrolShip = ReturnType<typeof createPatrol>[number];
export function advancePatrol(ships: PatrolShip[], dt: number, now = 0) {
  for (const ship of ships) steam(ship, contacts[ship.id], dt, now);
}
/** Move a ship along its track at whatever speed its damage allows. */
export function steam(ship: ShipDamage & { id: string; trackTime: number; motion: ShipMotion }, track: Parameters<typeof shipMotion>[0], dt: number, now = 0) {
  stepDamage(ship, dt, now);
  const speed = ship.way;
  ship.trackTime += dt * speed;
  ship.motion = shipMotion(track, ship.trackTime);
  ship.motion.northMps *= speed;
  ship.motion.eastMps *= speed;
}
export function strikeHeading(id: Contact, start: { northMetres: number; eastMetres: number }, trackTime = 0) {
  const ship = shipMotion(contacts[id], trackTime);
  return Math.atan2(ship.east - start.eastMetres, ship.north - start.northMetres);
}
