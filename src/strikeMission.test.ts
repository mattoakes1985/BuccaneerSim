import assert from "node:assert/strict";
import test from "node:test";
import { createFlightState, stepFlight, SIMULATION_STEP_SECONDS } from "./simulation.ts";
import { AIR_START } from "./scenario.ts";
import { STRIKE_TARGET, createStrikeMission, releaseBomb, releaseCueMetres, stepStrikeMission } from "./strikeMission.ts";

const flatGround = () => 0;
const neutral = { pitch: 0, roll: 0, yaw: 0, throttle: 0 };

test("a bomb released on the computed cue can hit, while the gate never auto-completes", () => {
  let flight = createFlightState("airborne", 0, AIR_START);
  let mission = createStrikeMission();
  assert.equal(mission.phase, "ready");
  let cueFound = false;
  for (let tick = 0; tick < 7_200; tick += 1) {
    flight = stepFlight(flight, neutral);
    const miss = releaseCueMetres(flight, flatGround);
    if (miss !== null && miss < 12) {
      cueFound = true;
      mission = releaseBomb(mission, flight, flatGround);
      break;
    }
  }
  assert.equal(cueFound, true, "the short range must offer a reachable release cue");
  assert.equal(mission.phase, "falling");
  for (let tick = 0; tick < 1_200 && mission.phase === "falling"; tick += 1) mission = stepStrikeMission(mission, flatGround, SIMULATION_STEP_SECONDS);
  assert.equal(mission.phase, "hit");
  assert.ok((mission.missDistanceMetres ?? Infinity) < STRIKE_TARGET.radiusMetres);
  assert.equal(releaseBomb(mission, flight, flatGround), mission, "one store cannot be released twice");
});

test("an early release misses and reset rearms the one-store mission", () => {
  const flight = createFlightState("airborne", 0, AIR_START);
  let mission = releaseBomb(createStrikeMission(), flight, flatGround);
  assert.equal(mission.phase, "falling");
  for (let tick = 0; tick < 1_200 && mission.phase === "falling"; tick += 1) mission = stepStrikeMission(mission, flatGround, SIMULATION_STEP_SECONDS);
  assert.equal(mission.phase, "miss");
  assert.ok((mission.missDistanceMetres ?? 0) > 100);
  assert.equal(releaseBomb(mission, flight, flatGround), mission);
  assert.equal(createStrikeMission().phase, "ready");
});
