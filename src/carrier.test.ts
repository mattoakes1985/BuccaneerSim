import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  CAT_START,
  CAT_X,
  DECK,
  FOOTPRINT,
  SCALE,
  WIRES,
  WIRE_HALF,
  carrierAction,
  carrierPose,
  deckPoint,
  deckTaxiStatus,
  deckVelocity,
  landingPoint,
  localPoint,
  overDeck,
  toggleWingFold,
  wingsExtended,
  yawRate,
} from "./carrier.ts";
import {
  createCarrierFlight,
  neutralControls,
  stepFlight,
  SIMULATION_STEP_SECONDS,
  type FlightState,
} from "./simulation.ts";
import { createTerrainStore } from "./terrain.ts";

function run(state: FlightState, seconds: number, controls = neutralControls) {
  for (let i = 0; i < Math.round(seconds / SIMULATION_STEP_SECONDS); i++) state = stepFlight(state, controls);
  return state;
}

const close = (value: number, target: number) => assert.ok(Math.abs(value - target) < 1e-6, value + " vs " + target);

test("user scale and sourced four wires fit the actual angled deck on all headings", () => {
  assert.equal(SCALE, 1.2);
  const lengths = FOOTPRINT.map((p) => p[1]);
  close(Math.max(...lengths) - Math.min(...lengths), 245 * SCALE);
  assert.equal(WIRES.length, 4);
  for (const seconds of [0, 1400, 3300, 4400]) {
    const ship = carrierPose(seconds);
    for (const along of WIRES)
      for (const across of [-WIRE_HALF, 0, WIRE_HALF]) {
        const point = landingPoint(across, along);
        const p = deckPoint(ship, point.x, point.z);
        assert.ok(overDeck(ship, p.x, p.y));
      }
    for (const [x, z] of [
      [0, -148],
      [0, 149],
      [-32, -100],
      [30, 0],
    ]) {
      const p = deckPoint(ship, x, z);
      assert.ok(!overDeck(ship, p.x, p.y));
    }
  }
});

// Characterisation of the training scenario and its approximations.
test("a full circuit stays over Moray water, including space for the bow and stern", () => {
  const manifest = JSON.parse(readFileSync(new URL("./terrainManifest.json", import.meta.url), "utf8"));
  const bytes = readFileSync(new URL("../public/terrain/overview.bin", import.meta.url));
  const store = createTerrainStore(manifest, new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2));
  for (let t = 0; t < (2 * Math.PI) / yawRate; t += 5) {
    const ship = carrierPose(t);
    for (const z of [-150, 0, 150]) {
      const p = deckPoint(ship, 0, z);
      assert.equal(store.groundHeight(p.y, p.x), 0);
    }
  }
});

test("shuttle holds on a turning ship, spools up and releases into free flight", () => {
  const state = run(createCarrierFlight("deck"), 90);
  const ship = carrierPose(state.simulationTime);
  const local = localPoint(ship, state.positionNed);
  close(local.z, CAT_START);
  close(local.x, CAT_X);
  close(state.headingRadians, ship.heading);
  assert.ok(state.wheels.every((w) => w.rollingMetres === 0));
  const power = run(carrierAction(state), 1);
  assert.equal(power.carrier?.phase, "power");
  assert.ok(power.engineSpool > 0.8);
  const shot = run(power, 2);
  assert.equal(shot.carrier?.phase, "launch");
  assert.ok(shot.wheels[1].rollingMetres > 15);
  const clear = run(shot, 4);
  assert.equal(clear.carrier?.phase, "flying");
  assert.ok(!clear.onGround && clear.altitudeMeters > DECK + 9 && clear.verticalSpeedMps > 0);
  const bank = run(clear, 1, { ...neutralControls, roll: 0.8 });
  assert.ok(bank.rollRadians > 0.1);
});

test("all four wires are reachable, with no drift after stopping and a miss if high", () => {
  for (const [height, wire] of [
    [-2, 1],
    [-1, 2],
    [0, 3],
    [1, 4],
    [4, 0],
  ]) {
    const start = createCarrierFlight("approach");
    start.positionNed.z -= height;
    const result = run(start, 28);
    assert.equal(result.carrier?.run?.wire ?? 0, wire);
    if (!wire) {
      assert.equal(result.carrier?.phase, "bolter");
      continue;
    }
    assert.equal(result.carrier?.phase, "stopped");
    const later = run(result, 12);
    const ship = carrierPose(later.simulationTime);
    const v = deckVelocity(ship, later.positionNed);
    close(v.x, later.velocityNed.x);
    close(v.y, later.velocityNed.y);
    close(result.wheels[1].rollingMetres, later.wheels[1].rollingMetres);
    assert.ok(overDeck(ship, later.positionNed.x, later.positionNed.y));
  }
});

test("a raised hook rolls through and the pilot can climb away", () => {
  const raised = carrierAction(createCarrierFlight("approach"));
  const partial = run(raised, 0.5);
  assert.ok(partial.carrier!.hookPosition > 0 && partial.carrier!.hookPosition < 1);
  const miss = run(partial, 24);
  assert.equal(miss.carrier?.phase, "bolter");
  assert.ok(miss.wheels[1].rollingMetres > 0);
  const clear = run(miss, 6, { ...neutralControls, pitch: 0.18, throttle: 1 });
  assert.ok(!clear.onGround && clear.altitudeMeters > DECK + 10 && clear.verticalSpeedMps > 0);
});

