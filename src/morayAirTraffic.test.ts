import { test } from "node:test";
import assert from "node:assert/strict";
import { createMorayAirTraffic } from "./morayAirTraffic.ts";
import { stepAutonomousAircraft } from "./autonomousAircraft.ts";
test("Moray traffic has unique identities and independent moving states", () => {
  const traffic = createMorayAirTraffic();
  assert.equal(traffic.length, 3);
  assert.equal(new Set(traffic.map(a => a.id)).size, 3);
  const fresh = createMorayAirTraffic();
  for (const a of traffic) stepAutonomousAircraft(a.state, 1);
  for (let i=0;i<traffic.length;i++) assert.notEqual(traffic[i].state.north, fresh[i].state.north);
});
