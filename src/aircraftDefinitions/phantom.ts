import type { AircraftDefinition } from "./types.ts";

/**
 * McDonnell Douglas Phantom FG.1. Sources, and which figures are estimates, are listed in docs/phantom.md.
 * This is not flight-test data. It is tuned to the published speeds and to how the type is described as handling.
 */
const gravity = 9.80665, lbf = 4.44822;
// Published: 530 sq ft wing, 38 ft 5 in span.
const wingAreaSquareMetres = 49.24, wingSpanMetres = 11.71;
// Published, two Speys: 12,140 lbf each dry and 20,515 lbf each in reheat.
const dryThrust = 2 * 12_140 * lbf, fullThrust = 2 * 20_515 * lbf;
// Empty weight 31,000 lb is published. The rest of this figure (crew, pylons, eight missiles) is an estimate.
const ZERO_FUEL_MASS_KG = 15_500;
/** Estimate, internal tanks only. */
const FUEL_CAPACITY_KG = 5_900;
const TAKEOFF_MASS_KG = ZERO_FUEL_MASS_KG + FUEL_CAPACITY_KG;
const gearStaticDeflection = 0.12, gearHeight = 2.2 + gearStaticDeflection;
// Wheel positions follow the exterior model. Its wheelbase is about 1.1 m short of the real 7.07 m.
const mainGearX = -0.85, noseGearX = mainGearX + 5.97, halfTrack = 2.87;
const mainShare = noseGearX / (noseGearX - mainGearX) / 2;
const gearContacts = [
  { x: noseGearX, y: 0, z: gearHeight, share: 1 - 2 * mainShare },
  { x: mainGearX, y: -halfTrack, z: gearHeight, share: mainShare },
  { x: mainGearX, y: halfTrack, z: gearHeight, share: mainShare },
];
const gearStiffness = TAKEOFF_MASS_KG * gravity / gearStaticDeflection;

export const phantomDefinition: AircraftDefinition = Object.freeze<AircraftDefinition>({
  id: "phantom-fg1",
  FLAP_SETTINGS: [
    { name: "UP", lift: 0, blowLift: 0, drag: 0, pitchMoment: 0 },
    { name: "HALF", lift: 0.22, blowLift: 0, drag: 0.022, pitchMoment: -0.010 },
    { name: "FULL", lift: 0.40, blowLift: 0, drag: 0.065, pitchMoment: -0.025 },
  ],
  wingAreaSquareMetres, wingSpanMetres, meanChordMetres: 4.89,
  maxThrustNewtons: dryThrust,
  TAKEOFF_MASS_KG, CRUISE_MASS_KG: 18_800, FUEL_CAPACITY_KG, ZERO_FUEL_MASS_KG,
  fuelKgPerNewtonSecond: 1.78e-5,
  inertiaAtTakeoffKgM2: { x: 41_000, y: 200_000, z: 230_000 },
  throttleRatePerSecond: 0.42, pitchTrimRatePerSecond: 0.18, trimLimits: [-0.5, 0.8],
  pitchStiffness: 0.55, elevatorPower: 0.42, maximumStickGearing: 0.5, gearingReferenceMps: 170, gearingExponent: 1.55,
  aileronPower: 0.14,
  gearStaticDeflection, gearHeight, mainGearX, gearContacts, bellyContacts: gearContacts.map(contact => ({ ...contact, z: 1.2 })),
  gearStiffness, gearDamping: 2 * 0.7 * Math.sqrt(gearStiffness * TAKEOFF_MASS_KG), maximumGearTravel: 0.4,
  rollingResistance: 0.03, brakingGrip: 0.45, tyreSideGrip: 0.4, maximumSteeringRadians: 35 * Math.PI / 180, steeringWashoutMps: 15,
  liftCurve: [[-24, -0.95], [-15, -0.78], [-8, -0.42], [0, 0.02], [5, 0.30], [10, 0.58], [15, 0.82], [20, 1.0], [24, 1.05], [28, 0.98], [35, 0.75], [42, 0.5]],
  approachKnots: 140, landingMassKg: 17_000, automaticBlow: true,
  gLimits: { high: 7, low: -3, bendHigh: 8.5, bendLow: -5 },
  standardAtmosphere: true,
  drag: {
    zeroLift: 0.023,
    induced: [[0, 0.16], [0.9, 0.165], [1.2, 0.24], [1.6, 0.34], [2, 0.45]],
    wave: [[0.86, 0], [0.95, 0.007], [1.02, 0.016], [1.1, 0.021], [1.3, 0.021], [1.6, 0.018], [2, 0.017]],
  },
  lateral: {
    dihedral: 0.12, rollDamping: 1.65, rudderYaw: 0.034,
    aileronWorth: [[8, 1], [16, 0.45], [22, 0.12]], adverseYaw: [[6, 0.004], [14, 0.022], [22, 0.045]],
    flapsDownShare: 0.25,
  },
  thrustLapse: {
    densityExponent: 0.7,
    dry: [[0, 0.95], [0.4, 0.86], [0.8, 0.82], [1.2, 0.76], [2, 0.7]],
    reheat: [[0, 0.95], [0.4, 0.98], [0.8, 1.08], [1.2, 1.4], [1.6, 2.3], [1.9, 2.7], [2.1, 1.7]],
  },
  reheat: { thrustNewtons: fullThrust - dryThrust, detent: 0.8, detentSeconds: 0.4, minimum: 0.35, fuelKgPerNewtonSecond: 1.09e-4 },
});
