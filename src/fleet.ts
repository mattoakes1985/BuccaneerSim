/** Ship movement, kept free of the renderer so it can be tested. Ships steam on circles, so they never leave the sea or turn sharply. */
export type ShipKind = "coaster" | "frigate" | "tanker" | "trawler";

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

export const FLEET: readonly FleetShip[] = [
  { id: "target", kind: "coaster", north0: 4_500, east0: 1_000, heading0: -1.2, speedMps: 6, radiusMetres: 2_500 },
  { id: "coaster-east", kind: "coaster", north0: 6_200, east0: 9_500, heading0: -1.7, speedMps: 5, radiusMetres: 4_000 },
  { id: "coaster-west", kind: "coaster", north0: 7_000, east0: -8_000, heading0: -1.4, speedMps: 5, radiusMetres: 3_000 },
  { id: "frigate", kind: "frigate", north0: 7_500, east0: 4_000, heading0: 3.1, speedMps: 8.5, radiusMetres: 4_500 },
  { id: "tanker", kind: "tanker", north0: 9_000, east0: -2_500, heading0: -1.0, speedMps: 4.5, radiusMetres: 2_500 },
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
