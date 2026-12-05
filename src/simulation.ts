/**
 * Deterministic, original six-degree-of-freedom handling prototype.
 *
 * The state is expressed in a local North/East/Down (NED) frame and body axes
 * are forward/right/down. Coefficients below are deliberately labelled as a
 * naval-strike *prototype*: they are not a claim about the historic Buccaneer.
 * They exist so controls act on surfaces, forces and moments—not attitudes.
 */
export const SIMULATION_STEP_SECONDS = 1 / 120;

export interface FlightControls {
  /** Positive is stick aft / pitch up. */
  pitch: number;
  /** Positive is stick right / right wing down. */
  roll: number;
  /** Positive is right rudder. */
  yaw: number;
  /** A persistent throttle-command rate, rather than an absolute throttle. */
  throttle: number;
  /** Optional wheel brake command for later keyboard/gamepad profiles. */
  brakes?: number;
  /** Persistent nose-up/nose-down trim-rate command. */
  pitchTrim?: number;
}

export interface Vec3 { x: number; y: number; z: number; }
export interface Orientation { x: number; y: number; z: number; w: number; }

export interface FlightState {
  simulationTime: number;
  /** Authoritative local position: north, east, down in metres. */
  positionNed: Vec3;
  /** Authoritative local velocity: north, east, down in metres/second. */
  velocityNed: Vec3;
  /** Unit quaternion rotating body vectors into NED vectors. */
  orientation: Orientation;
  /** Body angular velocity p/q/r in radians per second. */
  angularVelocityBody: Vec3;
  /** Normalised surface positions. A released key centres these—not the aeroplane. */
  elevator: number;
  aileron: number;
  rudder: number;
  /** Persistent neutral-elevator offset, in normalised surface-command units. */
  pitchTrim: number;
  /** Latched pilot lever position and lagged engine response. */
  throttle: number;
  engineSpool: number;
  /** True airspeed through the still-air flight model. */
  airspeedKnots: number;
  /** Ideal subsonic pitot/calibrated speed; IAS without instrument or position error. */
  indicatedAirspeedKnots: number;
  /** Altitude above the local NED datum; retained for FDM calculations and diagnostics. */
  altitudeMeters: number;
  /** Height of the aircraft CG above the active collision surface. */
  heightAboveGroundMeters: number;
  loadFactor: number;
  angleOfAttackRadians: number;
  sideslipRadians: number;
  pitchRadians: number;
  rollRadians: number;
  headingRadians: number;
  verticalSpeedMps: number;
  onGround: boolean;
}

export interface FixedStepResult { state: FlightState; remainingSeconds: number; steps: number; }

export interface FlightEnvironment {
  /** Ground elevation in metres above the local NED origin. Defaults to sea level. */
  groundHeightMetres?: (northMetres: number, eastMetres: number) => number;
}

export interface FlightPresentation {
  /** Babylon/world coordinates: east, up, north. */
  position: Vec3;
  forward: Vec3;
  right: Vec3;
  up: Vec3;
}

export type FlightStart = "airborne" | "runway";

export const neutralControls: FlightControls = Object.freeze({ pitch: 0, roll: 0, yaw: 0, throttle: 0, brakes: 0, pitchTrim: 0 });
export const flatFlightEnvironment: FlightEnvironment = Object.freeze({ groundHeightMetres: () => 0 });

const massKg = 11_500;
const gravity = 9.80665;
const wingAreaSquareMetres = 46;
const wingSpanMetres = 13.4;
const meanChordMetres = 3.65;
const inertiaKgM2 = { x: 72_000, y: 190_000, z: 225_000 };
const maxThrustNewtons = 96_000;
const throttleRatePerSecond = 0.38;
const pitchTrimRatePerSecond = 0.18;
const seaLevelDensityKgM3 = 1.225;
const seaLevelPressurePascals = 101_325;
const seaLevelTemperatureKelvin = 288.15;
const specificGasConstant = 287.05;
const heatCapacityRatio = 1.4;
const referenceWeightNewtons = massKg * gravity;

