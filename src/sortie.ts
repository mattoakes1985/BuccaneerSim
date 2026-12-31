import { offset, runwayStart, type Airfield, type Point } from "./airfieldGeometry.ts";
import { shortName } from "./landing.ts";
import { aircraftRegistry, approachKnots, DEFAULT_AIRCRAFT_ID, definitionOf, landingFlap } from "./aircraftRegistry.ts";
import type { FlightState } from "./simulation.ts";
import type { Start } from "./missions.ts";
import type { Steer } from "./talkdown.ts";

const slope = Math.tan(Math.PI / 60);
const touchdown = 300; // game aiming point past the threshold
const height = (range: number) => 2.58 + range * slope;

export function startMoray(
  start: Start,
  field: Airfield,
  air: { northMetres: number; eastMetres: number; headingRadians: number },
  airborneAltitude = 304.8,
  simulationTime = 0,
  runway = field.runways[0],
  aircraft = DEFAULT_AIRCRAFT_ID,
): FlightState {
  const { createCarrierFlight, createFlightState, createFinalFlight, definition } = aircraftRegistry.model(aircraft);
  if (start === "deck" || start === "approach") return createCarrierFlight(start, simulationTime);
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
        speedMps: definition.approachKnots ? definition.approachKnots * 0.514444 : 68,
        descent: Math.atan(slope),
      },
      field.elevation,
    );
  } else
    flight =
      start !== "airborne"
        ? createFlightState("runway", field.elevation, runwayStart(runway))
        : createFlightState("airborne", 0, { ...air, altitudeMetres: airborneAltitude });
  // All Moray starts share the moving deck contact, hook and wire solver.
  return { ...flight, simulationTime, carrier: { phase: "flying", hook: false, hookPosition: 0, elapsed: 0 } };
}

/** Guidance to one end of a runway, which faces the way it is landed on. `reach` is how far out final begins, in metres. */
export function runwayApproach(state: FlightState, field: Airfield, r = field.runways[0], reach = 6000) {
  const east = state.positionNed.y - r.centre[0],
    north = state.positionNed.x - r.centre[1];
  const right = east * Math.cos(r.heading) - north * Math.sin(r.heading);
  const along = east * Math.sin(r.heading) + north * Math.cos(r.heading);
  const range = -r.length / 2 + r.displaced[0] + touchdown - along;
  const onRunway = state.onGround && Math.abs(right) <= r.width / 2 && Math.abs(along) <= r.length / 2;
  const inbound = Math.cos(state.headingRadians - r.heading) > 0.75;
  const overStrip = inbound && range <= 0 && along <= r.length / 2 && Math.abs(right) < 100;
  const final = !state.onGround && inbound && range > 0 && range < reach && Math.abs(right) < 60 + range * 0.24;
  const above = state.altitudeMeters - field.elevation - 2.58;
  const error = above - range * slope;
  // Game tolerances around the existing 68 m/s practice start. Keep the same
  // deadbands for the HUD and intercom and avoid chasing the slope in the flare.
  const line = Math.abs(right) <= 8 ? "centre" : right > 0 ? "left" : "right";
  const slopeCue = Math.abs(error) <= 5 ? "level" : error > 0 ? "high" : "low";
  const speed = state.indicatedAirspeedKnots;
  const knots = approachKnots(state);
  const pace = speed > knots + 10 ? "fast" : speed < knots - 8 ? "slow" : "good";
  const unsafe = !state.gearDown || state.gearPosition < 0.98 || speed > knots + 45;
  const goAround =
    !state.onGround &&
    ((final && range < 420 && (unsafe || Math.abs(right) > r.width / 2 + range * 0.05 || Math.abs(error) > 28)) ||
      (overStrip && (unsafe || above > 12 || along > 0 || Math.abs(right) > r.width / 2)));
  const flare = !state.onGround && !goAround && (overStrip || (final && range < 220 && above < 12));
  const remaining = r.length / 2 - along;

  // Aim first for a parallel offset when coming back over the field, then
  // across to the extended centreline. Lead the turn before crossing the line.
  // Runway coordinates use range to the aiming point and right of centre.
  const leg = range < 4600 ? "downwind" : Math.abs(right) > 1100 ? "baseLeg" : "turnIn";
  const legRange = leg === "turnIn" ? 2800 : 5800;
  const legRight = leg === "downwind" ? (right < 0 ? -3600 : 3600) : 0;
  const join = offset(r.centre, r.heading, -r.length / 2 + r.displaced[0] + touchdown - legRange, legRight);
  const bearing = Math.atan2(join[0] - state.positionNed.y, join[1] - state.positionNed.x);
  const nm = Math.hypot(legRange - range, legRight - right) / 1852;
  // A short look-ahead gives a heading to regain the line and gradually
  // straightens the command as the aircraft comes back onto it.
  const correction = Math.atan2(right, Math.min(900, Math.max(250, range)));
  const course = r.heading - Math.max(-0.45, Math.min(0.45, correction));
  const delta = Math.sin(course - state.headingRadians);
  const turn = Math.abs(delta) < 0.025 ? "steady" : delta > 0 ? "right" : "left";
  return {
    place: shortName(field),
    number: r.numbers[0],
    range,
    right,
    final,
    onRunway,
    error,
    line,
    slopeCue,
    pace,
    goAround,
    flare,
    remaining,
    leg,
    join,
    bearing,
    nm,
    course,
    turn,
  } as const;
}

