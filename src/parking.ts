/** After a landing: the way in, and when the aircraft counts as parked. Distances and times are game values. */
import { distanceTo, nearestOn, type Airfield } from "./airfieldGeometry.ts";
import { carrierPose, deckTaxiStatus, overDeck } from "./carrier.ts";
import type { FlightState } from "./simulation.ts";

/** Metres from the edge of a runway to an aircraft that has turned off it. */
const RUNWAY_CLEAR = 15, IDLE = 0.12, STILL = 0.5;

const aboard = (flight: FlightState) => !!flight.carrier && overDeck(carrierPose(flight.simulationTime), flight.positionNed.x, flight.positionNed.y);

/** Standing still at idle, out of the way of anyone landing. */
export function parked(flight: FlightState, fields: readonly Airfield[]): boolean {
  const phase = flight.carrier?.phase;
  if (phase && !["flying", "taxi", "ready"].includes(phase)) return false;
  if (!flight.onGround || flight.throttle > IDLE) return false;
  if (aboard(flight)) { const { speed, clear } = deckTaxiStatus(flight); return clear && speed < STILL; }
  const { x: north, y: east } = flight.positionNed;
  return Math.hypot(flight.velocityNed.x, flight.velocityNed.y) < STILL && !fields.some(f => f.runways.some(r => {
    const e = east - r.centre[0], n = north - r.centre[1], s = Math.sin(r.heading), c = Math.cos(r.heading);
    return Math.abs(e * c - n * s) < r.width / 2 + RUNWAY_CLEAR && Math.abs(e * s + n * c) < r.length / 2;
  }));
}

/** Which way to the nearest apron. It is a straight line, so the taxiways are the player's to choose. */
export function taxiReadout(flight: FlightState, field: Airfield, degrees: (angle: number) => string): { text: string; cue: string } {
  const { x: north, y: east } = flight.positionNed;
  const away = field.aprons.map(points => ({ points, metres: distanceTo(points, east, north) })).sort((a, b) => a.metres - b.metres)[0];
  if (!away || away.metres < 1) return { text: "ON THE APRON · STOP TO PARK", cue: "PARK" };
  const [e, n] = nearestOn(away.points, [east, north]), course = degrees(Math.atan2(e - east, n - north)) + "°";
  return { text: `TAXI IN · APRON ${course} · ${Math.round(away.metres / 10) * 10} M`, cue: "APRON " + course };
}
