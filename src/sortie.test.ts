import { headingText } from "./navigator.ts";
import { offset } from "./airfieldGeometry.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { starts, objectives, readPlan, setPlan, type Start, type Objective } from "./missions.ts";
import { startMoray, runwayApproach, runwayReadout } from "./sortie.ts";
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
    // A patrol is the Phantom's, which has neither the carrier nor the stores.
    for (const objective of (Object.keys(objectives) as Objective[]).filter(o => o !== "patrol")) {
      const url = new URL("https://example.test/?region=moray&carrier=deck");
      setPlan(url, { start, objective });
      assert.deepEqual(readPlan(url.searchParams), { start, objective });
      const flight = spawn(start);
      assert.ok(flight.carrier);
      const nav = createNavRadio(region.airfields, field);
      const stores = createStores(objective);
      assert.equal(stores.remaining, 8);
      stores.mark = { name: "Unidentified", bearing: 1, nm: 9 };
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
  assert.equal(stores.remaining, 8);
  f = carrierAction(f);
  for (let i = 0; i < 2400 && f.carrier!.phase !== "flying"; i++) {
    releaseStores(stores, f, sea);
    f = stepFlight(f, neutralControls);
  }
  assert.equal(stores.remaining, 8);
  for (let i = 0; i < 100; i++) f = stepFlight(f, neutralControls);
  assert.equal(f.carrier?.phase, "flying");
  releaseStores(stores, f, sea);
  assert.equal(stores.remaining, 7);
  assert.equal(f.carrier?.hook, false);
  stores.objective = "ark";
  f = carrierAction(f);
  assert.equal(f.carrier?.hook, true);
  stores.objective = "free";
  for (let i = 0; i < 600; i++) stepStores(stores, f, sea);
  assert.equal(stores.remaining, 7);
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
  const nav = createNavRadio(region.airfields, field, "guided"),
    stores = createStores("lossiemouth");
  const calls: string[] = [];
  for (let i = 0; i < 7200 && !f.onGround; i++) {
    f = stepFlight(f, neutralControls, env);
    if (i % 6 === 0 || f.onGround) {
      const reply = nav.update(f, stores, null);
      if (reply) calls.push(reply.keys[0]);
    }
  }
  assert.deepEqual(
    calls.filter((k) => !k.startsWith("stable")),
    ["onFinal", "landingSpeed", "twoKm", "km", "halfKm", "threshold", "roundOut", "touchdown"],
  );
  assert.match(runwayReadout(f, runwayApproach(f, field), headingText).text, /M LEFT · BRAKE/);
  assert.ok(runwayApproach(f, field).onRunway);
  assert.equal(f.carrier!.phase, "flying");
});
test("navigator follows the pilot's new task without repeating the previous leg", () => {
  const f = spawn("airborne"),
    nav = createNavRadio(region.airfields, field);
  const stores = createStores("free");
  stores.training = true;
  const update = () => nav.update(f, stores, strikeGuide(stores, f, sea));
  assert.equal(update(), null);
  for (const [objective, match] of [
    ["ark", /^ark/],
    ["target", /^target/],
    ["lossiemouth", /^downwind/],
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

// Characterisation of the Lossiemouth practice route and intercom tolerances.
function approachPoint(range: number, right: number) {
  const f = spawn("lossie-final");
  const r = field.runways[0];
  const [east, north] = offset(r.centre, r.heading, -r.length / 2 + 300 - range, right);
  f.positionNed.y = east;
  f.positionNed.x = north;
  f.altitudeMeters = field.elevation + 2.58 + range * Math.tan(Math.PI / 60);
  return f;
}

test("the runway 05 join works from either side and the first NAV fix matches the HUD", () => {
  for (const side of [-1, 1]) {
    const f = approachPoint(-9000, side * 5000);
    const a = runwayApproach(f, field);
    assert.equal(a.leg, "downwind");
    const nav = createNavRadio(region.airfields, field);
    const answer = nav.ask("lossiemouth", f, createStores("lossiemouth"));
    assert.equal(answer.caption, runwayReadout(f, a, headingText).text);
    assert.equal(runwayApproach(approachPoint(5000, side * 3600), field).leg, "baseLeg");
    const turn = approachPoint(5500, side * 950);
    turn.headingRadians -= (side * Math.PI) / 2;
    assert.equal(runwayApproach(turn, field).leg, "turnIn");
    assert.ok(runwayApproach(approachPoint(5000, side * 350), field).final);
  }
});
test("both sides get a spoken corrective heading, then the turn call stops when established", () => {
  for (const side of [-1, 1]) {
    const f = approachPoint(2500, side * 80);
    const a = runwayApproach(f, field);
    const nav = createNavRadio(region.airfields, field);
    const stores = createStores("lossiemouth");
    const call = nav.update(f, stores, null)!;
    assert.deepEqual(call.keys.slice(0, 2), [side > 0 ? "left" : "right", "bearing"]);
    assert.ok(call.caption.includes(headingText(a.course) + "°"));
    assert.ok((a.course - f.headingRadians) * side < 0);
    f.headingRadians = a.course;
    f.simulationTime = 10;
    assert.equal(nav.update(f, stores, null), null);
  }
});
test("approach calls cover configuration, speed, slope and a missed approach without claiming a landing on spawn", () => {
  const report = (f: ReturnType<typeof spawn>) =>
    createNavRadio(region.airfields, field).update(f, createStores("lossiemouth"), null)?.keys[0];
  const f = spawn("lossie-final");
  assert.equal(report(spawn("runway")), undefined);
  assert.equal(report({ ...f, gearDown: false }), "fieldGear");
  assert.equal(report({ ...f, flapSetting: 2 }), "flaps");
  assert.equal(report({ ...f, blow: false }), "checkBlow");
  assert.equal(report({ ...f, indicatedAirspeedKnots: 170 }), "tooFast");
  assert.equal(report({ ...f, indicatedAirspeedKnots: 110 }), "tooSlow");
  assert.equal(report({ ...f, altitudeMeters: f.altitudeMeters + 15 }), "abovePath");
  assert.equal(report({ ...f, altitudeMeters: f.altitudeMeters - 15 }), "belowPath");
  assert.equal(report({ ...approachPoint(350, 0), gearDown: false }), "around");
  assert.equal(report(approachPoint(200, 50)), "around");
});

test("a gear reminder still leaves room for speed guidance and an overshoot never becomes a flare with the gear up", () => {
  const nav = createNavRadio(region.airfields, field);
  const stores = createStores("lossiemouth");
  const f = { ...spawn("lossie-final"), gearDown: false, indicatedAirspeedKnots: 163 };
  assert.equal(nav.update(f, stores, null)?.keys[0], "fieldGear");
  f.simulationTime += 4.5;
  assert.equal(nav.update(f, stores, null)?.keys[0], "tooFast");
  const over = { ...approachPoint(-20, 0), gearDown: false };
  const a = runwayApproach(over, field);
  assert.ok(a.goAround && !a.flare);
});
