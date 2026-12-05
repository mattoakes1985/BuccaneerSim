/**
 * The four AP.4744B-AN (S.2) take-off and approach cases, flown or trimmed in the model.
 * The two reference attitudes are this project's assumptions, not manual figures, and the
 * flap/blow lift increments were calibrated against these same four speeds. A pass is
 * therefore a regression check on calibration, not independent validation.
 */
import { createFlightState, levelTrim, stepFlight } from "../src/simulation.ts";

export const UNSTICK_PITCH_DEGREES = 7.5;
export const APPROACH_AOA_DEGREES = 4.5;
const KNOT = 0.514444;
const neutral = { pitch: 0, roll: 0, yaw: 0, throttle: 0 };
const degrees = radians => radians * 180 / Math.PI;

/** Full power, nosewheel raised 20 kt before the manual speed, then hold the attitude. */
export function takeOff({ massKg, flapSetting, blow, referenceKnots }) {
  let state = createFlightState("runway", 0, { massKg, flapSetting, blow });
  const startNorth = state.positionNed.x;
  for (let tick = 0; tick < 7_200; tick += 1) {
    const rotating = state.indicatedAirspeedKnots > referenceKnots - 20;
    const pitch = rotating
      ? Math.max(-1, Math.min(1, (UNSTICK_PITCH_DEGREES - degrees(state.pitchRadians)) * 0.25 - state.angularVelocityBody.y * 3))
      : 0;
    state = stepFlight(state, { ...neutral, throttle: 1, pitch });
    if (!state.onGround) return { knots: state.indicatedAirspeedKnots, pitchDegrees: degrees(state.pitchRadians), runMetres: state.positionNed.x - startNorth, seconds: state.simulationTime, state };
  }
  return null;
}

/** Speed at which level flight needs the reference approach angle of attack. */
export function approachSpeed({ massKg, flapSetting, blow }) {
  let low = 90;
  let high = 250;
  for (let iteration = 0; iteration < 30; iteration += 1) {
    const knots = (low + high) / 2;
    const trim = levelTrim(knots * KNOT, 5, massKg, { flapSetting, blow, gearDown: true });
    if (degrees(trim.angleOfAttackRadians) > APPROACH_AOA_DEGREES) low = knots;
    else high = knots;
  }
  return (low + high) / 2;
}

export const REFERENCE_CASES = [
  // The manual card does not state D1's flap setting; 30-20-20 is an assumption.
  { id: "D1", label: "Blown take-off, 48,000 lb, 30-20-20 assumed", kind: "takeoff", massKg: 21_772, flapSetting: 2, blow: true, referenceKnots: 142 },
  { id: "D2", label: "Unblown take-off, 46,000 lb, 15-10-10", kind: "takeoff", massKg: 20_865, flapSetting: 1, blow: false, referenceKnots: 160 },
  { id: "A1", label: "Blown approach, 33,000 lb, 30-20-20", kind: "approach", massKg: 14_969, flapSetting: 2, blow: true, referenceKnots: 130 },
  { id: "A2", label: "Unblown approach, 33,000 lb, 45-10-10", kind: "approach", massKg: 14_969, flapSetting: 3, blow: false, referenceKnots: 146 },
];

export const runCase = reference => reference.kind === "takeoff" ? takeOff(reference)?.knots ?? NaN : approachSpeed(reference);
