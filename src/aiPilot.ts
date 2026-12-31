import { modelOf } from "./aircraftRegistry.ts";
import type { FlightControls, FlightState } from "./simulation.ts";

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(value, high));
const radians = (degrees: number) => degrees * Math.PI / 180;

/** Initial game envelope for the cruise-hold controller. */
export function canUseCruisePilot(state: FlightState): boolean {
  const cleanCarrierState = !state.carrier || (state.carrier.phase === "flying" && !state.carrier.hook);
  return !state.onGround && cleanCarrierState && state.gearPosition < 0.05 &&
    state.heightAboveGroundMeters >= 100 && state.airspeedKnots >= 205 &&
    Math.abs(state.rollRadians) <= radians(45) && Math.abs(state.pitchRadians) <= radians(20);
}

export function hasPilotInput(controls: FlightControls): boolean {
  return Math.abs(controls.pitch) > 0.065 || Math.abs(controls.roll) > 0.065 ||
    Math.abs(controls.yaw) > 0.065 || Math.abs(controls.throttle) > 0.12 ||
    Math.abs(controls.pitchTrim ?? 0) > 0.01 || (controls.brakes ?? 0) > 0;
}

/** Capture a cruise condition and return bounded stick and throttle demands.
 * Evaluated against the current aircraft state on every simulation tick. */
export function createCruisePilot(initial: FlightState): (state: FlightState) => FlightControls {
  const heading = initial.headingRadians;
  const altitude = initial.altitudeMeters;
  const speed = initial.airspeedKnots;
  const { levelTrim, dryLever } = modelOf(initial);
  const trim = levelTrim(speed * 1852 / 3600, altitude, initial.massKg, initial);
  return state => {
    const headingError = Math.atan2(Math.sin(heading - state.headingRadians), Math.cos(heading - state.headingRadians));
    const targetBank = clamp(headingError * 1.5, -radians(23), radians(23));
    const targetClimb = clamp((altitude - state.altitudeMeters) * 0.085, -10, 10);
    const targetPitch = trim.angleOfAttackRadians + clamp((targetClimb - state.verticalSpeedMps) * 0.018, -0.16, 0.16);
    const targetThrottle = clamp(trim.throttle + (speed - state.airspeedKnots) * 0.008, 0, dryLever);
    return {
      pitch: clamp(3.4 * (targetPitch - state.pitchRadians) - 0.85 * state.angularVelocityBody.y, -0.48, 0.48),
      roll: clamp(2.1 * (targetBank - state.rollRadians) - 0.63 * state.angularVelocityBody.x, -0.4, 0.4),
      yaw: 0,
      throttle: clamp((targetThrottle - state.throttle) * 2.1, -0.55, 0.55),
    };
  };
}
