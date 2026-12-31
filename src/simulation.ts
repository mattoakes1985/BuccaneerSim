import type { AirframeDamage } from "./airframeDamage.ts";
import type { Lost } from "./crash.ts";
import { buccaneerDefinition } from "./aircraftDefinitions/buccaneer.ts";
import type { AircraftDefinition, Curve } from "./aircraftDefinitions/types.ts";
export { FLAP_SETTINGS, TAKEOFF_MASS_KG, CRUISE_MASS_KG, FUEL_CAPACITY_KG } from "./aircraftDefinitions/buccaneer.ts";
import { ANGLE, CAT_END, CAT_START, CAT_X, DECK, EXIT_SPEED, carrierPose, deckPoint, deckVelocity, localPoint,
  finalApproach, landingPoint, overDeck, recovery, yawRate, type CarrierStart, type CarrierState } from "./carrier.ts";

/**
 * Deterministic six-degree-of-freedom flight model, first made for the Buccaneer S.2B.
 * Other aircraft give their own definition; see docs/phantom.md for the Phantom. The notes below are the Buccaneer's.
 *
 * The state is expressed in a local North/East/Down (NED) frame and body axes
 * are forward/right/down. Provenance of the numbers:
 *  - published: wing area, span, thrust and all-up weights;
 *  - calibrated: flap/blow lift increments, chosen so the four AP.4744B-AN
 *    (S.2) take-off and approach speeds come out right;
 *  - estimated: everything else, including inertias, drag, moments, gear
 *    geometry and stick gearing. None of it is Buccaneer flight-test data.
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

export interface Configuration {
  gearDown: boolean;
  /** Index into FLAP_SETTINGS. */
  flapSetting: number;
  /** Boundary layer control (blown wing). */
  blow: boolean;
  airbrake: boolean;
}

export interface FlightOptions extends Partial<Configuration> {
  massKg?: number;
  speedMps?: number;
  altitudeMetres?: number;
  northMetres?: number;
  eastMetres?: number;
  headingRadians?: number;
  /** World time at the start of the flight. */
  simulationTime?: number;
}

export interface Vec3 { x: number; y: number; z: number; }
export interface Orientation { x: number; y: number; z: number; w: number; }

export interface WheelState {
  compression: number;
  rollingMetres: number;
  steer: number;
}

export interface FlightState extends Configuration {
  carrier?: CarrierState;
  /** Absent while the aircraft is sound. */
  airframe?: AirframeDamage;
  /** Set when the aircraft has crashed. It stays where it is until a new flight. */
  lost?: Lost;
  /** Which aircraft this is, from the registry. Absent for the Buccaneer. */
  aircraft?: string;
  /** Reheat burning, 0 to 1, for aircraft that have it. */
  reheat?: number;
  /** Seconds the lever has been pushed against the reheat stop. */
  detent?: number;
  simulationTime: number;
  massKg: number;
  /** Usable fuel, included in massKg. */
  fuelKg: number;
  /** Actual positions, which lag the selections. Gear and airbrake are 0..1. */
  gearPosition: number;
  /** Ground contact telemetry in nose, port, starboard order. */
  wheels: WheelState[];
  flapPosition: number;
  airbrakePosition: number;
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
  /** Airspeed at spawn or lift-off. Moving the stick or trim must not shift this reference. */
  trimReferenceMps: number;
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
  /** Where there is open sea rather than ground. Without it, everywhere is ground. */
  isSea?: (northMetres: number, eastMetres: number) => boolean;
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

/** Create once per aircraft definition, not per frame. Keep states with their originating model. */
export function createFlightModel(definition: AircraftDefinition) {
  const { FLAP_SETTINGS, wingAreaSquareMetres, wingSpanMetres, meanChordMetres, maxThrustNewtons, TAKEOFF_MASS_KG, CRUISE_MASS_KG, FUEL_CAPACITY_KG, ZERO_FUEL_MASS_KG, fuelKgPerNewtonSecond, inertiaAtTakeoffKgM2, throttleRatePerSecond, pitchTrimRatePerSecond, trimLimits, pitchStiffness, elevatorPower, maximumStickGearing, gearingExponent, aileronPower, gearStaticDeflection, gearHeight, mainGearX, gearContacts, bellyContacts, gearStiffness, gearDamping, maximumGearTravel, rollingResistance, brakingGrip, tyreSideGrip, maximumSteeringRadians, steeringWashoutMps, liftCurve } = definition;
  const { reheat, drag, lateral, thrustLapse, gearingReferenceMps = 90, standardAtmosphere = false } = definition;
  /** Lever position for full dry power. */
  const dryLever = reheat?.detent ?? 1;
  const identity = definition.id === buccaneerDefinition.id ? {} : { aircraft: definition.id };
  const gravity = 9.80665;
  const seaLevelDensityKgM3 = 1.225;
  const seaLevelPressurePascals = 101_325;
  const seaLevelTemperatureKelvin = 288.15;
  const specificGasConstant = 287.05;
  const heatCapacityRatio = 1.4;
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
    if (standardAtmosphere) return altitudeMeters < 11_000 ? seaLevelDensityKgM3 * (1 - 2.25577e-5 * altitudeMeters) ** 4.2559 : 0.3639 * Math.exp((11_000 - altitudeMeters) / 6_341.6);
    return clamp(seaLevelDensityKgM3 * Math.exp(-Math.max(-600, altitudeMeters) / 8_500), 0.34, 1.36);
  }