export type RunwayApproach = ReturnType<typeof runwayApproach>;
export const legName = ({ leg, number }: Pick<RunwayApproach, "leg" | "number">) => ({ downwind: "DOWNWIND", baseLeg: "BASE", turnIn: "JOIN " + number })[leg];

/** An aircraft that has been given a runway and is lined up with it, so that others can keep clear. */
export interface LandingRun { centre: Point; heading: number; range: number }
const RUN_METRES = 10_000, RUN_HEIGHT = 900;
export function landingRun(state: FlightState, field: Airfield, r = field.runways[0]): LandingRun | undefined {
  const { range, right } = runwayApproach(state, field, r);
  if (state.onGround || range <= 0 || range > RUN_METRES || Math.abs(right) > 300 + range * 0.3
    || Math.cos(state.headingRadians - r.heading) < 0.75 || state.altitudeMeters > field.elevation + RUN_HEIGHT) return undefined;
  return { centre: r.centre, heading: r.heading, range };
}

export function runwayReadout(state: FlightState, a: RunwayApproach, degrees: (angle: number) => string, talkdown?: Steer | null) {
  const heading = degrees(a.course), knots = approachKnots(state) + " KT", flap = landingFlap(state);
  if (a.onRunway) {
    const rolling = state.indicatedAirspeedKnots > 20 && state.throttle < 0.65;
    return {
      text: rolling ? `RWY ${a.number} · ` + Math.round(a.remaining) + " M LEFT · BRAKE" : `${a.place.toUpperCase()} · RUNWAY ${a.number}`,
      cue: rolling ? "BRAKE" : "RWY " + a.number,
    };
  }
  if (a.goAround) return { text: `RWY ${a.number} · GO AROUND`, cue: "GO AROUND" };
  if (a.flare) return { text: `RWY ${a.number} · EASE BACK · HOLD CENTRE`, cue: "EASE BACK" };
  if (talkdown === null) return { text: "TALKDOWN · NO CONTACT", cue: "NO CONTACT" };
  if (talkdown && (!a.final || !talkdown.descending)) {
    // Level, and flown on the controller's headings.
    const course = degrees(talkdown.heading) + "°", turn = Math.sin(talkdown.heading - state.headingRadians);
    return {
      text: `TALKDOWN ${a.number} · ${Math.abs(turn) < 0.05 ? "" : turn > 0 ? "→ " : "← "}${course}\n${talkdown.heightFt.toLocaleString("en-GB")} FT${a.final ? ` · ${(a.range / 1852).toFixed(1)} NM` : ""}`,
      cue: "TALKDOWN " + course,
    };
  }
  if (!a.final) {
    const turn = degrees(a.bearing) + "°";
    return {
      text:
        legName(a) +
        " · " +
        turn +
        " · " +
        a.nm.toFixed(1) +
        " NM" +
        (a.leg === "downwind" ? "" : `\nJOIN ${a.number} · 1,000 FT · ${knots}`),
      cue: a.number + " " + turn,
    };
  }
  const line =
    a.line === "centre" ? "ON LINE" : Math.round(Math.abs(a.right)) + (a.right > 0 ? " M R OF LINE" : " M L OF LINE");
  const slope =
    a.slopeCue === "level" ? "ON SLOPE" : Math.round(Math.abs(a.error) / 0.3048) + " FT " + a.slopeCue.toUpperCase();
  const action = !state.gearDown
    ? "GEAR"
    : a.pace === "fast"
      ? "FAST"
      : a.pace === "slow"
        ? "SLOW"
        : state.flapSetting < flap.setting
          ? flap.text
          : !state.blow && !definitionOf(state).automaticBlow
            ? "BLOW"
            : "";
  const range = a.range >= 1000 ? (a.range / 1000).toFixed(1) + " KM" : Math.round(a.range) + " M";
  return {
    text:
      a.number +
      " · " +
      range +
      " · " +
      (a.turn === "steady" ? "" : a.turn === "left" ? "← " : "→ ") +
      heading +
      "° · " +
      (action || knots) +
      "\n" +
      line +
      " · " +
      slope,
    cue:
      action ||
      (a.turn !== "steady"
        ? a.turn.toUpperCase() + " " + heading
        : a.slopeCue !== "level"
          ? a.slopeCue.toUpperCase()
          : a.number + " " + range),
  };
}
