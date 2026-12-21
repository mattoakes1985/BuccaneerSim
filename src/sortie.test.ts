import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { starts, objectives, readPlan, setPlan, type Start, type Objective } from "./missions.ts";
import { startMoray, runwayApproach } from "./sortie.ts";
import { carrierAction } from "./carrier.ts";
import { AIR_START, region } from "./scenario.ts";
import { createNavRadio } from "./navRadio.ts";
import { neutralControls, stepFlight } from "./simulation.ts";
import { createStores, releaseStores, stepStores, strikeGuide } from "./stores.ts";
import { createTerrainStore } from "./terrain.ts";

const field = region.airfields[0];
const spawn = (start: Start) => startMoray(start, field, AIR_START);
const sea = () => 0;

test("all 20 briefing combinations keep the carrier, stores and all navigator fixes", () => {
  for (const start of Object.keys(starts) as Start[])
    for (const objective of Object.keys(objectives) as Objective[]) {
      const url = new URL("https://example.test/?region=moray&carrier=deck");
      setPlan(url, { start, objective });
      assert.deepEqual(readPlan(url.searchParams), { start, objective });
      const flight = spawn(start);
      assert.ok(flight.carrier);
      const nav = createNavRadio(region.airfields, field);
      const stores = createStores(objective);
      assert.equal(stores.remaining, 4);
      for (const destination of ["ark", "lossiemouth", "target", "kinloss"] as const) {
        assert.notEqual(nav.ask(destination, flight, stores).keys[0], "nothing");
      }
      assert.equal(stores.objective, objective);
    }
  assert.equal(spawn("airborne").altitudeMeters, 304.8);
  assert.equal(readPlan(new URLSearchParams("carrier=approach")).objective, "ark");
  assert.equal(readPlan(new URLSearchParams("start=bad")).start, "airborne");
});
test("catapult launch, airborne release and hook remain independent across objective changes", () => {
  let f = spawn("deck");
  const stores = createStores();
  releaseStores(stores, f, sea);
  assert.equal(stores.remaining, 4);
  f = carrierAction(f);
  for (let i = 0; i < 2400 && f.carrier!.phase !== "flying"; i++) {
    releaseStores(stores, f, sea);
    f = stepFlight(f, neutralControls);
  }
  assert.equal(stores.remaining, 4);
  for (let i = 0; i < 100; i++) f = stepFlight(f, neutralControls);
  assert.equal(f.carrier?.phase, "flying");
  releaseStores(stores, f, sea);
  assert.equal(stores.remaining, 3);
  assert.equal(f.carrier?.hook, false);
  stores.objective = "ark";
  f = carrierAction(f);
  assert.equal(f.carrier?.hook, true);
  stores.objective = "free";
  for (let i = 0; i < 600; i++) stepStores(stores, f, sea);
  assert.equal(stores.remaining, 3);
  assert.equal(stores.objective, "free");
  assert.equal(stores.rounds[0].phase, "miss");
});
test("Lossiemouth final reaches the actual runway with neutral inputs and deck contacts enabled", () => {
  const data = (name: string) =>
    new Int16Array(readFileSync(new URL("../public/terrain/" + name + ".bin", import.meta.url)).buffer);
  const store = createTerrainStore(region.manifest, data("overview"), undefined, region.airfields);
  for (const x of [9, 10]) for (const z of [9, 10]) store.detail.set(x + 16 * z, data("c_" + x + "_" + z));
  const env = { groundHeightMetres: (n: number, e: number) => store.groundHeight(e, n) };
  let f = spawn("lossie-final");
  assert.ok(runwayApproach(f, field).final);
  for (let i = 0; i < 7200 && !f.onGround; i++) f = stepFlight(f, neutralControls, env);
  assert.ok(runwayApproach(f, field).onRunway);
  assert.equal(f.carrier!.phase, "flying");
});
test("navigator follows the pilot's new task without repeating the previous leg", () => {
  const f = spawn("airborne"),
    nav = createNavRadio(region.airfields, field);
  const stores = createStores("free");
  const update = () => nav.update(f, stores, strikeGuide(stores, f, sea));
  assert.equal(update(), null);
  for (const [objective, match] of [
    ["ark", /^ark/],
    ["target", /^target/],
    ["lossiemouth", /^lossiemouth/],
  ] as const) {
    stores.objective = objective;
    assert.match(update()!.keys[0], match);
  }
  stores.objective = "free";
  assert.equal(update(), null);
});

test("briefed ship survives a reload and unrecognised contacts fall back to Alpha", () => {
  const url = new URL("https://example.test/?region=moray");
  setPlan(url, { objective: "target", start: "deck", target: "bravo" });
  const plan = readPlan(url.searchParams);
  assert.equal(createStores(plan.objective, plan.target).selected, "bravo");
  url.searchParams.set("target", "constructor");
  assert.equal(readPlan(url.searchParams).target, undefined);
});
