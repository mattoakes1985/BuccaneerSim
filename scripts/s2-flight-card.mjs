/** Prints the model against the reference cases. See reference-cases.mjs for what this does and does not show. */
import { createFlightState, stepFlight } from "../src/simulation.ts";
import { REFERENCE_CASES, runCase, takeOff } from "./reference-cases.mjs";

const neutral = { pitch: 0, roll: 0, yaw: 0, throttle: 0 };
console.log("AP.4744B-AN (S.2) reference cases, 120 Hz, ISA sea level, no wind");
for (const reference of REFERENCE_CASES) {
  const knots = runCase(reference);
  const run = reference.kind === "takeoff" ? takeOff(reference) : null;
  console.log(`  ${reference.id} ${reference.label}: manual ${reference.referenceKnots} KIAS, model ${knots.toFixed(1)} (${(knots - reference.referenceKnots).toFixed(1)})${run ? `, ground run ${Math.round(run.runMetres)} m in ${run.seconds.toFixed(1)} s` : ""}`);
}

let level = createFlightState();
for (let tick = 0; tick < 3_600; tick += 1) level = stepFlight(level, neutral);
console.log(`\nHands-off air start, 30 s: ${level.indicatedAirspeedKnots.toFixed(0)} KIAS, altitude ${level.altitudeMeters.toFixed(1)} m (from 145), pitch ${(level.pitchRadians * 180 / Math.PI).toFixed(1)}°`);

let fast = createFlightState("airborne", 0, { speedMps: 200 });
for (let tick = 0; tick < 14_400; tick += 1) {
  // Full power, holding height with a simple pilot, to find the level speed.
  const demand = Math.max(-1, Math.min(1, -fast.verticalSpeedMps * 0.08 - (fast.altitudeMeters - 145) * 0.01 - fast.angularVelocityBody.y * 2));
  fast = stepFlight(fast, { ...neutral, throttle: 1, pitch: demand });
}
console.log(`Full-power level speed after 120 s: ${fast.indicatedAirspeedKnots.toFixed(0)} KIAS at ${fast.altitudeMeters.toFixed(0)} m (published S.2B maximum about 580 kt)`);
