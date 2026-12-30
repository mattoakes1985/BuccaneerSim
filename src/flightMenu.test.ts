import assert from "node:assert/strict";
import test from "node:test";
import { briefingFrom, drills, flightFrom, newBriefing, readBriefing, worldStarts, type DrillId, type WorldStart } from "./flightMenu.ts";
import { readPlan, setPlan } from "./missions.ts";
import { isSceneLink, worldSummary } from "./worldStore.ts";

const link = (briefing: Parameters<typeof flightFrom>[0]) => {
  const url = new URL("https://example.test/?region=moray&training=1&target=bravo"), { area, plan } = flightFrom(briefing);
  setPlan(url, plan);
  return { params: url.searchParams, area, plan };
};

test("flights in the lasting world use the save, whatever was flown before", () => {
  for (const start of Object.keys(worldStarts) as WorldStart[]) {
    const { params, area } = link({ ...newBriefing(), start });
    assert.equal(area, "moray");
    assert.ok(!isSceneLink(params));
    assert.deepEqual(readPlan(params), { start, objective: "free", loadout: 8, weather: "broken", sea: "breeze" });
  }
});
test("training flights leave the save alone, and the menu reopens on the same drill", () => {
  for (const drill of Object.keys(drills) as DrillId[]) {
    const briefing = { ...newBriefing(), page: "training" as const, drill }, { params, area } = link(briefing), plan = readPlan(params);
    assert.ok(isSceneLink(params), drill);
    assert.equal(plan.objective, drills[drill].plan.objective);
    assert.deepEqual(briefingFrom(plan, area, newBriefing()), briefing);
  }
});
test("the last flight is remembered, and damaged notes fall back", () => {
  const last = { page: "training", start: "deck", drill: "ark", loadout: 4, weather: "mist", sea: "rough" };
  assert.deepEqual(readBriefing(JSON.stringify(last)), { ...last, page: "world" });
  for (const text of [null, "", "null", "[]", "{", '{"start":"toString","loadout":5,"sea":3}']) assert.deepEqual(readBriefing(text), newBriefing());
});
test("the menu reports the alert state, and calm for older saves", () => {
  const save = { version: 1, time: 90, ships: {} };
  assert.equal(worldSummary(JSON.stringify(save))!.alert, "normal");
  assert.equal(worldSummary(JSON.stringify({ ...save, theatre: { alert: "raised" } }))!.alert, "raised");
  assert.equal(worldSummary(JSON.stringify({ ...save, theatre: { alert: "odd" } }))!.alert, "normal");
});
