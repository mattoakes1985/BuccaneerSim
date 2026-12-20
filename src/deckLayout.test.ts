import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { carrierAction, carrierPose, CAT_X, deckPoint, landingOffset, overDeck, WIRE_HALF } from "./carrier.ts";
import { carts, tractors, conversation, directorSignal, parking, stationPose, stations } from "./deckLayout.ts";
import { createCarrierFlight, stepFlight, neutralControls } from "./simulation.ts";

// Characterisation of the chosen parking layout, not historical dimensions.
const ship = carrierPose(0);
function clear(x: number, z: number) {
  const p = deckPoint(ship, x, z);
  if (!overDeck(ship, p.x, p.y)) return false;
  if (z > 8 && Math.abs(x - CAT_X) < 7.2) return false;
  const { along, across } = landingOffset(ship, p);
  return along > 166 || Math.abs(across) > WIRE_HALF;
}

test("all parked vertices fit on the deck outside the recovery strip and bow launch lane", () => {
  const bytes = readFileSync(new URL("../public/models/deck-aircraft.glb", import.meta.url));
  const length = bytes.readUInt32LE(12);
  const model = JSON.parse(bytes.subarray(20, 20 + length).toString());
  for (const { x, z, yaw, type } of parking) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    let low = Infinity,
      high = -Infinity,
      span = 0;
    let foldedTips = 0;
    for (const node of model.nodes) {
      if (!node.name.startsWith(type)) continue;
      const primitive = model.meshes[node.mesh].primitives[0];
      const attr = model.accessors[primitive.attributes.POSITION];
      const buffer = model.bufferViews[attr.bufferView];
      const xyz = new Float32Array(bytes.buffer, bytes.byteOffset + 28 + length + buffer.byteOffset, attr.count * 3);
      for (let i = 0; i < xyz.length; i += 3) {
        const dx = -xyz[i],
          h = xyz[i + 1],
          dz = xyz[i + 2];
        if (!clear(x + c * dx + s * dz, z - s * dx + c * dz)) assert.fail(type + " at " + x + ", " + z + " fouls deck");
        low = Math.min(low, h);
        high = Math.max(high, h);
        span = Math.max(span, Math.abs(dx));
        if (type === "buccaneer" && h > 5.45 && dz > -6) {
          // Characterise the photo-matched tip clearance above the spine.
          assert.ok(Math.abs(dx) > 0.5);
          if (Math.abs(dx) < 1.2) foldedTips |= dx < 0 ? 1 : 2;
        }
      }
    }
    assert.ok(Math.abs(low) < 0.01 && high > 5);
    if (type === "buccaneer") {
      assert.ok(Math.abs(span * 2 - 6.07) < 0.05); // Published folded span, see docs/carrier.md.
      assert.equal(foldedTips, 3);
    } else assert.ok(span < 2.6);
  }
});

test("crew routes stay on deck and clear of both lanes, including turns", () => {
  for (let frame = 0; frame < 600; frame++) {
    const time = frame / 24;
    stations.forEach((station, index) => {
      const pose = stationPose(station, index, time);
      assert.ok(clear(pose.x, pose.z), station.toString());
      if (station[3] === "walk" || station[3] === "run") {
        const next = stationPose(station, index, time + 1 / 24);
        assert.ok(Math.abs(pose.z - next.z) < (station[3] === "run" ? 3.6 : 1.34) / 24);
        assert.ok(Math.abs(Math.sin((pose.yaw - next.yaw) / 2)) < 0.11);
      }
    });
  }
});

test("the launch director follows power, release and resetting the shuttle", () => {
  const ready = createCarrierFlight("deck");
  const signal = (state: typeof ready) => directorSignal(state.carrier!, state.engineSpool);
  assert.equal(signal(ready), 0);
  let s = carrierAction(ready);
  for (let i = 0; i < 120; i++) s = stepFlight(s, neutralControls);
  assert.ok(signal(s) > 0.9 && signal(s) <= 1);
  for (let i = 0; i < 120; i++) s = stepFlight(s, neutralControls);
  assert.equal(signal(s), 2);
  assert.equal(signal(createCarrierFlight("deck")), 0);
});

test("runners accelerate, stop and return without crossing a colleague or trolley", () => {
  // Animation characterisation. Metres of clearance between centres.
  const runners = stations.flatMap((s, i) => (s[3] === "run" ? [i] : []));
  const seen = new Set<string>();
  for (let frame = 0; frame < 24 * 45; frame++) {
    const poses = stations.map((station, index) => stationPose(station, index, frame / 24));
    for (const i of runners) {
      const { x, z, yaw, pace } = poses[i];
      if (pace === 1) seen.add(i + (Math.cos(yaw) > 0 ? "+" : "-"));
      if (pace === 0) seen.add(i + "stopped");
      for (const [j, p] of poses.entries()) if (i !== j) assert.ok(Math.hypot(x - p.x, z - p.z) > 0.8);
      for (const [cx, cz] of carts) assert.ok(Math.abs(x - cx) > 0.85 || Math.abs(z - cz) > 1.25);
      for (const [cx, cz] of tractors) assert.ok(Math.abs(x - cx) > 1.4 || Math.abs(z - cz) > 2.15);
    }
  }
  assert.equal(seen.size, 3 * runners.length);
});

test("partners face each other and alternate speaking and nodding", () => {
  stations.forEach(([x, z, yaw, job], i) => {
    if (job !== "talk") return;
    const [px, pz, heading, other] = stations[i + 1];
    assert.equal(other, "reply");
    assert.ok(Math.cos(Math.atan2(px - x, pz - z) - yaw) > 0.98 && Math.cos(heading - yaw) < -0.98);
    const turns = [0, 0];
    for (let t = 0; t < 11; t += 0.1) {
      const a = conversation(i, job, t),
        b = conversation(i + 1, other, t);
      if (a.talk > 0.4 && Math.abs(b.nod) > 0.04) turns[0]++;
      if (b.talk > 0.4 && Math.abs(a.nod) > 0.04) turns[1]++;
    }
    assert.ok(turns.every((n) => n > 0));
  });
});