const gearContacts = [
  { x: 4.8, y: 0, z: 2.35 },
  { x: -1.7, y: -2.15, z: 2.48 },
  { x: -1.7, y: 2.15, z: 2.48 },
];

const liftCurve: ReadonlyArray<readonly [degrees: number, coefficient: number]> = [
  [-24, -1.02], [-16, -0.68], [-10, -0.28], [-5, 0.04], [0, 0.31], [5, 0.61],
  [10, 0.95], [14, 1.20], [17, 1.31], [20, 1.22], [25, 0.90], [32, 0.55], [40, 0.22],
];

const zero = (): Vec3 => ({ x: 0, y: 0, z: 0 });
const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const scale = (value: Vec3, amount: number): Vec3 => ({ x: value.x * amount, y: value.y * amount, z: value.z * amount });
const cross = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const length = (value: Vec3): number => Math.hypot(value.x, value.y, value.z);
const clamp = (value: number, minimum: number, maximum: number): number => Math.max(minimum, Math.min(maximum, value));
const radians = (degrees: number): number => degrees * Math.PI / 180;
const normalize = (value: Vec3): Vec3 => {
  const magnitude = length(value);
  return magnitude > 1e-8 ? scale(value, 1 / magnitude) : { x: 1, y: 0, z: 0 };
};
const approach = (current: number, target: number, responsePerSecond: number, seconds: number): number =>
  current + (target - current) * (1 - Math.exp(-responsePerSecond * seconds));
const wrapPi = (value: number): number => {
  let result = value;
  while (result > Math.PI) result -= Math.PI * 2;
  while (result <= -Math.PI) result += Math.PI * 2;
  return result;
};

const identityOrientation = (): Orientation => ({ x: 0, y: 0, z: 0, w: 1 });
const conjugate = (orientation: Orientation): Orientation => ({ x: -orientation.x, y: -orientation.y, z: -orientation.z, w: orientation.w });
const multiplyOrientation = (a: Orientation, b: Orientation): Orientation => ({
  x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
  y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
  z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
});
const normalizeOrientation = (orientation: Orientation): Orientation => {
  const magnitude = Math.hypot(orientation.x, orientation.y, orientation.z, orientation.w);
  return magnitude > 1e-8
    ? { x: orientation.x / magnitude, y: orientation.y / magnitude, z: orientation.z / magnitude, w: orientation.w / magnitude }
    : identityOrientation();
};
const rotate = (orientation: Orientation, value: Vec3): Vec3 => {
  const axis = { x: orientation.x, y: orientation.y, z: orientation.z };
  const twiceCross = scale(cross(axis, value), 2);
  return add(value, add(scale(twiceCross, orientation.w), cross(axis, twiceCross)));
};
const rotateInverse = (orientation: Orientation, value: Vec3): Vec3 => rotate(conjugate(orientation), value);
const integrateOrientation = (orientation: Orientation, angularVelocityBody: Vec3, seconds: number): Orientation => {
  const derivative = multiplyOrientation(orientation, { ...angularVelocityBody, w: 0 });
  return normalizeOrientation({
    x: orientation.x + derivative.x * seconds * 0.5,
    y: orientation.y + derivative.y * seconds * 0.5,
    z: orientation.z + derivative.z * seconds * 0.5,
    w: orientation.w + derivative.w * seconds * 0.5,
  });
};

function interpolateCurve(curve: ReadonlyArray<readonly [number, number]>, input: number): number {
  if (input <= curve[0][0]) return curve[0][1];
  for (let index = 1; index < curve.length; index += 1) {
    const [rightInput, rightValue] = curve[index];
    const [leftInput, leftValue] = curve[index - 1];
    if (input <= rightInput) {
      const amount = (input - leftInput) / (rightInput - leftInput);
      return leftValue + (rightValue - leftValue) * amount;
    }
  }
  return curve[curve.length - 1][1];
}

function airDensity(altitudeMeters: number): number {
  return clamp(seaLevelDensityKgM3 * Math.exp(-Math.max(-600, altitudeMeters) / 8_500), 0.34, 1.36);
}

