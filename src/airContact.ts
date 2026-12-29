import type { AutonomousAircraft } from "./autonomousAircraft.ts";
export function airContact(own: { north: number; east: number; altitude: number; heading: number }, target: AutonomousAircraft) {
  const dn = target.north - own.north, de = target.east - own.east;
  const angle = Math.atan2(de,dn);
  const degrees = (r: number) => r * 180 / Math.PI;
  const bearing = (degrees(angle)+360)%360;
  const relative = degrees(Math.atan2(Math.sin(angle-own.heading),Math.cos(angle-own.heading)));
  return { bearing, relative, rangeNm: Math.hypot(dn,de)/1852, altitudeFt: target.altitude/0.3048, differenceFt: (target.altitude-own.altitude)/0.3048 };
}
