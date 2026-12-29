import type { AircraftDefinition } from "./types.ts";
/** Existing S.2B parameters, extracted without recalibration.
 * Published, calibrated and estimated values retain their original provenance.
 * This is not a generic aircraft model or flight-test dataset.
 */
const gravity = 9.80665;
/** Flap / aileron droop / tailplane flap, in degrees, as the Aircrew Notes write them. */
export const FLAP_SETTINGS = [
  { name: "UP", lift: 0, blowLift: 0, drag: 0, pitchMoment: 0 },
  // D2 take-off calibration includes the separate near-surface lift increment.
  { name: "15-10-10", lift: 0.17, blowLift: 0.20, drag: 0.020, pitchMoment: -0.020 },
  { name: "30-20-20", lift: 0.28, blowLift: 0.24, drag: 0.060, pitchMoment: -0.040 },
  { name: "45-10-10", lift: 0.30, blowLift: 0.24, drag: 0.090, pitchMoment: -0.060 },
  { name: "45-25-25", lift: 0.38, blowLift: 0.26, drag: 0.110, pitchMoment: -0.070 },
] as const;

// Published: 514.7 sq ft wing, 13.41 m span, two Speys totalling about 100 kN.
export const wingAreaSquareMetres = 47.83;
export const wingSpanMetres = 13.41;
export const meanChordMetres = wingAreaSquareMetres / wingSpanMetres;
export const maxThrustNewtons = 100_100;
/** 46,000 lb normal take-off weight (AP.4744B-AN, S.2). */
export const TAKEOFF_MASS_KG = 20_865;
/** Estimated mid-sortie weight for the air start. */
export const CRUISE_MASS_KG = 18_000;
/** Estimates for the game, pending an Aircrew Manual figure: internal fuel, and weight with no usable fuel.
 * Scenario weights above the latter count as fuel. Stores are not weighed separately. */
export const FUEL_CAPACITY_KG = 5_600;
export const ZERO_FUEL_MASS_KG = 13_600;
/** Estimated dry Spey fuel use, about 0.63 lb per lbf of thrust per hour. */
export const fuelKgPerNewtonSecond = 1.78e-5;
// Estimated inertias at take-off weight; scaled linearly with mass.
export const inertiaAtTakeoffKgM2 = { x: 65_000, y: 250_000, z: 295_000 };
export const throttleRatePerSecond = 0.38;
export const pitchTrimRatePerSecond = 0.18;
export const trimLimits = [-0.5, 0.8] as const;
export const pitchStiffness = 0.78;
export const elevatorPower = 0.35;
export const maximumStickGearing = 0.7;
export const gearingExponent = 0.8;
export const aileronPower = 0.12;
// Estimated gear geometry. Spring rates follow static load share, so the
// aircraft rests level, 2.48 m above the runway at take-off weight.
export const gearStaticDeflection = 0.10;
export const gearHeight = 2.48 + gearStaticDeflection;
export const noseGearX = 5.4;
export const mainGearX = -0.6;
export const mainShare = noseGearX / (noseGearX - mainGearX) / 2;
export const gearContacts = [
  { x: noseGearX, y: 0, z: gearHeight, share: 1 - 2 * mainShare },
  { x: mainGearX, y: -1.8, z: gearHeight, share: mainShare },
  { x: mainGearX, y: 1.8, z: gearHeight, share: mainShare },
];
export const bellyContacts = gearContacts.map(contact => ({ ...contact, z: 1.4 }));
export const gearStiffness = TAKEOFF_MASS_KG * gravity / gearStaticDeflection;
export const gearDamping = 2 * 0.7 * Math.sqrt(gearStiffness * TAKEOFF_MASS_KG);
export const maximumGearTravel = 0.35;
// Estimated tyre behaviour. The side limit is kept below the ratio at which the
// narrow-track, high-centre-of-gravity airframe would tip (about 0.6).
export const rollingResistance = 0.03;
export const brakingGrip = 0.45;
export const tyreSideGrip = 0.4;
/** Keyboard concession: nosewheel angle at taxi speed, washing out as speed builds. */
export const maximumSteeringRadians = 35 * Math.PI / 180;
export const steeringWashoutMps = 15;

export const liftCurve: ReadonlyArray<readonly [degrees: number, coefficient: number]> = [
  [-24, -1.02], [-16, -0.68], [-10, -0.28], [-5, 0.04], [0, 0.31], [5, 0.61],
  [10, 0.95], [14, 1.20], [17, 1.31], [20, 1.22], [25, 0.90], [32, 0.55], [40, 0.22],
];


export const buccaneerDefinition: AircraftDefinition = Object.freeze({ id: "buccaneer-s2b", FLAP_SETTINGS, wingAreaSquareMetres, wingSpanMetres, meanChordMetres, maxThrustNewtons, TAKEOFF_MASS_KG, CRUISE_MASS_KG, FUEL_CAPACITY_KG, ZERO_FUEL_MASS_KG, fuelKgPerNewtonSecond, inertiaAtTakeoffKgM2, throttleRatePerSecond, pitchTrimRatePerSecond, trimLimits, pitchStiffness, elevatorPower, maximumStickGearing, gearingExponent, aileronPower, gearStaticDeflection, gearHeight, mainGearX, gearContacts, bellyContacts, gearStiffness, gearDamping, maximumGearTravel, rollingResistance, brakingGrip, tyreSideGrip, maximumSteeringRadians, steeringWashoutMps, liftCurve });