function idealIndicatedSpeedKnots(trueSpeedMps: number, altitudeMeters: number): number {
  // Convert ideal subsonic pitot impact pressure back to its sea-level speed.
  // This is CAS/ideal IAS, not a model of instrument or position error.
  const temperature = seaLevelTemperatureKelvin - 0.0065 * clamp(altitudeMeters, 0, 11_000);
  const staticPressure = airDensity(altitudeMeters) * specificGasConstant * temperature;
  const soundSpeed = Math.sqrt(heatCapacityRatio * specificGasConstant * temperature);
  const mach = trueSpeedMps / soundSpeed;
  const impactPressure = staticPressure * (Math.pow(1 + 0.2 * mach * mach, 3.5) - 1);
  const indicatedSpeedMps = Math.sqrt(5 * (seaLevelTemperatureKelvin * heatCapacityRatio * specificGasConstant)
    * (Math.pow(impactPressure / seaLevelPressurePascals + 1, 2 / 7) - 1));
  return indicatedSpeedMps * 1.943844;
}

function attitude(orientation: Orientation): Pick<FlightState, "pitchRadians" | "rollRadians" | "headingRadians"> {
  const forward = rotate(orientation, { x: 1, y: 0, z: 0 });
  const right = rotate(orientation, { x: 0, y: 1, z: 0 });
  const down = rotate(orientation, { x: 0, y: 0, z: 1 });
  return {
    headingRadians: wrapPi(Math.atan2(forward.y, forward.x)),
    pitchRadians: Math.atan2(-forward.z, Math.hypot(forward.x, forward.y)),
    rollRadians: Math.atan2(right.z, down.z),
  };
}

function boundedControls(controls: FlightControls): Required<FlightControls> {
  return {
    pitch: clamp(controls.pitch, -1, 1),
    roll: clamp(controls.roll, -1, 1),
    yaw: clamp(controls.yaw, -1, 1),
    throttle: clamp(controls.throttle, -1, 1),
    brakes: clamp(controls.brakes ?? 0, 0, 1),
    pitchTrim: clamp(controls.pitchTrim ?? 0, -1, 1),
  };
}

function aerodynamicModel(
  velocityBody: Vec3,
  angularVelocityBody: Vec3,
  elevator: number,
  aileron: number,
  rudder: number,
  altitudeMeters: number,
): { forceBody: Vec3; momentBody: Vec3; angleOfAttackRadians: number; sideslipRadians: number; liftNewtons: number } {
  const speed = Math.max(length(velocityBody), 0.5);
  const alpha = clamp(Math.atan2(velocityBody.z, Math.max(velocityBody.x, 0.25)), radians(-28), radians(42));
  const beta = clamp(Math.asin(clamp(velocityBody.y / speed, -0.95, 0.95)), radians(-35), radians(35));
  const dynamicPressure = 0.5 * airDensity(altitudeMeters) * speed * speed;
  const qS = dynamicPressure * wingAreaSquareMetres;
  const pHat = angularVelocityBody.x * wingSpanMetres / (2 * Math.max(speed, 28));
  const qHat = angularVelocityBody.y * meanChordMetres / (2 * Math.max(speed, 28));
  const rHat = angularVelocityBody.z * wingSpanMetres / (2 * Math.max(speed, 28));

  const baseLiftCoefficient = interpolateCurve(liftCurve, alpha * 180 / Math.PI);
  // Elevator primarily changes pitch moment. Wing lift follows the resulting
  // angle of attack; injecting a large elevator term directly into lift made a
  // short key tap produce an immediate, unearned multi-G acceleration.
  const liftCoefficient = clamp(baseLiftCoefficient + qHat * 1.2, -1.15, 1.48);
  const dragCoefficient = 0.042 + 0.082 * liftCoefficient * liftCoefficient + 0.42 * beta * beta + 0.012 * Math.abs(elevator);
  const sideCoefficient = -0.56 * beta - 0.25 * rHat + 0.06 * rudder;
  const liftNewtons = qS * liftCoefficient;
  const dragNewtons = qS * dragCoefficient;
  const dragForce = scale(normalize(velocityBody), -dragNewtons);
  const forceBody = add(dragForce, { x: 0, y: qS * sideCoefficient, z: -liftNewtons });

  // The rate terms are intentionally strong enough to give an unassisted digital-control
  // player a damped airframe rather than an accumulating arcade roll.
  // Digital keys are binary, so their relative authority matters as much as the
  // raw-control contract.  These prototype terms deliberately make a brief
  // elevator pulse recoverable, give aileron enough bank authority to be the
  // primary turn input, and keep rudder useful for alignment rather than turns.
  const rollCoefficient = -0.032 * beta - 2.2 * pHat + 0.08 * rHat + 0.045 * aileron + 0.0015 * rudder;
  const pitchCoefficient = -0.78 * alpha - 18.0 * qHat + 0.20 * elevator;
  const yawCoefficient = 0.13 * beta - 0.035 * pHat - 1.05 * rHat - 0.004 * aileron + 0.022 * rudder;
  const momentBody = {
    x: qS * wingSpanMetres * rollCoefficient,
    y: qS * meanChordMetres * pitchCoefficient,
    z: qS * wingSpanMetres * yawCoefficient,
  };
  return { forceBody, momentBody, angleOfAttackRadians: alpha, sideslipRadians: beta, liftNewtons };
}