test("release preserves the stopped aircraft state and lets it taxi clear on the moving deck", () => {
  const stopped = run(createCarrierFlight("approach"), 28);
  const released = carrierAction(stopped);
  assert.equal(released.carrier?.phase, "taxi");
  assert.equal(released.carrier.run, undefined);
  assert.equal(released.carrier.hook, false);
  assert.deepEqual(released.positionNed, stopped.positionNed);
  assert.deepEqual(released.velocityNed, stopped.velocityNed);
  assert.deepEqual(released.orientation, stopped.orientation);
  assert.equal(deckTaxiStatus(released).clear, false);
  assert.equal(carrierAction(released), released);

  const rolling = run(released, 1, { ...neutralControls, throttle: 0.75, roll: 1 });
  const crossing = run(rolling, 10, { ...neutralControls, roll: 1 });
  const turning = run(crossing, 1.25, { ...neutralControls, roll: -1 });
  const clear = run(turning, 4, { ...neutralControls, throttle: -1, brakes: 1 });
  assert.equal(clear.carrier?.phase, "taxi");
  assert.equal(clear.carrier.hookPosition, 0);
  assert.ok(clear.onGround);
  assert.ok(clear.wheels[1].rollingMetres > released.wheels[1].rollingMetres + 10);
  assert.equal(deckTaxiStatus(clear).clear, true);
  assert.ok(deckTaxiStatus(clear).speed < 0.2);
});

test("catapult attachment needs a raised hook and a slow, aligned approach in the deck frame", () => {
  const cat = createCarrierFlight("deck");
  const aligned: FlightState = { ...cat, carrier: { phase: "taxi", hook: false, hookPosition: 0, elapsed: 0 } };
  const alternatives: FlightState[] = [
    { ...aligned, onGround: false },
    { ...aligned, headingRadians: aligned.headingRadians + 0.25 },
    { ...aligned, positionNed: { ...deckPoint(carrierPose(0), CAT_X + 2, CAT_START), z: aligned.positionNed.z } },
    { ...aligned, carrier: { ...aligned.carrier!, hookPosition: 0.15 } },
    { ...aligned, carrier: { ...aligned.carrier!, wingFold: { selected: false, position: 0.25 } } },
    { ...aligned, velocityNed: { ...aligned.velocityNed, x: aligned.velocityNed.x + 3 } },
  ];
  for (const state of alternatives) assert.equal(carrierAction(state), state);

  // Steer a port loop from the third wire to approach the catapult facing the bow.
  const released = carrierAction(run(createCarrierFlight("approach"), 28));
  const rolling = run(released, 1, { ...neutralControls, throttle: 0.48, roll: -1 });
  const crossing = run(rolling, 24.3, { ...neutralControls, roll: -1 });
  const turning = run(run(crossing, 3.2), 3.75, { ...neutralControls, roll: -1 });
  const approaching = run(turning, 1.4);
  const braking = run(approaching, 1, { ...neutralControls, brakes: 1, throttle: -1 });
  assert.equal(deckTaxiStatus(braking).atCat, true);
  const attached = carrierAction(braking);
  assert.equal(attached.carrier?.phase, "ready");
  assert.equal(run(carrierAction(attached), 7).carrier?.phase, "flying");
});

test("wing fold travels at the fixed step and interlocks the catapult until fully extended", () => {
  const free = createCarrierFlight("approach");
  assert.equal(toggleWingFold(free), free);
  const deck = createCarrierFlight("deck");
  const selected = toggleWingFold(deck);
  assert.equal(carrierAction(selected), selected);
  const folding = run(selected, 2);
  close(folding.carrier?.wingFold?.position ?? -1, 0.5);
  const folded = run(folding, 2.1);
  assert.equal(folded.carrier?.wingFold?.position, 1);
  assert.equal(carrierAction(folded), folded);
  const extending = run(toggleWingFold(folded), 2);
  assert.equal(carrierAction(extending), extending);
  const extended = run(extending, 2.1);
  assert.equal(wingsExtended(extended.carrier), true);
  assert.equal(carrierAction(extended).carrier?.phase, "power");

  const taxi = carrierAction(run(free, 28));
  assert.equal(toggleWingFold(taxi).carrier?.wingFold?.selected, true);
  const moving = run(taxi, 4, { ...neutralControls, throttle: 1 });
  assert.ok(deckTaxiStatus(moving).speed > 0.75);
  assert.equal(toggleWingFold(moving), moving);
});

test("landing off centre uses the extra width without catching outside the cable ends", () => {
  for (const offset of [-15, 15, 19]) {
    const start = createCarrierFlight("approach");
    start.positionNed.y += offset;
    const end = run(start, 27);
    assert.equal(!!end.carrier?.run, Math.abs(offset) < WIRE_HALF);
  }
});

test("a low ramp strike or encounter with the island ends the attempt", () => {
  const low = createCarrierFlight("approach");
  low.positionNed.z += 8;
  const miss = run(low, 25);
  assert.equal(miss.carrier?.phase, "miss");
  assert.equal(stepFlight(miss, neutralControls), miss);
  const bridge = createCarrierFlight("approach");
  bridge.positionNed = { ...deckPoint(carrierPose(0), 21, -20), z: -(DECK + 5) };
  assert.equal(stepFlight(bridge, neutralControls).carrier?.phase, "miss");
});
