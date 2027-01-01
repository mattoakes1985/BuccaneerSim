import assert from "node:assert/strict";
import test from "node:test";
import lines from "./navigatorLines.json" with { type: "json" };
import { HEIGHTS_FT, SPEEDS_KT, type PilotOrders } from "./orderedPilot.ts";
import { createPilotCalls } from "./pilotCalls.ts";

const FT = 0.3048, RAD = Math.PI / 180;
function crew() {
  const calls = createPilotCalls(), orders: PilotOrders = { heading: 0, heightFt: 2000, knots: 420 }, aim = { height: 2000 * FT, held: false, brake: false };
  const state = { altitudeMeters: 2000 * FT, airspeedKnots: 420, headingRadians: 0 };
  calls.reset(orders);
  const run = (seconds: number) => { const heard: string[] = []; for (let t = 0; t < seconds; t += 0.1) { const reply = calls.update(orders, aim, state, false, 0.1); if (reply) { heard.push(reply.caption); for (const key of reply.keys) assert.ok(key in lines, key); } } return heard; };
  return { calls, orders, aim, state, run };
}

test("he answers an order once it has settled, and says when it is done", () => {
  const { orders, aim, state, run } = crew();
  orders.heightFt = 1000;
  assert.deepEqual(run(0.4), []);
  orders.heightFt = 500; aim.height = 500 * FT;
  assert.deepEqual(run(5), ["Pilot: Going down to five hundred feet."]);
  state.altitudeMeters = 500 * FT;
  assert.deepEqual(run(5), ["Pilot: Level at five hundred."]);
  orders.knots = 300; orders.heading = -10 * RAD;
  assert.deepEqual(run(5), ["Pilot: Coming left, three five zero. Slowing down to three hundred knots."]);
  state.airspeedKnots = 302;
  assert.deepEqual(run(5), ["Pilot: That's three hundred knots."]);
});

test("when the ground stops him he says so, and again when it no longer does", () => {
  const { orders, aim, run } = crew();
  aim.held = true;
  assert.deepEqual(run(5), ["Pilot: There's high ground here. I can't fly that low yet."]);
  aim.held = false;
  assert.deepEqual(run(5), ["Pilot: We're clear of the high ground. Going back down."]);
  aim.held = true;
  assert.deepEqual(run(5), [], "not over and over");
  assert.equal(orders.heightFt, 2000);
});

test("the new talkdown speed has an honest caption without a mismatched voice take", () => {
  const { calls, orders, aim, state } = crew();
  orders.knots = 250;
  const heard = [];
  for (let i = 0; i < 30; i++) {
    const reply = calls.update(orders, aim, state, false, 0.1);
    if (reply) heard.push(reply);
  }
  assert.deepEqual(heard, [{ keys: [], caption: "Pilot: Slowing down to two fifty knots." }]);
  state.airspeedKnots = 250;
  for (let i = 0; i < 30; i++) {
    const reply = calls.update(orders, aim, state, false, 0.1);
    if (reply) heard.push(reply);
  }
  assert.equal(heard.at(-1)?.caption, "Pilot: That's two fifty knots.");
  orders.knots = 300;
  for (let i = 0; i < 30; i++) {
    const reply = calls.update(orders, aim, state, false, 0.1);
    if (reply) heard.push(reply);
  }
  assert.equal(heard.at(-1)?.caption, "Pilot: Speeding up to three hundred knots.");
});

test("following the chart or a target is not repeated back as headings", () => {
  const { calls, orders, aim, state } = crew();
  for (let i = 0; i < 100; i++) { orders.heading += 0.01; assert.equal(calls.update(orders, aim, state, true, 0.1), undefined); }
});

test("there are words for every height, speed and heading he can be given", () => {
  const { orders, state, run } = crew();
  for (const heightFt of [...HEIGHTS_FT, ...[...HEIGHTS_FT].reverse()]) { orders.heightFt = heightFt; run(4); }
  for (const knots of [...SPEEDS_KT, ...[...SPEEDS_KT].reverse()]) { orders.knots = knots; state.airspeedKnots = knots; run(6); }
  for (let h = 5; h < 360; h += 5) { orders.heading = h * RAD; run(1); }
});
