export const SIMULATION_STEP_SECONDS = 1 / 120;

export interface FlightControls {
  pitch: number;
  roll: number;
  yaw: number;
  throttle: number;
}

export interface FlightState {
  simulationTime: number;
  position: { x: number; y: number; z: number };
  pitchRadians: number;
  rollRadians: number;
  headingRadians: number;
  throttle: number;
  airspeedKnots: number;
  loadFactor: number;
}

export interface FixedStepResult {
  state: FlightState;
  remainingSeconds: number;
  steps: number;
}

const minAltitude = 4;
const maxAltitude = 150;
const idleSpeedKnots = 105;
const fullPowerSpeedKnots = 410;
const maxPitchRadians = 0.62;
const maxBankRadians = 1.32;

export const neutralControls: FlightControls = Object.freeze({ pitch: 0, roll: 0, yaw: 0, throttle: 0 });

export function createFlightState(): FlightState {
  return {
    simulationTime: 0,
    position: { x: 2, y: 9, z: 5 },
    pitchRadians: 0.03,
    rollRadians: 0.02,
    headingRadians: -0.38,
    throttle: 0.62,
    airspeedKnots: 238,
    loadFactor: 1,
  };
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

function approach(current: number, target: number, responsePerSecond: number, stepSeconds: number): number {
  return current + (target - current) * (1 - Math.exp(-responsePerSecond * stepSeconds));
}

export function stepFlight(previous: FlightState, controls: FlightControls): FlightState {
  const boundedControls: FlightControls = {
    pitch: clamp(controls.pitch, -1, 1),
    roll: clamp(controls.roll, -1, 1),
    yaw: clamp(controls.yaw, -1, 1),
    throttle: clamp(controls.throttle, -1, 1),
  };
  const step = SIMULATION_STEP_SECONDS;
  const throttle = clamp(previous.throttle + boundedControls.throttle * 0.34 * step, 0, 1);
  const pitchRadians = clamp(
    approach(previous.pitchRadians, boundedControls.pitch * maxPitchRadians, 2.4, step),
    -maxPitchRadians,
    maxPitchRadians,
  );
  const rollRadians = clamp(
    approach(previous.rollRadians, boundedControls.roll * maxBankRadians, 2.8, step),
    -maxBankRadians,
    maxBankRadians,
  );
  const headingRadians = previous.headingRadians + (boundedControls.yaw * 0.42 + Math.sin(rollRadians) * 0.29) * step;
  const targetSpeed = idleSpeedKnots + (fullPowerSpeedKnots - idleSpeedKnots) * throttle;
  const airspeedKnots = approach(previous.airspeedKnots, targetSpeed, 0.72, step);
  const speedMetresPerSecond = airspeedKnots * 0.514444;
  const horizontalSpeed = speedMetresPerSecond * Math.cos(pitchRadians) * 0.12;
  const verticalSpeed = speedMetresPerSecond * Math.sin(pitchRadians) * 0.12;
  const position = {
    x: previous.position.x + Math.cos(headingRadians) * horizontalSpeed * step,
    y: clamp(previous.position.y + verticalSpeed * step, minAltitude, maxAltitude),
    z: previous.position.z + Math.sin(headingRadians) * horizontalSpeed * step,
  };
  const loadFactor = 1 + Math.abs(Math.sin(rollRadians)) * 0.75 + Math.abs(boundedControls.pitch) * 0.48;

  return {
    simulationTime: previous.simulationTime + step,
    position,
    pitchRadians,
    rollRadians,
    headingRadians,
    throttle,
    airspeedKnots,
    loadFactor,
  };
}

export function advanceFixedStep(
  state: FlightState,
  controls: FlightControls,
  remainingSeconds: number,
  frameSeconds: number,
): FixedStepResult {
  let accumulator = remainingSeconds + Math.min(Math.max(frameSeconds, 0), 0.25);
  let nextState = state;
  let steps = 0;

  while (accumulator >= SIMULATION_STEP_SECONDS) {
    nextState = stepFlight(nextState, controls);
    accumulator -= SIMULATION_STEP_SECONDS;
    steps += 1;
  }

  return { state: nextState, remainingSeconds: accumulator, steps };
}