function engineThrust(engineSpool: number, altitudeMeters: number, speedMps: number): number {
  const densityFactor = clamp(airDensity(altitudeMeters) / seaLevelDensityKgM3, 0.48, 1.05);
  const speedFactor = clamp(1.06 - speedMps / 730, 0.58, 1.06);
  return maxThrustNewtons * (0.035 + 0.965 * engineSpool) * densityFactor * speedFactor;
}

function groundReaction(
  state: FlightState,
  controls: Required<FlightControls>,
  environment: FlightEnvironment,
): { forceBody: Vec3; momentBody: Vec3; onGround: boolean } {
  const groundHeight = environment.groundHeightMetres ?? flatFlightEnvironment.groundHeightMetres!;
  let forceBody = zero();
  let momentBody = zero();
  let onGround = false;

  for (const contact of gearContacts) {
    const contactNed = add(state.positionNed, rotate(state.orientation, contact));
    const groundDown = -groundHeight(contactNed.x, contactNed.y);
    const penetration = contactNed.z - groundDown;
    if (penetration <= 0) continue;
    onGround = true;
    const rotationalVelocityBody = cross(state.angularVelocityBody, contact);
    const contactVelocityNed = add(state.velocityNed, rotate(state.orientation, rotationalVelocityBody));
    const normalNewtons = Math.min(
      referenceWeightNewtons * 7,
      650_000 * penetration + 72_000 * Math.max(0, contactVelocityNed.z),
    );
    const tangentialVelocity = { x: contactVelocityNed.x, y: contactVelocityNed.y, z: 0 };
    // Rolling resistance is intentionally tiny without brakes. Earlier versions used a
    // tyre-force placeholder that made a runway take-off physically impossible.
    const requestedFriction = scale(tangentialVelocity, -(115 + controls.brakes * 36_000));
    // Positional contact correction leaves a resting wheel at virtually zero penetration.
    // Retain its static normal load only for friction; do not inject vertical force that
    // would stop lift-off once the aerodynamics can support the aircraft.
    const frictionNormal = Math.max(normalNewtons, state.onGround ? referenceWeightNewtons / gearContacts.length : 0);
    const maximumFriction = frictionNormal * (controls.brakes > 0 ? 0.85 : 0.025);
    const frictionMagnitude = length(requestedFriction);
    const friction = frictionMagnitude > maximumFriction
      ? scale(requestedFriction, maximumFriction / frictionMagnitude)
      : requestedFriction;
    const contactForceNed = { x: friction.x, y: friction.y, z: -normalNewtons };
    const contactForceBody = rotateInverse(state.orientation, contactForceNed);
    forceBody = add(forceBody, contactForceBody);
    momentBody = add(momentBody, cross(contact, contactForceBody));
  }
  return { forceBody, momentBody, onGround };
}

