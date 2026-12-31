import assert from "node:assert/strict";
import test from "node:test";
import { briefingFrom, duties, flightFrom, newBriefing, readBriefing, worldStarts, type Duty, type WorldStart } from "./flightMenu.ts";
import { readPlan, setPlan } from "./missions.ts";
import { isSceneLink, worldSummary } from "./worldStore.ts";

test("every duty and start flies in the saved world, and the menu reopens on the same choices", () => {
  for (const objective of Object.keys(duties) as Duty[]) for (const start of Object.keys(worldStarts) as WorldStart[]) {
    const url = new URL("https://example.test/?region=moray&target=bravo&objective=target"), briefing = { ...newBriefing(), objective, start, loadout: 4 as const };
    // Patrols are flown in the Phantom, from an airfield.
    if (objective === "patrol") { if (start === "deck") continue; Object.assign(briefing, { aircraft: "phantom" }); }
    setPlan(url, flightFrom(briefing));
    assert.ok(!isSceneLink(url.searchParams));
    assert.deepEqual(readPlan(url.searchParams), briefing);
    assert.deepEqual(briefingFrom(readPlan(url.searchParams), newBriefing()), briefing);
  }
  const last = { ...newBriefing(), objective: "free" as const, start: "deck" as const };
  assert.deepEqual(briefingFrom({ start: "approach", objective: "ark" }, last), last);
});
test("the last flight is remembered, and damaged notes fall back", () => {
  const last = { objective: "free", start: "deck", loadout: 4, weather: "mist", sea: "rough" };
  assert.deepEqual(readBriefing(JSON.stringify(last)), last);
  assert.equal(readBriefing('{"start":"deck"}').objective, "exercise", "notes from before there were exercises");
  for (const text of [null, "", "null", "[]", "{", '{"objective":"ark","start":"toString","loadout":5,"sea":3}']) assert.deepEqual(readBriefing(text), newBriefing());
});
test("the menu reports the alert state, and calm for older saves", () => {
  const save = { version: 1, time: 90, ships: {} };
  assert.equal(worldSummary(JSON.stringify(save))!.room.alert, "normal");
  assert.equal(worldSummary(JSON.stringify({ ...save, theatre: { alert: "raised" } }))!.room.alert, "raised");
  assert.equal(worldSummary(JSON.stringify({ ...save, theatre: { alert: "odd" } }))!.room.alert, "normal");
});
