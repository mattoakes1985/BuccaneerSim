import { offset, runwayStart, type Airfield } from "./airfieldGeometry.ts";
import { createCarrierFlight, createFlightState, createFinalFlight, type FlightState } from "./simulation.ts";
import type { Start } from "./missions.ts";

const slope = Math.tan(Math.PI / 60);
const touchdown = 300; // game aiming point past the threshold
const height = (range: number) => 2.58 + range * slope;

export function startMoray(
  start: Start,
  field: Airfield,
  air: { northMetres: number; eastMetres: number; headingRadians: number },
): FlightState {
  if (start === "deck" || start === "approach") return createCarrierFlight(start);
  const runway = field.runways[0];
  let flight: FlightState;
  if (start === "lossie-final") {
    const range = 3200;
    const [eastMetres, northMetres] = offset(
      runway.centre,
      runway.heading,
      -runway.length / 2 + runway.displaced[0] + touchdown - range,
    );
    flight = createFinalFlight(
      {
        eastMetres,
        northMetres,
        headingRadians: runway.heading,
        altitudeMetres: field.elevation + height(range),
        speedMps: 68,
        descent: Math.atan(slope),
      },
      field.elevation,
    );
  } else
    flight =
      start === "runway"
        ? createFlightState("runway", field.elevation, runwayStart(runway))
        : createFlightState("airborne", 0, { ...air, altitudeMetres: 304.8 });
  // All Moray starts share the moving deck contact, hook and wire solver.
  return { ...flight, carrier: { phase: "flying", hook: false, hookPosition: 0, elapsed: 0 } };
}

export function runwayApproach(state: FlightState, field: Airfield) {
  const r = field.runways[0];
  const east = state.positionNed.y - r.centre[0],
    north = state.positionNed.x - r.centre[1];
  const right = east * Math.cos(r.heading) - north * Math.sin(r.heading);
  const along = east * Math.sin(r.heading) + north * Math.cos(r.heading);
  const range = -r.length / 2 + r.displaced[0] + touchdown - along;
  const onRunway = state.onGround && Math.abs(right) <= r.width / 2 && Math.abs(along) <= r.length / 2;
  const final =
    !state.onGround &&
    range > 0 &&
    range < 6000 &&
    Math.abs(right) < 60 + range * 0.24 &&
    Math.cos(state.headingRadians - r.heading) > 0.75;
  return { range, right, final, onRunway, error: state.altitudeMeters - field.elevation - height(range) };
}