function resolveGroundPenetration(state: FlightState, environment: FlightEnvironment): { positionNed: Vec3; velocityNed: Vec3; onGround: boolean } {
  const groundHeight = environment.groundHeightMetres ?? flatFlightEnvironment.groundHeightMetres!;
  let deepestPenetration = 0;
  for (const contact of gearContacts) {
    const point = add(state.positionNed, rotate(state.orientation, contact));
    deepestPenetration = Math.max(deepestPenetration, point.z - -groundHeight(point.x, point.y));
  }
  if (deepestPenetration <= 0) return { positionNed: state.positionNed, velocityNed: state.velocityNed, onGround: state.onGround };
  return {
    positionNed: { ...state.positionNed, z: state.positionNed.z - deepestPenetration },
    velocityNed: { ...state.velocityNed, z: Math.min(state.velocityNed.z, 0) },
    onGround: true,
  };
}

function withTelemetry(
  state: Omit<FlightState, "airspeedKnots" | "indicatedAirspeedKnots" | "altitudeMeters" | "heightAboveGroundMeters" | "loadFactor" | "angleOfAttackRadians" | "sideslipRadians" | "pitchRadians" | "rollRadians" | "headingRadians" | "verticalSpeedMps">,
  aerodynamic?: ReturnType<typeof aerodynamicModel>,
  environment: FlightEnvironment = flatFlightEnvironment,
): FlightState {
  const bodyVelocity = rotateInverse(state.orientation, state.velocityNed);
  const speed = length(bodyVelocity);
  const alpha = aerodynamic?.angleOfAttackRadians ?? Math.atan2(bodyVelocity.z, Math.max(bodyVelocity.x, 0.25));
  const beta = aerodynamic?.sideslipRadians ?? Math.asin(clamp(bodyVelocity.y / Math.max(speed, 0.5), -0.95, 0.95));
  const liftNewtons = aerodynamic?.liftNewtons ?? 0;
  const altitudeMeters = -state.positionNed.z;
  const groundHeight = (environment.groundHeightMetres ?? flatFlightEnvironment.groundHeightMetres!)(state.positionNed.x, state.positionNed.y);
  return {
    ...state,
    airspeedKnots: speed * 1.943844,
    indicatedAirspeedKnots: idealIndicatedSpeedKnots(speed, altitudeMeters),
    altitudeMeters,
    heightAboveGroundMeters: Math.max(0, altitudeMeters - groundHeight),
    loadFactor: liftNewtons / referenceWeightNewtons,
    angleOfAttackRadians: alpha,
    sideslipRadians: beta,
    verticalSpeedMps: -state.velocityNed.z,
    ...attitude(state.orientation),
  };
}

export function createFlightState(start: FlightStart = "airborne", runwayGroundHeightMetres = 0): FlightState {
  const runwayStart = start === "runway";
  return withTelemetry({
    simulationTime: 0,
    positionNed: runwayStart ? { x: -690, y: 0, z: -(runwayGroundHeightMetres + 2.48) } : { x: -530, y: 0, z: -145 },
    velocityNed: runwayStart ? zero() : { x: 118, y: 0, z: 0 },
    orientation: identityOrientation(),
    angularVelocityBody: zero(),
    elevator: 0,
    aileron: 0,
    rudder: 0,
    pitchTrim: 0,
    throttle: runwayStart ? 0 : 0.18,
    engineSpool: runwayStart ? 0 : 0.18,
    onGround: runwayStart,
  }, undefined, runwayStart ? { groundHeightMetres: () => runwayGroundHeightMetres } : flatFlightEnvironment);
}

