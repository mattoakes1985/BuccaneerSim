import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { carrierAction, carrierPose, CAT_X, deckPoint, landingOffset, overDeck, WIRE_HALF } from "./carrier.ts";
import { directorSignal, parking, stationPose, stations } from "./deckLayout.ts";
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
      if (station[3] === "walk") {
        const next = stationPose(station, index, time + 1 / 24);
        assert.ok(Math.abs(pose.z - next.z) < 0.052);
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
