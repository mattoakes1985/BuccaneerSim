/**
 * Deterministic comparison card for the provisional FDM.
 * Reference points: AP.4744B-AN, Part III, Chapters 1 and 3.
 * These manual figures are indicated speeds at stated all-up weights; the
 * current prototype lacks the stated mass and high-lift configurations, so
 * its new ideal IAS telemetry alone cannot validate the manual cases.
 */
import { createFlightState, stepFlight, SIMULATION_STEP_SECONDS } from "../src/simulation.ts";

const neutral = { pitch: 0, roll: 0, yaw: 0, throttle: 0 };
const degrees = radians => radians * 180 / Math.PI;
const feetPerMinute = metresPerSecond => metresPerSecond * 196.8504;
const rounded = value => Math.round(value * 10) / 10;

const references = [
  ["Blown departure", "48,000 lb AUW; clean exterior; sea-level ISA", "142 KIAS unstick"],
  ["Unblown departure", "46,000 lb AUW; 15-10-10", "about 160 KIAS unstick"],
  ["Blown approach", "33,000 lb AUW; 30-20-20", "130 KIAS datum"],
  ["Unblown approach", "33,000 lb AUW; 45-10-10; airfield", "146 KIAS datum"],
];

let runway = createFlightState("runway");
let liftoff;
for (let tick = 0; tick < 3_600; tick += 1) {
  const priorGround = runway.onGround;
  runway = stepFlight(runway, { ...neutral, throttle: 1, pitch: runway.airspeedKnots > 135 ? 0.28 : 0 });
  if (priorGround && !runway.onGround) {
    liftoff = { seconds: rounded(runway.simulationTime), knotsTas: rounded(runway.airspeedKnots), knotsIas: rounded(runway.indicatedAirspeedKnots), pitchDegrees: rounded(degrees(runway.pitchRadians)) };
    break;
  }
}

let powered = createFlightState();
const poweredStart = { knotsTas: rounded(powered.airspeedKnots), knotsIas: rounded(powered.indicatedAirspeedKnots) };
for (let tick = 0; tick < 22 / SIMULATION_STEP_SECONDS; tick += 1) {
  powered = stepFlight(powered, { ...neutral, throttle: tick < 2 / SIMULATION_STEP_SECONDS ? 1 : 0 });
}

console.log("Royal Navy S.2 reference card — AP.4744B-AN, Part III");
for (const [phase, condition, reference] of references) console.log(`  ${phase}: ${condition} → ${reference}`);
console.log("\nCurrent prototype observations (120 Hz; flat sea-level runway; no wind):");
console.log(`  Runway: ${liftoff ? `${liftoff.knotsIas} KIAS / ${liftoff.knotsTas} KT TAS at ${liftoff.seconds} s, pitch ${liftoff.pitchDegrees}°` : "no lift-off within 30 s"}`);
console.log(`  Power response: ${poweredStart.knotsIas} → ${rounded(powered.indicatedAirspeedKnots)} KIAS (${poweredStart.knotsTas} → ${rounded(powered.airspeedKnots)} KT TAS) over 22 s; pitch ${rounded(degrees(powered.pitchRadians))}°; vertical speed ${Math.round(feetPerMinute(powered.verticalSpeedMps))} ft/min; altitude ${rounded(powered.altitudeMeters)} m`);
console.log("\nGrade: NOT COMPARABLE — live model has fixed provisional mass and no selectable flap/BLC/gear state. IAS is an ideal subsonic calculation without pitot installation/instrument errors; approach configuration cannot be run.");
