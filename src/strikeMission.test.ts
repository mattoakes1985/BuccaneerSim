import assert from "node:assert/strict";
import test from "node:test";
import { createFlightState, stepFlight, SIMULATION_STEP_SECONDS } from "./simulation.ts";
import { AIR_START } from "./scenario.ts";
import { hitRadius, createStrikeMission, releaseBomb, predictedBombImpact, stepStrikeMission } from "./strikeMission.ts";

const flatGround = () => 0;
const targets = [{ id: "alpha", motion: {north:4500,east:1000,heading:0,northMps:0,eastMps:0} }] as const;
const neutral = { pitch: 0, roll: 0, yaw: 0, throttle: 0 };

test("a bomb released on the computed cue can hit, while the gate never auto-completes", () => {
  let flight = createFlightState("airborne", 0, AIR_START);
  let mission = createStrikeMission();
  assert.equal(mission.phase, "ready");
  let cueFound = false;
  for (let tick = 0; tick < 7_200; tick += 1) {
    flight = stepFlight(flight, neutral);
    const impact = predictedBombImpact(flight, flatGround);
    const miss = impact && Math.hypot(impact.x-targets[0].motion.north,impact.y-targets[0].motion.east);
    if (miss !== null && miss < 12) {
      cueFound = true;
      mission = releaseBomb(mission, flight, flatGround);
      break;
    }
  }
  assert.equal(cueFound, true, "the short range must offer a reachable release cue");
  assert.equal(mission.phase, "falling");
  for (let tick = 0; tick < 1_200 && mission.phase === "falling"; tick += 1) mission = stepStrikeMission(mission, flatGround, SIMULATION_STEP_SECONDS,targets);
  assert.equal(mission.phase, "hit");
  assert.ok((mission.missDistanceMetres ?? Infinity) < hitRadius);
  assert.equal(releaseBomb(mission, flight, flatGround), mission, "one store cannot be released twice");
});

test("an early release misses and reset rearms the one-store mission", () => {
  const flight = createFlightState("airborne", 0, AIR_START);
  let mission = releaseBomb(createStrikeMission(), flight, flatGround);
  assert.equal(mission.phase, "falling");
  for (let tick = 0; tick < 1_200 && mission.phase === "falling"; tick += 1) mission = stepStrikeMission(mission, flatGround, SIMULATION_STEP_SECONDS,targets);
  assert.equal(mission.phase, "miss");
  assert.ok((mission.missDistanceMetres ?? 0) > 100);
  assert.equal(releaseBomb(mission, flight, flatGround), mission);
  assert.equal(createStrikeMission().phase, "ready");
});
