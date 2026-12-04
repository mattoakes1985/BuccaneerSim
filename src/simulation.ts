export const SIMULATION_STEP_SECONDS = 1 / 120;

export interface FlightControls { pitch: number; roll: number; yaw: number; throttle: number; }
export interface Vec3 { x: number; y: number; z: number; }
export interface FlightState {
  simulationTime: number;
  position: Vec3;
  velocity: Vec3;
  pitchRadians: number;
  rollRadians: number;
  headingRadians: number;
  pitchRateRadiansPerSecond: number;
  rollRateRadiansPerSecond: number;
  throttle: number;
  airspeedKnots: number;
  loadFactor: number;
  angleOfAttackRadians: number;
  verticalSpeedMps: number;
  onGround: boolean;
}
export interface FixedStepResult { state: FlightState; remainingSeconds: number; steps: number; }

// Deliberately a readable flight box, not a claim about the historic aircraft.
const massKg = 11_500;
const wingAreaSquareMetres = 46;
const airDensity = 1.225;
const gravity = 9.81;
const maxThrustNewtons = 96_000;
const gearHeightMetres = 2.5;
const maxPitchRadians = 0.55;
const maxBankRadians = 1.22;
const maxPitchRate = 0.48;
const maxRollRate = 1.08;
const trimPitchRadians = 0.022;

export const neutralControls: FlightControls = Object.freeze({ pitch: 0, roll: 0, yaw: 0, throttle: 0 });

const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const scale = (value: Vec3, amount: number): Vec3 => ({ x: value.x * amount, y: value.y * amount, z: value.z * amount });
const length = (value: Vec3): number => Math.hypot(value.x, value.y, value.z);
const clamp = (value: number, minimum: number, maximum: number): number => Math.max(minimum, Math.min(maximum, value));
const normalize = (value: Vec3): Vec3 => {
  const magnitude = length(value);
  return magnitude > 0.0001 ? scale(value, 1 / magnitude) : { x: 0, y: 0, z: 1 };
};
const cross = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const approach = (current: number, target: number, responsePerSecond: number, seconds: number): number => current + (target - current) * (1 - Math.exp(-responsePerSecond * seconds));

function axes(pitchRadians: number, headingRadians: number, rollRadians: number): { forward: Vec3; right: Vec3; lift: Vec3 } {
  const forward = normalize({ x: Math.sin(headingRadians) * Math.cos(pitchRadians), y: Math.sin(pitchRadians), z: Math.cos(headingRadians) * Math.cos(pitchRadians) });
  const right = normalize({ x: Math.cos(headingRadians), y: 0, z: -Math.sin(headingRadians) });
  const up = normalize(cross(forward, right));
  // Positive roll banks right and tilts lift towards the right-hand turn.
  const lift = normalize(add(scale(up, Math.cos(rollRadians)), scale(right, Math.sin(rollRadians))));
  return { forward, right, lift };
}

export function createFlightState(): FlightState {
  return {
    simulationTime: 0,
    position: { x: 0, y: 145, z: -530 },
    velocity: { x: 0, y: 0, z: 118 },
    pitchRadians: 0.022,
    rollRadians: 0,
    headingRadians: 0,
    pitchRateRadiansPerSecond: 0,
    rollRateRadiansPerSecond: 0,
    throttle: 0.46,
    airspeedKnots: 229,
    loadFactor: 1,
    angleOfAttackRadians: 0.022,
    verticalSpeedMps: 0,
    onGround: false,
  };
}

export function stepFlight(previous: FlightState, controls: FlightControls): FlightState {
  const bounded = {
    pitch: clamp(controls.pitch, -1, 1), roll: clamp(controls.roll, -1, 1),
    yaw: clamp(controls.yaw, -1, 1), throttle: clamp(controls.throttle, -1, 1),
  };
  const step = SIMULATION_STEP_SECONDS;
  const speed = Math.max(length(previous.velocity), 1);
  const throttle = clamp(previous.throttle + bounded.throttle * 0.32 * step, 0, 1);

  // Keyboard inputs command a temporary attitude. Releasing a key returns towards trim,
  // so a brief tap does not leave a new player in an unrecoverable climb or bank.
  const targetPitch = trimPitchRadians + bounded.pitch * 0.20;
  const targetRoll = bounded.roll * 0.68;
  const pitchRate = clamp(
    approach(previous.pitchRateRadiansPerSecond, (targetPitch - previous.pitchRadians) * 4.2, 7.5, step),
    -maxPitchRate, maxPitchRate,
  );
  const rollRate = clamp(
    approach(previous.rollRateRadiansPerSecond, (targetRoll - previous.rollRadians) * 5.0, 8.0, step),
    -maxRollRate, maxRollRate,
  );
  const pitchRadians = clamp(previous.pitchRadians + pitchRate * step, -maxPitchRadians, maxPitchRadians);
  const rollRadians = clamp(previous.rollRadians + rollRate * step, -maxBankRadians, maxBankRadians);
  const coordinatedTurn = Math.tan(rollRadians) * gravity / Math.max(speed, 48);
  const headingRadians = previous.headingRadians + (coordinatedTurn + bounded.yaw * 0.12) * step;
  const body = axes(pitchRadians, headingRadians, rollRadians);

  const flightPathRadians = Math.asin(clamp(previous.velocity.y / speed, -0.9, 0.9));
  const angleOfAttackRadians = clamp(pitchRadians - flightPathRadians, -0.12, 0.28);
  const dynamicPressure = 0.5 * airDensity * speed * speed;
  const liftCoefficient = clamp(0.17 + angleOfAttackRadians * 4.25, -0.2, 1.22);
  const dragCoefficient = 0.05 + 0.055 * liftCoefficient * liftCoefficient;
  const liftNewtons = speed < 28 ? 0 : dynamicPressure * wingAreaSquareMetres * liftCoefficient;
  const dragNewtons = dynamicPressure * wingAreaSquareMetres * dragCoefficient;
  const thrustNewtons = throttle * maxThrustNewtons * clamp(1.08 - speed / 520, 0.48, 1.08);
  const force = add(
    add(scale(body.forward, thrustNewtons), scale(body.lift, liftNewtons)),
    add(scale(normalize(previous.velocity), -dragNewtons), { x: 0, y: -massKg * gravity, z: 0 }),
  );
  let velocity = add(previous.velocity, scale(force, step / massKg));
  let position = add(previous.position, scale(velocity, step));
  let onGround = false;

  if (position.y <= gearHeightMetres) {
    position = { ...position, y: gearHeightMetres };
    const horizontalVelocity = { x: velocity.x, y: 0, z: velocity.z };
    const canLiftOff = liftNewtons > massKg * gravity * 1.04 && length(horizontalVelocity) > 62;
    if (canLiftOff) velocity = { ...velocity, y: Math.max(velocity.y, 0.6) };
    else {
      onGround = true;
      velocity = scale(horizontalVelocity, Math.max(0, 1 - step * (0.42 + (1 - throttle) * 0.36)));
    }
  }

  return {
    simulationTime: previous.simulationTime + step, position, velocity, pitchRadians, rollRadians, headingRadians,
    pitchRateRadiansPerSecond: pitchRate, rollRateRadiansPerSecond: rollRate, throttle,
    airspeedKnots: length(velocity) * 1.94384,
    loadFactor: liftNewtons / (massKg * gravity), angleOfAttackRadians, verticalSpeedMps: velocity.y, onGround,
  };
}

export function advanceFixedStep(state: FlightState, controls: FlightControls, remainingSeconds: number, frameSeconds: number): FixedStepResult {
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