  function idealIndicatedSpeedKnots(trueSpeedMps: number, altitudeMeters: number): number {
    // Convert ideal subsonic pitot impact pressure back to its sea-level speed.
    // This is CAS/ideal IAS, not a model of instrument or position error.
    const temperature = seaLevelTemperatureKelvin - 0.0065 * clamp(altitudeMeters, 0, 11_000);
    const staticPressure = airDensity(altitudeMeters) * specificGasConstant * temperature;
    const soundSpeed = Math.sqrt(heatCapacityRatio * specificGasConstant * temperature);
    const mach = trueSpeedMps / soundSpeed;
    const impactPressure = staticPressure * (standardAtmosphere && mach > 1
      ? Math.pow(1.2 * mach * mach, 3.5) * Math.pow(6 / (7 * mach * mach - 1), 2.5) - 1 // Rayleigh, behind the shock
      : Math.pow(1 + 0.2 * mach * mach, 3.5) - 1);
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

  interface AeroConfiguration { flaps: number; liftIncrement: number; dragIncrement: number; pitchMoment: number; }

  function aeroConfiguration(state: Pick<FlightState, "flapPosition" | "blow" | "gearPosition" | "airbrakePosition">): AeroConfiguration {
    const lower = FLAP_SETTINGS[Math.floor(state.flapPosition)];
    const upper = FLAP_SETTINGS[Math.ceil(state.flapPosition)];
    const amount = state.flapPosition - Math.floor(state.flapPosition);
    const mix = (pick: (setting: typeof FLAP_SETTINGS[number]) => number): number => pick(lower) + (pick(upper) - pick(lower)) * amount;
    return {
      flaps: Math.min(1, state.flapPosition),
      liftIncrement: mix(setting => setting.lift + (state.blow ? setting.blowLift : 0)),
      dragIncrement: mix(setting => setting.drag) + 0.025 * state.gearPosition + 0.075 * state.airbrakePosition,
      pitchMoment: mix(setting => setting.pitchMoment),
    };
  }

  const soundSpeedAt = (altitudeMeters: number): number =>
    Math.sqrt(heatCapacityRatio * specificGasConstant * (seaLevelTemperatureKelvin - 0.0065 * clamp(altitudeMeters, 0, 11_000)));

  // Approximate the FAA Airplane Flying Handbook ch. 6 induced-drag reductions
  // (50% at 0.1 span, 25% at 0.25 span, negligible at one span). The curve
  // between these points and the wing-height proxy are simulation estimates.
  function groundEffectRelief(heightMetres: number): number {
    const h = clamp(heightMetres / wingSpanMetres, 0, 1);
    return (1 - h) / (1 + 8 * h);
  }

  function liftAndDrag(alpha: number, qHat: number, configuration: AeroConfiguration, mach: number, relief = 0): { lift: number; drag: number } {
    const inducedFactor = drag ? interpolateCurve(drag.induced, mach) : 0.11;
    const liftAt = (angle: number) => clamp(interpolateCurve(liftCurve, angle * 180 / Math.PI) + configuration.liftIncrement + qHat * 1.2, -1.15, 2.0);
    const freeLift = liftAt(alpha);
    // Less downwash increases effective incidence. Re-use the existing lift
    // curve including its stall, and reduce only the induced part of drag.
    // The existing flap lift already includes take-off calibration. Only part
    // of the ideal downwash correction is added (estimated from D1 and D2).
    const incidenceGain = 0.45;
    const lift = relief > 0 ? liftAt(alpha + incidenceGain * relief * inducedFactor * freeLift) : freeLift;
    const waveDrag = drag ? interpolateCurve(drag.wave, mach) : 2 * Math.max(0, mach - 0.84) ** 2;
    return { lift, drag: (drag?.zeroLift ?? 0.023) + (1 - relief) * inducedFactor * lift * lift + waveDrag + configuration.dragIncrement };
  }

  /** Artificial feel: the same stick travel commands less tailplane as speed rises. */
  const stickGearing = (speedMps: number, altitudeMeters: number): number => {
    const equivalentSpeed = speedMps * Math.sqrt(airDensity(altitudeMeters) / seaLevelDensityKgM3);
    return maximumStickGearing * Math.min(1, (gearingReferenceMps / Math.max(equivalentSpeed, 1)) ** gearingExponent);
  };

  function aerodynamicModel(
    velocityBody: Vec3,
    angularVelocityBody: Vec3,
    elevator: number,
    aileron: number,
    rudder: number,
    altitudeMeters: number,
    configuration: AeroConfiguration,
    heightAboveGround: number,
  ): { forceBody: Vec3; momentBody: Vec3; angleOfAttackRadians: number; sideslipRadians: number; liftNewtons: number } {
    const speed = Math.max(length(velocityBody), 0.5);
    const alpha = clamp(Math.atan2(velocityBody.z, Math.max(velocityBody.x, 0.25)), radians(-28), radians(42));
    const beta = clamp(Math.asin(clamp(velocityBody.y / speed, -0.95, 0.95)), radians(-35), radians(35));
    const dynamicPressure = 0.5 * airDensity(altitudeMeters) * speed * speed;
    const qS = dynamicPressure * wingAreaSquareMetres;
    const pHat = angularVelocityBody.x * wingSpanMetres / (2 * Math.max(speed, 28));
    const qHat = angularVelocityBody.y * meanChordMetres / (2 * Math.max(speed, 28));
    const rHat = angularVelocityBody.z * wingSpanMetres / (2 * Math.max(speed, 28));

    // The tailplane changes pitching moment only; lift follows the resulting angle of attack.
    const coefficients = liftAndDrag(alpha, qHat, configuration, speed / soundSpeedAt(altitudeMeters), groundEffectRelief(heightAboveGround));
    const dragCoefficient = coefficients.drag + 0.42 * beta * beta + 0.012 * Math.abs(elevator);
    const sideCoefficient = -0.56 * beta - 0.25 * rHat + 0.06 * rudder;
    const liftNewtons = qS * coefficients.lift;
    // Lift acts perpendicular to the airflow in the aircraft's plane of symmetry.
    const dragForce = scale(normalize(velocityBody), -qS * dragCoefficient);
    const forceBody = add(dragForce, {
      x: liftNewtons * Math.sin(alpha),
      y: qS * sideCoefficient,
      z: -liftNewtons * Math.cos(alpha),
    });

    // Strong rate damping keeps binary keyboard input flyable; these terms are estimates.
    const { dihedral = 0.032, rollDamping = 2.2, rudderYaw = 0.022 } = lateral ?? {};
    const share = lateral ? 1 + (lateral.flapsDownShare - 1) * configuration.flaps : 0, degrees = Math.abs(alpha) * 180 / Math.PI;
    const worth = lateral ? 1 - share * (1 - interpolateCurve(lateral.aileronWorth, degrees)) : 1;
    const adverse = lateral ? share * interpolateCurve(lateral.adverseYaw, degrees) : 0.004;
    const rollCoefficient = -dihedral * beta - rollDamping * pHat + 0.08 * rHat + aileronPower * worth * aileron + 0.0015 * rudder;
    const pitchCoefficient = configuration.pitchMoment - pitchStiffness * alpha - 18.0 * qHat + elevatorPower * elevator;
    const yawCoefficient = 0.13 * beta - 0.035 * pHat - 1.05 * rHat - adverse * aileron + rudderYaw * rudder;
    const momentBody = {
      x: qS * wingSpanMetres * rollCoefficient,
      y: qS * meanChordMetres * pitchCoefficient,
      z: qS * wingSpanMetres * yawCoefficient,
    };
    return { forceBody, momentBody, angleOfAttackRadians: alpha, sideslipRadians: beta, liftNewtons };
  }

  function availableThrust(altitudeMeters: number, speedMps: number): number {
    if (thrustLapse) return maxThrustNewtons * lapse(thrustLapse.dry, altitudeMeters, speedMps);
    const densityFactor = clamp(airDensity(altitudeMeters) / seaLevelDensityKgM3, 0.48, 1.05);
    const speedFactor = clamp(1.06 - speedMps / 730, 0.58, 1.06);
    return maxThrustNewtons * densityFactor * speedFactor;
  }

  const lapse = (curve: Curve, altitudeMeters: number, speedMps: number): number =>
    Math.min(1.05, airDensity(altitudeMeters) / seaLevelDensityKgM3) ** (thrustLapse?.densityExponent ?? 1) * interpolateCurve(curve, speedMps / soundSpeedAt(altitudeMeters));
  /** Thrust added by reheat, on top of the dry engines. */
  const reheatThrust = (burning: number, altitudeMeters: number, speedMps: number): number =>
    reheat && thrustLapse ? reheat.thrustNewtons * burning * lapse(thrustLapse.reheat, altitudeMeters, speedMps) : 0;

  /**
   * Thrust rises faster than lever position, as a jet's does with RPM: the top of the lever matters most.
   * Exponent is an estimate (characterisation), chosen so 60% lever gives about 40% thrust.
   */
  const THRUST_EXPONENT = 1.8;
  /** Clean-wing angle of attack giving zero lift, from the lift curve. */
  const zeroLiftAlpha = (() => { let a = -10; while (a < 10 && interpolateCurve(liftCurve, a) < 0) a += 0.01; return radians(a); })();
  // Estimated for playability. Compensate most of the speed-induced change
  // in trimmed lift without commanding pitch, altitude or vertical speed.
  const POWER_PITCH_COMPENSATION = 0.94;
  const thrustFraction = (lever: number): number => 0.035 + 0.965 * Math.max(0, lever) ** THRUST_EXPONENT;
  const engineThrust = (engineSpool: number, altitudeMeters: number, speedMps: number): number =>
    availableThrust(altitudeMeters, speedMps) * thrustFraction(engineSpool);

  /** Fuel left after one tick at the given thrust. Never below empty. */
  const burn = (fuelKg: number, thrustNewtons: number, seconds: number): number =>
    Math.max(0, fuelKg - thrustNewtons * fuelKgPerNewtonSecond * seconds);

  /** Steady flight, level by default for a given speed, weight and configuration. */
  function levelTrim(speedMps: number, altitudeMetres: number, massKg: number, selection: Pick<Configuration, "flapSetting" | "blow" | "gearDown">, descent = 0): {
    angleOfAttackRadians: number; pitchTrim: number; throttle: number;
  } {
    const configuration = aeroConfiguration({ flapPosition: selection.flapSetting, blow: selection.blow, gearPosition: selection.gearDown ? 1 : 0, airbrakePosition: 0 });
    const qS = 0.5 * airDensity(altitudeMetres) * speedMps ** 2 * wingAreaSquareMetres;
    const mach = speedMps / soundSpeedAt(altitudeMetres);
    let low = radians(-10);
    let high = radians(17);
    let thrust = 0;
    let pitchTrim = 0;
    for (let iteration = 0; iteration < 40; iteration += 1) {
      const alpha = (low + high) / 2;
      const coefficients = liftAndDrag(alpha, 0, configuration, mach);
      pitchTrim = (pitchStiffness * alpha - configuration.pitchMoment) / elevatorPower;
      thrust = (qS * (coefficients.drag + 0.012 * Math.abs(pitchTrim)) - massKg * gravity * Math.sin(descent)) / Math.cos(alpha);
      if (qS * coefficients.lift + thrust * Math.sin(alpha) > massKg * gravity * Math.cos(descent)) high = alpha;
      else low = alpha;
    }
    const throttle = dryLever * clamp(Math.max(0, (thrust / availableThrust(altitudeMetres, speedMps) - 0.035) / 0.965) ** (1 / THRUST_EXPONENT), 0, 1);
    return { angleOfAttackRadians: (low + high) / 2, pitchTrim: clamp(pitchTrim, ...trimLimits), throttle };
  }

  function groundReaction(
    state: FlightState,
    controls: Required<FlightControls>,
    environment: FlightEnvironment,
  ): { forceBody: Vec3; momentBody: Vec3; onGround: boolean; wheelState: WheelState[] } {
    const groundHeight = environment.groundHeightMetres ?? flatFlightEnvironment.groundHeightMetres!;
    let forceBody = zero();
    let momentBody = zero();
    let onGround = false;
    const heading = attitude(state.orientation).headingRadians;

    const wheelState = state.wheels.map(({ rollingMetres }) => ({ compression: 0, rollingMetres, steer: 0 }));
    const ship = state.carrier && carrierPose(state.simulationTime);
    const contacts = state.gearPosition > 0.95 ? gearContacts : bellyContacts;
    for (const [index, contact] of contacts.entries()) {
      const contactNed = add(state.positionNed, rotate(state.orientation, contact));
      const groundDown = -groundHeight(contactNed.x, contactNed.y);
      const penetration = contactNed.z - groundDown;
      if (penetration <= 0) continue;
      onGround = true;
      const rotationalVelocityBody = cross(state.angularVelocityBody, contact);
      const velocity = add(state.velocityNed, rotate(state.orientation, rotationalVelocityBody));
      if (ship && groundDown === -DECK && overDeck(ship, contactNed.x, contactNed.y)) {
        const deck = deckVelocity(ship, contactNed);
        velocity.x -= deck.x;
        velocity.y -= deck.y;
      }
      const normalNewtons = clamp(
        contact.share * (gearStiffness * penetration + gearDamping * velocity.z),
        0,
        state.massKg * gravity * 5,
      );
      const isNose = contact.x > 0;
      const wheels = state.gearPosition > 0.95;
      // The nose wheel is steered, by rudder or by the left and right keys.
      const steer = isNose && wheels
        ? clamp(controls.yaw + controls.roll, -1, 1) * maximumSteeringRadians
          / (1 + (Math.hypot(velocity.x, velocity.y) / steeringWashoutMps) ** 2)
        : 0;
      const wheelAlong = { x: Math.cos(heading + steer), y: Math.sin(heading + steer), z: 0 };
      const wheelAcross = { x: -wheelAlong.y, y: wheelAlong.x, z: 0 };
      const rollingSpeed = velocity.x * wheelAlong.x + velocity.y * wheelAlong.y;
      if (wheels) {
        wheelState[index].compression = Math.min(penetration, maximumGearTravel);
        wheelState[index].rollingMetres += rollingSpeed * SIMULATION_STEP_SECONDS;
        wheelState[index].steer = steer;
      }
      const sideSpeed = velocity.x * wheelAcross.x + velocity.y * wheelAcross.y;
      // Only the main wheels are braked. Gear up, the belly just scrapes.
      const grip = !wheels ? 0.4 : rollingResistance + (isNose ? 0 : brakingGrip * controls.brakes);
      const rollingLimit = normalNewtons * grip;
      let rollingForce = -clamp(rollingSpeed * 40_000, -rollingLimit, rollingLimit);
      let sideForce = -clamp(sideSpeed * 40_000, -normalNewtons * tyreSideGrip, normalNewtons * tyreSideGrip);
      // One tyre cannot give full braking and full cornering at once.
      const total = Math.hypot(rollingForce, sideForce);
      const available = normalNewtons * Math.max(tyreSideGrip, grip);
      if (total > available) {
        rollingForce *= available / total;
        sideForce *= available / total;
      }
      const contactForceNed = add(add(scale(wheelAlong, rollingForce), scale(wheelAcross, sideForce)), { x: 0, y: 0, z: -normalNewtons });
      const contactForceBody = rotateInverse(state.orientation, contactForceNed);
      forceBody = add(forceBody, contactForceBody);
      momentBody = add(momentBody, cross(contact, contactForceBody));
    }
    return { forceBody, momentBody, onGround, wheelState };
  }

  /** Backstop for impacts beyond the gear's travel; normal support comes from the springs. */
  function resolveGroundPenetration(state: Pick<FlightState, "positionNed" | "velocityNed" | "gearPosition" | "orientation" | "onGround">, environment: FlightEnvironment): { positionNed: Vec3; velocityNed: Vec3; onGround: boolean } {
    const groundHeight = environment.groundHeightMetres ?? flatFlightEnvironment.groundHeightMetres!;
    let deepestPenetration = 0;
    for (const contact of state.gearPosition > 0.95 ? gearContacts : bellyContacts) {
      const point = add(state.positionNed, rotate(state.orientation, contact));
      deepestPenetration = Math.max(deepestPenetration, point.z - -groundHeight(point.x, point.y));
    }
    if (deepestPenetration <= maximumGearTravel) return { positionNed: state.positionNed, velocityNed: state.velocityNed, onGround: state.onGround };
    return {
      positionNed: { ...state.positionNed, z: state.positionNed.z - (deepestPenetration - maximumGearTravel) },
      velocityNed: { ...state.velocityNed, z: Math.min(state.velocityNed.z, 0) },
      onGround: true,
    };
  }

  function surfaceClearance(position: Vec3, environment: FlightEnvironment): number {
    return Math.max(0, -position.z - (environment.groundHeightMetres?.(position.x, position.y) ?? 0));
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
    return {
      ...state,
      airspeedKnots: speed * 1.943844,
      indicatedAirspeedKnots: idealIndicatedSpeedKnots(speed, altitudeMeters),
      altitudeMeters,
      heightAboveGroundMeters: surfaceClearance(state.positionNed, environment),
      loadFactor: liftNewtons / (state.massKg * gravity),
      angleOfAttackRadians: alpha,
      sideslipRadians: beta,
      verticalSpeedMps: -state.velocityNed.z,
      ...attitude(state.orientation),
    };
  }

  function createFlightState(start: FlightStart = "airborne", runwayGroundHeightMetres = 0, options: FlightOptions = {}): FlightState {
    const runwayStart = start === "runway";
    const massKg = options.massKg ?? (runwayStart ? TAKEOFF_MASS_KG : CRUISE_MASS_KG);
    const gearDown = options.gearDown ?? runwayStart;
    const flapSetting = options.flapSetting ?? (runwayStart ? 1 : 0);
    const blow = options.blow ?? false;
    const speed = options.speedMps ?? (runwayStart ? 0 : 216); // 420 kt, where the real aircraft handled best
    const altitude = options.altitudeMetres ?? 145;
    const trim = runwayStart ? null : levelTrim(speed, altitude, massKg, { flapSetting, blow, gearDown });
    const pitchTrim = trim?.pitchTrim ?? 0.2;
    const throttle = trim?.throttle ?? 0;
    const halfPitch = (trim?.angleOfAttackRadians ?? 0) / 2;
    const restingHeight = gearHeight - gearStaticDeflection * massKg / TAKEOFF_MASS_KG;
    const heading = options.headingRadians ?? 0;
    const orientation = multiplyOrientation(
      { x: 0, y: 0, z: Math.sin(heading / 2), w: Math.cos(heading / 2) },
      { x: 0, y: Math.sin(halfPitch), z: 0, w: Math.cos(halfPitch) },
    );
    return withTelemetry({
      ...identity,
      simulationTime: options.simulationTime ?? 0,
      massKg,
      fuelKg: clamp(massKg - ZERO_FUEL_MASS_KG, 0, FUEL_CAPACITY_KG),
      gearDown,
      flapSetting,
      blow,
      airbrake: options.airbrake ?? false,
      gearPosition: gearDown ? 1 : 0,
      wheels: gearContacts.map(() => ({
        compression: runwayStart ? gearHeight - restingHeight : 0, rollingMetres: 0, steer: 0,
      })),
      flapPosition: flapSetting,
      airbrakePosition: options.airbrake ? 1 : 0,
      positionNed: {
        x: options.northMetres ?? (runwayStart ? -690 : -530),
        y: options.eastMetres ?? 0,
        z: runwayStart ? -(runwayGroundHeightMetres + restingHeight) : -altitude,
      },
      velocityNed: runwayStart ? zero() : { x: speed * Math.cos(heading), y: speed * Math.sin(heading), z: 0 },
      orientation,
      angularVelocityBody: zero(),
      elevator: pitchTrim,
      aileron: 0,
      rudder: 0,
      pitchTrim,
      trimReferenceMps: speed,
      throttle,
      engineSpool: throttle / dryLever,
      onGround: runwayStart,
    }, undefined, runwayStart ? { groundHeightMetres: () => runwayGroundHeightMetres } : flatFlightEnvironment);
  }

  function deckEnvironment(time: number, altitude: number, environment: FlightEnvironment): FlightEnvironment {
    const ship = carrierPose(time);
    return { groundHeightMetres: (north, east) => altitude >= DECK && overDeck(ship, north, east)
      ? DECK : environment.groundHeightMetres?.(north, east) ?? 0 };
  }

  function deckOrientation(heading: number, pitch: number, roll = 0): Orientation {
    return multiplyOrientation(
      { x: 0, y: 0, z: Math.sin(heading / 2), w: Math.cos(heading / 2) },
      multiplyOrientation({ x: 0, y: Math.sin(pitch / 2), z: 0, w: Math.cos(pitch / 2) },
        { x: Math.sin(roll / 2), y: 0, z: 0, w: Math.cos(roll / 2) }),
    );
  }

  function createCarrierFlight(start: CarrierStart, simulationTime = 0): FlightState {
    const approach = start === "approach";
    const carrier: CarrierState = { phase: approach ? "flying" : "ready", hook: approach, hookPosition: Number(approach), elapsed: 0 };
    const massKg = 15_500;
    if (!approach) {
      const state = createFlightState("runway", DECK, { massKg, blow: true, flapSetting: 2, simulationTime });
      return restrainedFlight({ ...state, carrier }, carrier, 0);
    }
    return { ...createFinalFlight(finalApproach(simulationTime), DECK), carrier };
  }

  function createFinalFlight(final: Omit<ReturnType<typeof finalApproach>, "simulationTime"> & { simulationTime?: number }, elevation: number): FlightState {
    const massKg = definition.landingMassKg ?? 15_500;
    const state = createFlightState("airborne", 0, { ...final, massKg, gearDown: true, blow: !definition.automaticBlow, flapSetting: FLAP_SETTINGS.length - 1 });
    // Trim near mid-descent density to offset lift increasing towards sea level. No corrections after spawn.
    // Weight is taken at mid-descent too, as fuel burns off on the way down.
    const midAltitude = elevation + 0.56 * (final.altitudeMetres - elevation);
    const seconds = (final.altitudeMetres - elevation) / (final.speedMps * Math.sin(final.descent));
    const approachThrust = engineThrust(levelTrim(final.speedMps, midAltitude, massKg, state, final.descent).throttle / dryLever, midAltitude, final.speedMps);
    const midMassKg = massKg - approachThrust * fuelKgPerNewtonSecond * seconds / 2;
    const trim = levelTrim(final.speedMps, midAltitude, midMassKg, state, final.descent);
    const velocityNed = scale(state.velocityNed, Math.cos(final.descent));
    velocityNed.z = final.speedMps * Math.sin(final.descent);
    return withTelemetry({ ...state, velocityNed, throttle: trim.throttle, engineSpool: trim.throttle / dryLever,
      pitchTrim: trim.pitchTrim, elevator: trim.pitchTrim,
      orientation: deckOrientation(final.headingRadians, trim.angleOfAttackRadians - final.descent) });
  }

  /** While attached to the shuttle or cable, integrate the prescribed run in the ship's frame.
   * At release the ordinary flight solver inherits the full inertial velocity and attitude. */
  function restrainedFlight(state: FlightState, c: CarrierState, step: number): FlightState {
    const simulationTime = state.simulationTime + step;
    const ship = carrierPose(simulationTime);
    let { phase, elapsed } = c;
    const throttle = phase === "launch" || phase === "power" ? 1 : 0;
    const engineSpool = approach(state.engineSpool, throttle, throttle ? 2.25 : 0.82, step);
    const rest = gearHeight - gearStaticDeflection * state.massKg / TAKEOFF_MASS_KG;
    let x = CAT_X, z = CAT_START, pitch = 0, roll = 0, height = rest, speed = 0, heading = ship.heading;
    let trim = state.pitchTrim;
    if (phase === "power" && engineSpool >= 0.96) phase = "launch";
    if (phase === "launch") {
      const duration = 2 * (CAT_END - CAT_START) / EXIT_SPEED;
      elapsed += step;
      const fraction = Math.min(1, elapsed / duration);
      speed = EXIT_SPEED * fraction;
      z += (CAT_END - CAT_START) * fraction ** 2;
      pitch = radians(7) * Math.max(0, (fraction - 0.8) * 5) ** 2;
      height += -mainGearX * Math.sin(pitch);
      if (fraction === 1) {
        phase = "flying";
        trim = levelTrim(EXIT_SPEED + Math.hypot(ship.northMps, ship.eastMps), DECK, state.massKg, state).pitchTrim + 0.065;
      }
    } else if (c.run) {
      const run = c.run;
      elapsed += step;
      const rollout = 84; // game tuning, constant deceleration to rest
      const duration = 2 * rollout / run.speed;
      const fraction = Math.min(1, elapsed / duration);
      speed = run.speed * (1 - fraction);
      const point = landingPoint(run.across, run.along + rollout * (2 * fraction - fraction ** 2));
      x = point.x; z = point.z;
      const settle = Math.exp(-elapsed * 5);
      heading += -ANGLE + run.yaw * settle;
      pitch = run.pitch * settle;
      roll = run.roll * settle;
      height += (run.height - rest) * settle;
      if (fraction === 1) phase = "stopped";
    }
    const position = deckPoint(ship, x, z);
    const deck = deckVelocity(ship, position);
    const track = ship.heading - (c.run ? ANGLE : 0);
    const fuelKg = burn(state.fuelKg, engineThrust(engineSpool, DECK, speed), step);
    const massKg = state.massKg - (state.fuelKg - fuelKg);
    const wheels = state.wheels.map((wheel, i) => ({ ...wheel, rollingMetres: wheel.rollingMetres + speed * step,
      compression: Math.max(0, gearHeight - height - gearContacts[i].x * Math.sin(pitch)) }));
    return withTelemetry({ ...state, simulationTime, massKg, fuelKg, carrier: { ...c, phase, elapsed }, throttle, engineSpool, wheels,
      positionNed: { ...position, z: -(DECK + height) }, orientation: deckOrientation(heading, pitch, roll),
      angularVelocityBody: { x: 0, y: 0, z: yawRate }, onGround: phase !== "flying",
      elevator: trim, pitchTrim: trim, trimReferenceMps: speed + Math.hypot(ship.northMps, ship.eastMps),
      velocityNed: { x: deck.x + speed * Math.cos(track), y: deck.y + speed * Math.sin(track), z: 0 },
    }, undefined, { groundHeightMetres: () => DECK });
  }

  /** Applies a pilot selection. The gear cannot be raised with weight on the wheels. */
  function selectConfiguration(state: FlightState, change: Partial<Configuration>): FlightState {
    return {
      ...state,
      gearDown: state.onGround ? state.gearDown : change.gearDown ?? state.gearDown,
      flapSetting: Math.round(clamp(change.flapSetting ?? state.flapSetting, 0, FLAP_SETTINGS.length - 1)),
      blow: definition.automaticBlow ? false : change.blow ?? state.blow,
      airbrake: change.airbrake ?? state.airbrake,
    };
  }

  const travel = (current: number, target: number, rate: number): number =>
    current + clamp(target - current, -rate * SIMULATION_STEP_SECONDS, rate * SIMULATION_STEP_SECONDS);

  /** Advances exactly one 120 Hz physics tick. */
  function stepFlight(previous: FlightState, controls: FlightControls, environment: FlightEnvironment = flatFlightEnvironment): FlightState {
    if (previous.lost) return previous;
    const input = boundedControls(controls), hurt = previous.airframe;
    if (hurt) { input.pitch *= 1 - hurt.controls; input.roll *= 1 - hurt.controls; input.yaw *= 1 - hurt.controls; }
    const step = SIMULATION_STEP_SECONDS;
    let carrier = previous.carrier;
    const fold = carrier?.wingFold;
    const folding = !!fold && fold.position !== Number(fold.selected);
    if (carrier) {
      if (carrier.phase === "miss") return previous;
      if (folding) {
        const target = Number(fold.selected);
        const position = travel(fold.position, target, 0.25);
        carrier = { ...carrier, wingFold: position || fold.selected ? { ...fold, position } : undefined };
        input.brakes = 1;
      }
      if (carrier.phase !== "flying" && carrier.phase !== "bolter" && carrier.phase !== "taxi") return restrainedFlight(previous, carrier, step);
    }
    const throttleLimit = folding ? 0 : (fold?.position ? 0.30 : 1);
    let throttle = clamp(previous.throttle + input.throttle * throttleRatePerSecond * step, 0, throttleLimit);
    let burning = 0, detent = 0;
    if (reheat) {
      // A stop at full dry power, so that reheat is only lit on purpose.
      if (previous.throttle <= dryLever && throttle > dryLever) {
        detent = (previous.detent ?? 0) + step;
        if (detent < reheat.detentSeconds) throttle = dryLever;
      }
      const wanted = throttle > dryLever && previous.engineSpool > 0.95 && previous.fuelKg > 0 ? reheat.minimum + (1 - reheat.minimum) * (throttle - dryLever) / (1 - dryLever) : 0;
      burning = travel(previous.reheat ?? 0, wanted, wanted > (previous.reheat ?? 0) ? 0.8 : 3);
    }
    const spoolWanted = Math.min(1, throttle / dryLever);
    const engineSpool = approach(previous.engineSpool, previous.fuelKg > 0 ? spoolWanted : 0, previous.fuelKg > 0 && spoolWanted > previous.engineSpool ? 2.25 : 0.82, step);
    const velocityBody = rotateInverse(previous.orientation, previous.velocityNed);
    const gearing = stickGearing(length(velocityBody), -previous.positionNed.z);
    const pitchTrim = clamp(previous.pitchTrim + input.pitchTrim * pitchTrimRatePerSecond * Math.max(0.2, gearing) * step, ...trimLimits);
    const gearPosition = travel(previous.gearPosition, previous.gearDown ? 1 : 0, 0.2);
    const flapPosition = travel(previous.flapPosition, previous.flapSetting, 0.35);
    const airbrakePosition = travel(previous.airbrakePosition, previous.airbrake ? 1 : 0, 0.7);
    const configuration = aeroConfiguration({ flapPosition, blow: previous.blow, gearPosition, airbrakePosition });
    if (hurt) configuration.dragIncrement += 0.03 * hurt.drag;
    // Keep the power compensation continuous through stick and trim inputs.
    // Resetting its reference when the pilot pulled or pushed could cancel
    // a small correction, then leave the opposite bias after release.
    const speedNow = Math.max(length(velocityBody), 1);
    const trimReferenceMps = previous.onGround ? speedNow : previous.trimReferenceMps;
    const speedRatio = clamp((trimReferenceMps / speedNow) ** 2, 0.5, 1.6);
    // Hold (alpha - zero-lift alpha) * q roughly constant: adjust the tailplane by the alpha change that needs.
    const trimmedAlpha = (pitchTrim * elevatorPower + configuration.pitchMoment) / pitchStiffness;
    const heldTrim = pitchTrim + POWER_PITCH_COMPENSATION * (pitchStiffness / elevatorPower) * (trimmedAlpha - zeroLiftAlpha) * (speedRatio - 1);
    const elevator = approach(previous.elevator, clamp(input.pitch * gearing + heldTrim, -1, 1), 7.2, step);
    const inertiaScale = previous.massKg / TAKEOFF_MASS_KG;
    const inertiaKgM2 = { x: inertiaAtTakeoffKgM2.x * inertiaScale, y: inertiaAtTakeoffKgM2.y * inertiaScale, z: inertiaAtTakeoffKgM2.z * inertiaScale };
    // With weight on the wheels the left and right keys steer instead of banking.
    const aileron = approach(previous.aileron, previous.onGround ? 0 : input.roll, 9.0, step);
    const rudder = approach(previous.rudder, input.yaw, 6.4, step);
    const surface = carrier ? deckEnvironment(previous.simulationTime, previous.altitudeMeters, environment) : environment;
    const clearance = surfaceClearance(previous.positionNed, surface);
    const aero = aerodynamicModel(velocityBody, previous.angularVelocityBody, elevator, aileron, rudder, -previous.positionNed.z, configuration, clearance);
    const ground = groundReaction(previous, input, surface);
    const thrust = previous.fuelKg > 0 ? engineThrust(engineSpool, -previous.positionNed.z, length(velocityBody)) * (1 - (hurt?.engine ?? 0)) : 0;
    const boost = previous.fuelKg > 0 ? reheatThrust(burning, -previous.positionNed.z, length(velocityBody)) * (1 - (hurt?.engine ?? 0)) : 0;
    const fuelKg = Math.max(0, burn(previous.fuelKg, thrust + boost * (reheat?.fuelKgPerNewtonSecond ?? 0) / fuelKgPerNewtonSecond, step) - (hurt?.leak ?? 0) * step);
    const forceBody = add(add(aero.forceBody, { x: thrust + boost, y: 0, z: 0 }), ground.forceBody);
    const forceNed = add(rotate(previous.orientation, forceBody), { x: 0, y: 0, z: previous.massKg * gravity });
    const velocityNed = add(previous.velocityNed, scale(forceNed, step / previous.massKg));
    const positionNed = add(previous.positionNed, scale(velocityNed, step));
    const momentBody = add(aero.momentBody, ground.momentBody);
    // A damaged wing lifts less, so the aircraft wants to roll towards it. Opposite stick can always hold it.
    if (hurt && !previous.onGround) momentBody.x += 0.3 * aileronPower * hurt.wing * clamp(aero.liftNewtons / (previous.massKg * gravity), -1, 1)
      * 0.5 * airDensity(-previous.positionNed.z) * length(velocityBody) ** 2 * wingAreaSquareMetres * wingSpanMetres;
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
      ...identity,
      ...(reheat ? { reheat: burning, detent } : {}),
      simulationTime: previous.simulationTime + step,
      massKg: previous.massKg - (previous.fuelKg - fuelKg),
      fuelKg,
      gearDown: previous.gearDown,
      flapSetting: previous.flapSetting,
      blow: previous.blow,
      airbrake: previous.airbrake,
      gearPosition,
      wheels: ground.wheelState,
      flapPosition,
      airbrakePosition,
      positionNed,
      velocityNed,
      orientation,
      angularVelocityBody,
      elevator,
      aileron,
      rudder,
      pitchTrim,
      trimReferenceMps,
      throttle,
      engineSpool,
      onGround: ground.onGround,
    };
    if (carrier?.phase === "taxi" && previous.onGround && throttle < 0.05 && engineSpool < 0.1) {
      // Tyres at rest grip the moving deck. Without this a parked aircraft creeps in the wind and turns as the ship does.
      const ship = carrierPose(previous.simulationTime), deck = deckVelocity(ship, previous.positionNed);
      if (carrier.push || Math.hypot(previous.velocityNed.x - deck.x, previous.velocityNed.y - deck.y) < 0.08) {
        const now = carrierPose(unresolved.simulationTime), at = localPoint(ship, previous.positionNed), facing = previous.headingRadians - ship.heading;
        const tail = deckPoint(ship, at.x - 8 * Math.sin(facing), at.z - 8 * Math.cos(facing));
        if (carrier.push && !overDeck(ship, tail.x, tail.y)) carrier = { ...carrier, push: undefined };
        const back = Math.min(carrier.push ?? 0, step);
        at.x -= back * Math.sin(facing); at.z -= back * Math.cos(facing);
        if (carrier.push) carrier = { ...carrier, push: carrier.push > back ? carrier.push - back : undefined };
        const held = deckPoint(now, at.x, at.z), moving = deckVelocity(now, held);
        const { pitchRadians, rollRadians } = attitude(orientation);
        unresolved.positionNed = { ...held, z: positionNed.z };
        unresolved.velocityNed = { ...moving, z: velocityNed.z };
        unresolved.orientation = deckOrientation(previous.headingRadians + now.heading - ship.heading, pitchRadians, rollRadians);
        unresolved.angularVelocityBody = { ...angularVelocityBody, z: yawRate };
      }
    }
    else if (carrier?.push) carrier = { ...carrier, push: undefined };
    if (carrier) environment = deckEnvironment(unresolved.simulationTime, -positionNed.z, environment);
    const resolved = resolveGroundPenetration(unresolved, environment);
    const next = withTelemetry({ ...unresolved, ...resolved }, aerodynamicModel(
      rotateInverse(orientation, resolved.velocityNed), angularVelocityBody, elevator, aileron, rudder, -resolved.positionNed.z, configuration,
      surfaceClearance(resolved.positionNed, environment),
    ), environment);
    if (hurt) next.airframe = hurt;
    if (carrier) next.carrier = recovery(previous, next, { ...carrier,
      hookPosition: travel(carrier.hookPosition, Number(carrier.hook), 0.85) });
    return next;
  }

