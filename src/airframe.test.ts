import { AIRFRAME_SHIFT, AIRFRAME_YAW, bayStations } from "./bombBay.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Ray } from "@babylonjs/core/Culling/ray.js";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine.js";
import { Scene } from "@babylonjs/core/scene.js";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader.js";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector.js";
import "@babylonjs/loaders/glTF/2.0/index.js";
import { bindAirframe } from "./airframe.ts";
import { createCarrierFlight, createFlightState, neutralControls, selectConfiguration, stepFlight } from "./simulation.ts";

const engine = new NullEngine();
const scene = new Scene(engine);
const bytes = readFileSync(new URL("../public/models/buccaneer-rigged.glb", import.meta.url));
const container = await LoadAssetContainerAsync(new Uint8Array(bytes), scene, { pluginExtension: ".glb" });
const pose = bindAirframe(container.transformNodes);
const clean = { ...createFlightState(), elevator: 0 };
const joint = (name: string) => container.transformNodes.find(node => node.name === name)!;
const angle = (name: string) => joint(name).rotationQuaternion!.toEulerAngles().x * 180 / Math.PI;
function point(name: string, x = 0, y = 0, z = 0) {
  return Vector3.TransformCoordinates(new Vector3(-x, y, z), joint(name).computeWorldMatrix(true));
}
function vertices(name: string) {
  const mesh = joint(name).getChildMeshes(true)[0];
  const xyz = mesh.getVerticesData("position")!;
  const matrix = mesh.computeWorldMatrix(true);
  const result = [];
  for (let i = 0; i < xyz.length; i += 3) {
    result.push(Vector3.TransformCoordinates(Vector3.FromArray(xyz, i), matrix));
  }
  return result;
}
test.after(() => {
  scene.dispose();
  engine.dispose();
});

test("right stick raises the right aileron, aft stick raises the tail's trailing edge, right pedal moves rudder right", () => {
  pose({ ...clean, aileron: 1, elevator: 1, rudder: 1 });
  assert.ok(point("aileronR", 0, 0, -.7).y > point("aileronR").y);
  assert.ok(point("aileronL", 0, 0, -.7).y < point("aileronL").y);
  assert.ok(point("rudder", 0, 0, -.6).x > 0);
  assert.ok(point("tailFlapR").y > 2.58);
  assert.ok(Math.abs(angle("tailplane") - 19) < .001);
});

test("wing flap continues down while droop and upward tail flap reduce between detents 2 and 3", () => {
  const read = (flapPosition: number) => {
    pose({ ...clean, flapPosition });
    return [angle("flapR"), angle("aileronR"), angle("tailFlapR")];
  };
  const a = read(2), b = read(2.5), c = read(3);
  assert.ok(a[0] > b[0] && b[0] > c[0]);
  assert.ok(a[1] < b[1] && b[1] < c[1] && c[1] < 0);
  assert.ok(a[2] > b[2] && b[2] > c[2] && c[2] > 0);
});

test("the loaded wing panels fold up with their ailerons and outer flaps", () => {
  const deck = createCarrierFlight("deck");
  pose(deck);
  const extended = point("aileronR", 2, 0, 0);
  assert.ok(extended.x > 5);
  const folded = { ...deck, carrier: { ...deck.carrier!, wingFold: { selected: true, position: 1 } } };
  pose(folded);
  for (const side of ["L", "R"] as const) {
    const sign = side === "L" ? -1 : 1;
    const tip = point("aileron" + side, sign * 2, 0, 0);
    assert.ok(tip.y > 2 && Math.abs(tip.x) < 2.72);
    assert.equal(joint("outerFlap" + side).parent, joint("wingFold" + side));
    assert.equal(joint("flap" + side).parent, joint("wingFold" + side).parent);
  }
  pose(deck);
  assert.ok(Vector3.Distance(extended, point("aileronR", 2, 0, 0)) < 1e-6);
});

test("brake petals open symmetrically to 144° included, with links meeting both clevises", () => {
  for (const airbrakePosition of [0, .2, .5, 1, .9, 0]) {
    pose({ ...clean, airbrakePosition });
    for (const [side, sign] of [["L", -1], ["R", 1]] as const) {
      const petal = "brake" + side;
      const tip = point(petal, -.39 * sign, .02, -.805);
      assert.ok(Vector3.Distance(tip, point("link" + side, 0, 0, -.5)) < .001);
      const axis = point(petal, 0, 0, -1).subtract(point(petal));
      assert.ok(Math.abs(Math.atan2(sign * axis.x, -axis.z) * 180 / Math.PI - 72 * airbrakePosition) < .001);
    }
  }
});

test("the shipped gear sweeps continuously, keeps main tyres apart and the nose door opens first", () => {
  let previous = point("fixed");
  for (let i = 0; i <= 100; i++) {
    pose({ ...clean, gearPosition: i / 100 });
    for (const side of ["L", "R"]) {
      const pistonEnd = point("piston" + side, 0, -.82);
      assert.ok(Vector3.Distance(pistonEnd, point("fork" + side)) < .001);
      assert.ok(joint("piston" + side).scaling.y > 0);
    }
    const left = vertices("wheelL"), right = vertices("wheelR");
    assert.ok(Math.max(...left.map(v => v.x)) < Math.min(...right.map(v => v.x)));
    const hub = point("wheelR");
    // Characterisation of this rig at 1% steps, including the old visibility switch.
    if (i) assert.ok(Vector3.Distance(hub, previous) < .07);
    previous = hub;
    if (i === 0) {
      assert.ok(hub.y > -.6 && hub.x > 1.2 && point("noseWheel").z < 4.1);
      for (const side of ["L", "R"]) {
        const door = joint("door" + side).getChildMeshes(true)[0];
        door.computeWorldMatrix(true);
        for (const vertex of vertices("leg" + side)) {
          const ray = new Ray(vertex.add(new Vector3(0, -2, 0)), Vector3.Up());
          const hit = ray.intersectsMesh(door);
          assert.ok(hit.hit && hit.distance < 2, "stowed main strut should be above its door");
        }
      }
    }
    if (i === 10) {
      assert.ok(Math.abs(angle("noseLeg") - 87) < .01);
      assert.ok(Math.abs(joint("noseDoor").rotationQuaternion!.z) < .72);
    }
  }
  assert.ok(previous.y < -2 && point("noseWheel").z > 4.9);
});

