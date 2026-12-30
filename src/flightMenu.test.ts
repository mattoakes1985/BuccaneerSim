import assert from "node:assert/strict";
import test from "node:test";
import { briefingFrom, flightFrom, newBriefing, readBriefing, worldStarts, type WorldStart } from "./flightMenu.ts";
import { readPlan, setPlan } from "./missions.ts";
import { isSceneLink, worldSummary } from "./worldStore.ts";

test("every start flies in the saved world, and the menu reopens on the same choices", () => {
  for (const start of Object.keys(worldStarts) as WorldStart[]) {
    const url = new URL("https://example.test/?region=moray&target=bravo&objective=target"), briefing = { ...newBriefing(), start, loadout: 4 as const };
    setPlan(url, flightFrom(briefing));
    assert.ok(!isSceneLink(url.searchParams));
    assert.deepEqual(readPlan(url.searchParams), { ...briefing, objective: "free" });
    assert.deepEqual(briefingFrom(readPlan(url.searchParams), newBriefing()), briefing);
  }
  assert.equal(briefingFrom({ start: "approach", objective: "ark" }, { ...newBriefing(), start: "deck" }).start, "deck");
});
test("the last flight is remembered, and damaged notes fall back", () => {
  const last = { start: "deck", loadout: 4, weather: "mist", sea: "rough" };
  assert.deepEqual(readBriefing(JSON.stringify(last)), last);
  for (const text of [null, "", "null", "[]", "{", '{"start":"toString","loadout":5,"sea":3}']) assert.deepEqual(readBriefing(text), newBriefing());
});
test("the menu reports the alert state, and calm for older saves", () => {
  const save = { version: 1, time: 90, ships: {} };
  assert.equal(worldSummary(JSON.stringify(save))!.alert, "normal");
  assert.equal(worldSummary(JSON.stringify({ ...save, theatre: { alert: "raised" } }))!.alert, "raised");
  assert.equal(worldSummary(JSON.stringify({ ...save, theatre: { alert: "odd" } }))!.alert, "normal");
});
