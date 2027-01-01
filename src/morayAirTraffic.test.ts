import { test } from "node:test";
import assert from "node:assert/strict";
import { createMorayAirTraffic } from "./morayAirTraffic.ts";
import { stepAutonomousAircraft } from "./autonomousAircraft.ts";
test("Moray traffic has unique identities and independent moving states", () => {
  const traffic = createMorayAirTraffic();
  assert.equal(traffic.length, 9);
  assert.equal(new Set(traffic.map(a => a.id)).size, 9);
  const fresh = createMorayAirTraffic();
  const patrols = traffic.filter(a => !a.state.sortie);
  assert.equal(patrols.length, 4);
  for (const a of patrols) stepAutonomousAircraft(a.state, 1);
  for (const a of patrols) assert.notEqual(a.state.north, fresh.find(b => b.id === a.id)!.state.north);
});