/** Advances exactly one 120 Hz physics tick. */
export function stepFlight(previous: FlightState, controls: FlightControls, environment: FlightEnvironment = flatFlightEnvironment): FlightState {
  const input = boundedControls(controls);
  const step = SIMULATION_STEP_SECONDS;
  const throttle = clamp(previous.throttle + input.throttle * throttleRatePerSecond * step, 0, 1);
  const engineSpool = approach(previous.engineSpool, throttle, throttle > previous.engineSpool ? 2.25 : 0.82, step);
  const pitchTrim = clamp(previous.pitchTrim + input.pitchTrim * pitchTrimRatePerSecond * step, -0.32, 0.32);
  const elevator = approach(previous.elevator, clamp(input.pitch + pitchTrim, -1, 1), 7.2, step);
  const aileron = approach(previous.aileron, input.roll, 9.0, step);
  const rudder = approach(previous.rudder, input.yaw, 6.4, step);
  const velocityBody = rotateInverse(previous.orientation, previous.velocityNed);
  const aero = aerodynamicModel(velocityBody, previous.angularVelocityBody, elevator, aileron, rudder, -previous.positionNed.z);
  const ground = groundReaction(previous, input, environment);
  const thrust = engineThrust(engineSpool, -previous.positionNed.z, length(velocityBody));
  const forceBody = add(add(aero.forceBody, { x: thrust, y: 0, z: 0 }), ground.forceBody);
  const forceNed = add(rotate(previous.orientation, forceBody), { x: 0, y: 0, z: referenceWeightNewtons });
  const velocityNed = add(previous.velocityNed, scale(forceNed, step / massKg));
  const positionNed = add(previous.positionNed, scale(velocityNed, step));
  const momentBody = add(aero.momentBody, ground.momentBody);
  const angularMomentum = {
    x: inertiaKgM2.x * previous.angularVelocityBody.x,
    y: inertiaKgM2.y * previous.angularVelocityBody.y,
    z: inertiaKgM2.z * previous.angularVelocityBody.z,
  };
  const gyroscopic = cross(previous.angularVelocityBody, angularMomentum);
  const angularAcceleration = {
    x: (momentBody.x - gyroscopic.x) / inertiaKgM2.x,
    y: (momentBody.y - gyroscopic.y) / inertiaKgM2.y,
    z: (momentBody.z - gyroscopic.z) / inertiaKgM2.z,
  };
  const angularVelocityBody = add(previous.angularVelocityBody, scale(angularAcceleration, step));
  const orientation = integrateOrientation(previous.orientation, angularVelocityBody, step);
  const unresolved = {
    simulationTime: previous.simulationTime + step,
    positionNed,
    velocityNed,
    orientation,
    angularVelocityBody,
    elevator,
    aileron,
    rudder,
    pitchTrim,
    throttle,
    engineSpool,
    onGround: ground.onGround,
  };
  const resolved = resolveGroundPenetration(withTelemetry(unresolved, aero, environment), environment);
  return withTelemetry({ ...unresolved, ...resolved }, aerodynamicModel(
    rotateInverse(orientation, resolved.velocityNed), angularVelocityBody, elevator, aileron, rudder, -resolved.positionNed.z,
  ), environment);
}

export function advanceFixedStep(
  state: FlightState,
  controls: FlightControls,
  remainingSeconds: number,
  frameSeconds: number,
  environment: FlightEnvironment = flatFlightEnvironment,
): FixedStepResult {
  let accumulator = remainingSeconds + Math.min(Math.max(frameSeconds, 0), 0.25);
  let nextState = state;
  let steps = 0;
  while (accumulator >= SIMULATION_STEP_SECONDS) {
    nextState = stepFlight(nextState, controls, environment);
    accumulator -= SIMULATION_STEP_SECONDS;
    steps += 1;
  }
  return { state: nextState, remainingSeconds: accumulator, steps };
}

/** Converts authoritative NED state to the Babylon scene's east/up/north coordinates. */
export function flightPresentation(state: FlightState): FlightPresentation {
  const toRender = (value: Vec3): Vec3 => ({ x: value.y, y: -value.z, z: value.x });
  const forward = rotate(state.orientation, { x: 1, y: 0, z: 0 });
  const right = rotate(state.orientation, { x: 0, y: 1, z: 0 });
  const down = rotate(state.orientation, { x: 0, y: 0, z: 1 });
  return {
    position: toRender(state.positionNed),
    forward: toRender(forward),
    right: toRender(right),
    up: scale(toRender(down), -1),
  };
}
