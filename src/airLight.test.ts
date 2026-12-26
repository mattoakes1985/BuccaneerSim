import test from "node:test";
import assert from "node:assert/strict";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine.js";
import { Scene } from "@babylonjs/core/scene.js";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera.js";
import { Vector3 } from "@babylonjs/core/Maths/math.vector.js";
import "@babylonjs/core/Layers/glowLayer.js";
import { condensation, landscapeTexel, probeColour } from "./airLight.ts";
import { createWingVapour } from "./wingVapour.ts";
import { createFlightState } from "./simulation.ts";

test("the shared weather and ground tile has continuous seams in both directions", () => {
  for (let n = 0; n <= 32; n++) {
    const u = n / 32;
    assert.deepEqual(landscapeTexel(u, 0), landscapeTexel(u, 1));
    assert.deepEqual(landscapeTexel(0, u), landscapeTexel(1, u));
  }
});

test("the sky probe is cooler above the aircraft, dark below and brighter through cloud overhead", () => {
  const sky = probeColour(0, 1, 0, 0);
  const ground = probeColour(0, -1, 0, 0);
  assert.ok(sky[2] > sky[0] && ground[2] < sky[2]);
  assert.ok(probeColour(0, 1, 0, 1)[0] > sky[0]);
});

test("condensation tuning requires moist air and positive loading with clearance and airspeed", () => {
  assert.equal(condensation(1, 420, 80, 1), 0);
  assert.equal(condensation(-3, 420, 80, 1), 0);
  assert.equal(condensation(3, 420, 80, .6), 0);
  assert.equal(condensation(3, 420, 0, 1), 0);
  assert.equal(condensation(3, 0, 80, 1), 0);
  assert.ok(condensation(3, 230, 80, .9) > condensation(2, 230, 80, .9));
});

test("vapour trails hold on pause, hide in the cockpit, dissipate and clear on restart", () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const camera = new FreeCamera("test", new Vector3(0, 200, -25), scene);
  const trails = createWingVapour(camera, { density: () => 1 });
  const mesh = scene.getMeshByName("wingtip-vortices")!;
  const state = { ...createFlightState(), loadFactor: 3, heightAboveGroundMeters: 180, airspeedKnots: 250, onGround: false };
  try {
    assert.ok(!mesh.isEnabled());
    for (let tick = 0; tick < 30; tick++) {
      state.positionNed.x += 1;
      trails.step(state, tick / 120);
    }
    trails.draw(true);
    assert.ok(mesh.isEnabled());
    const positions = Array.from(mesh.getVerticesData("position")!);
    assert.ok(positions.every(Number.isFinite));
    const alpha = mesh.getVerticesData("color")!.filter((_, i) => i % 4 === 3);
    assert.ok(Math.max(...alpha) > 0);
    trails.draw(false);
    assert.ok(!mesh.isEnabled());
    trails.draw(true);
    assert.deepEqual(Array.from(mesh.getVerticesData("position")!), positions);
    for (let i = 0; i < 60; i++) trails.step({ ...state, loadFactor: 1 }, (i + 30) / 120);
    trails.draw(true);
    assert.ok(!mesh.isEnabled());
    trails.step(state, 1);
    trails.draw(true);
    assert.ok(mesh.isEnabled());
    trails.reset();
    trails.draw(true);
    assert.ok(!mesh.isEnabled());
  } finally {
    scene.dispose();
    engine.dispose();
  }
});