test("gear reversals sample the same pose and resets leave no residual rotation", () => {
  let flight = selectConfiguration(clean, { gearDown: true });
  const tick = (n: number) => {
    for (let i = 0; i < n; i++) flight = stepFlight(flight, neutralControls);
    pose(flight);
    return point("wheelL");
  };
  const mid = tick(225);
  tick(100);
  flight = selectConfiguration(flight, { gearDown: false });
  assert.ok(Vector3.Distance(tick(100), mid) < 1e-5);
  pose(clean);
  assert.ok(Math.abs(angle("tailplane")) < .001);
  assert.ok(point("wheelL").y > -.6);
});

test("wheel bottoms meet the runway at rest, then steering and rolling track ground contact", () => {
  const start = createFlightState("runway");
  pose(start);
  for (const wheel of ["noseWheel", "wheelL", "wheelR"]) {
    assert.ok(Math.abs(Math.min(...vertices(wheel).map(v => v.y)) + start.heightAboveGroundMeters) < .01);
  }
  const taxi = stepFlight({ ...start, velocityNed: { x: 6, y: 0, z: 0 } }, { ...neutralControls, roll: .5 });
  pose(taxi);
  assert.ok(taxi.wheels[0].steer > 0 && taxi.aileron === 0);
  assert.ok(point("noseFork", 0, 0, 1).x > point("noseFork").x);
  assert.ok(angle("wheelL") > 0 && angle("noseWheel") > angle("wheelL"));
});

test("both running fan streaks rotate with spool, freeze on pause and reset with the flight", () => {
  const sample = (simulationTime: number, engineSpool: number) => {
    pose({ ...clean, simulationTime, engineSpool });
    return ["fanL", "fanR"].map(name => joint(name).rotationQuaternion!.z);
  };
  const start = sample(0, 0);
  const idle = sample(.1, 0);
  assert.ok(idle.every(value => Math.abs(value) > 0));
  assert.deepEqual(sample(.1, 1), idle);
  assert.deepEqual(sample(0, 1), start);
  const fast = sample(.1, 1);
  assert.ok(fast.every((value, i) => Math.abs(value) > Math.abs(idle[i])));
  for (const side of ["L", "R"]) {
    const hub = point("fan" + side);
    assert.ok(hub.z > 2.604 && hub.z < 2.62);
    assert.ok(vertices("fan" + side).every(v => Vector3.Distance(hub, v) < .52));
  }
});

test("the actual parked meshes use metre scale and meet the apron at wheel height", async () => {
  // Reference dimensions in docs/airfields.md. Tolerances characterise the game meshes.
  for (const [file, span, length] of [
    ["nimrod-mr2", 35, 38.63],
    ["shackleton-mr3", 36.52, 28.25],
    ["sea-king-har3", 18.12, 20.45],
  ] as const) {
    const data = readFileSync(new URL("../public/models/" + file + ".glb", import.meta.url));
    const model = await LoadAssetContainerAsync(new Uint8Array(data), scene, { pluginExtension: ".glb" });
    try {
      const bounds = model.rootNodes[0].getHierarchyBoundingVectors(true);
      const size = bounds.max.subtract(bounds.min);
      assert.ok(Math.abs(bounds.min.y) < .01, file + " wheel contact");
      assert.ok(Math.abs(size.x - span) < .1 && Math.abs(size.z - length) < .1, file + " footprint");
      if (file === "nimrod-mr2") {
        const buc = container.rootNodes[0].getHierarchyBoundingVectors(true);
        assert.ok(Math.abs(size.z / (buc.max.z - buc.min.z) - 2) < .02);
      }
    } finally {
      model.dispose();
    }
  }
});

test("painted bay turns through 180 degrees and the exposed mounts match all four release origins", () => {
  pose(clean, 0);
  const shut = vertices("bombBay");
  const pivot = point("bombBay");
  assert.ok(shut.some(v => v.y < -1.3));
  pose(clean, .5);
  assert.ok(Math.abs(joint("bombBay").rotationQuaternion!.z + Math.SQRT1_2) < 1e-6);
  pose(clean, 1);
  const open = vertices("bombBay");
  for (let i = 0; i < open.length; i++) {
    assert.ok(Math.abs(open[i].y + shut[i].y - 2 * pivot.y) < 1e-6);
    assert.ok(Math.abs(open[i].x + shut[i].x - 2 * pivot.x) < 1e-6);
    assert.equal(open[i].z, shut[i].z);
  }
  for (const { mount, x, y, z } of bayStations) {
    const v = point("bombBay", -mount.x, mount.y, mount.z);
    v.x += AIRFRAME_SHIFT;
    const released = Vector3.TransformCoordinates(v, Matrix.RotationY(AIRFRAME_YAW));
    assert.ok(Vector3.Distance(released, new Vector3(y, -z, x)) < 1e-6);
  }
  pose(clean);
  assert.deepEqual(vertices("bombBay"), shut);
});