  function advanceFixedStep(
    state: FlightState,
    controls: FlightControls | ((state: FlightState) => FlightControls),
    remainingSeconds: number,
    frameSeconds: number,
    environment: FlightEnvironment = flatFlightEnvironment,
    afterStep?: (flight: FlightState) => void,
  ): FixedStepResult {
    let accumulator = remainingSeconds + Math.min(Math.max(frameSeconds, 0), 0.25);
    let nextState = state;
    let steps = 0;
    while (accumulator >= SIMULATION_STEP_SECONDS) {
      const demand = typeof controls === "function" ? controls(nextState) : controls;
      nextState = stepFlight(nextState, demand, environment);
      afterStep?.(nextState);
      accumulator -= SIMULATION_STEP_SECONDS;
      steps += 1;
    }
    return { state: nextState, remainingSeconds: accumulator, steps };
  }

  /** Converts authoritative NED state to the Babylon scene's east/up/north coordinates. */
  function flightPresentation(state: FlightState): FlightPresentation {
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

  return { definition, dryLever, rotate, groundEffectRelief, levelTrim, createFlightState, createCarrierFlight, createFinalFlight, selectConfiguration, stepFlight, advanceFixedStep, flightPresentation };
}

/** Backwards-compatible Buccaneer entry points. */
export const { rotate, groundEffectRelief, levelTrim, createFlightState, createCarrierFlight, createFinalFlight, selectConfiguration, stepFlight, advanceFixedStep, flightPresentation } = createFlightModel(buccaneerDefinition);
