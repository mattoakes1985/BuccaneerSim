import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { aircraftRegistry, DEFAULT_AIRCRAFT_ID, landingFlap, powerText } from "./aircraftRegistry.ts";
import { phantomDefinition } from "./aircraftDefinitions/phantom.ts";
import { createCruisePilot } from "./aiPilot.ts";
import { briefingFrom, chooseAircraft, flightFrom, newBriefing, offered, readBriefing } from "./flightMenu.ts";
import { landingRunways } from "./landing.ts";
import { readPlan, setPlan, type Start } from "./missions.ts";
import { allChoices } from "./missionChoices.ts";
import { regionFor } from "./regions.ts";
import { createSimulationSession } from "./simulationSession.ts";
import { neutralControls, SIMULATION_STEP_SECONDS as STEP, type FlightState } from "./simulation.ts";
import { startMoray } from "./sortie.ts";
import { createStores } from "./stores.ts";
import { isSceneLink } from "./worldStore.ts";

const ID = phantomDefinition.id, phantom = aircraftRegistry.model(ID), buccaneer = aircraftRegistry.model(DEFAULT_AIRCRAFT_ID);
const field = regionFor("moray").airfields.find(f => f.id === "lossiemouth")!, environment = { groundHeightMetres: () => field.elevation };
const deg = 180 / Math.PI;
type Model = typeof phantom;
/** Holds height at full power and gives the speed reached. */
function dash(model: Model, altitudeMetres: number, speedMps: number, lever: number, seconds: number) {
  let s: FlightState = { ...model.createFlightState("airborne", 0, { altitudeMetres, speedMps, massKg: 18_000 }), throttle: lever };
  for (let t = 0; t < seconds; t += STEP) {
    const climb = Math.max(-8, Math.min(8, (altitudeMetres - s.altitudeMeters) * 0.1));
    const wanted = s.angleOfAttackRadians + climb / Math.max(60, s.airspeedKnots * 0.5144);
    s = model.stepFlight({ ...s, fuelKg: Math.max(s.fuelKg, 500) }, { ...neutralControls, pitch: Math.max(-1, Math.min(1, 6 * (wanted - s.pitchRadians) - 1.5 * s.angularVelocityBody.y)), throttle: lever < 1 ? 0 : 1 });
  }
  return { knots: s.airspeedKnots, mach: s.airspeedKnots * 0.5144 / (altitudeMetres > 11_000 ? 295.1 : 340.3 - 0.0041 * altitudeMetres), off: Math.abs(s.altitudeMeters - altitudeMetres) };
}

test("reheat lights only when the lever is pushed on through its stop, and goes out when it comes back", () => {
  let s: FlightState = phantom.createFlightState("runway", 0);
  const push = (throttle: number, seconds: number) => { for (let t = 0; t < seconds; t += STEP) s = phantom.stepFlight(s, { ...neutralControls, throttle, brakes: 1 }); };
  while (s.throttle < phantom.dryLever) push(1, STEP);
  assert.equal(powerText(s), "100%");
  push(0, 3);
  assert.equal(s.reheat, 0, "a lever left at the stop is full dry power");
  push(1, 3);
  assert.ok(s.throttle === 1 && s.reheat! > 0.95);
  assert.equal(powerText(s), "REHEAT 100%");
  const burning = s.fuelKg; push(0, 10);
  const wet = burning - s.fuelKg; push(-1, 0.5); push(0, 3);
  assert.equal(s.reheat, 0);
  const dry = s.fuelKg; push(0, 10);
  assert.ok(wet > 4 * (dry - s.fuelKg), "reheat drinks fuel");
});

test("sourced: about Mach 1.9 at 40,000 ft in reheat, which the Buccaneer cannot approach", () => {
  const high = dash(phantom, 12_192, 500, 1, 60), low = dash(phantom, 150, 300, 1, 40), dry = dash(phantom, 150, 290, phantom.dryLever, 40), striker = dash(buccaneer, 150, 280, 1, 40);
  for (const run of [high, low, dry]) assert.ok(run.off < 60, `strayed ${run.off} m from the height`);
  assert.ok(high.mach > 1.75 && high.mach < 2.05, `Mach ${high.mach}`);
  assert.ok(low.knots > dry.knots + 60, "reheat is worth having low down");
  assert.ok(low.knots > striker.knots + 80, `${low.knots} against ${striker.knots}`);
});

test("sourced approach: 136 to 140 knots at about 11 degrees nose high, where the Buccaneer flies flatter and slower", () => {
  const s = startMoray("lossie-final", field, { northMetres: 0, eastMetres: 0, headingRadians: 0 }, 300, 0, field.runways[0], ID);
  const b = startMoray("lossie-final", field, { northMetres: 0, eastMetres: 0, headingRadians: 0 }, 300);
  assert.ok(Math.abs(s.indicatedAirspeedKnots - 140) < 2);
  assert.ok(s.angleOfAttackRadians * deg > 9 && s.angleOfAttackRadians * deg < 13, `${s.angleOfAttackRadians * deg}`);
  assert.ok(s.angleOfAttackRadians > b.angleOfAttackRadians + 3 / deg);
  assert.equal(landingFlap(s).text, "FLAP FULL");
  assert.equal(landingFlap(b).text, "FLAP 4");
  assert.equal(b.aircraft, undefined);
});

test("a hands-off final reaches the runway in one piece and she stops on it", () => {
  const stores = createStores("lossiemouth", "alpha", 0), runway = field.runways[0];
  const session = createSimulationSession(startMoray("lossie-final", field, { northMetres: 0, eastMetres: 0, headingRadians: 0 }, 300, 0, runway, ID), stores, true);
  let down = 0, rate = 0;
  const pilot = (s: FlightState) => {
    if (s.onGround) { down ||= s.simulationTime; return { ...neutralControls, throttle: -1, brakes: 1 }; }
    rate = s.verticalSpeedMps;
    return neutralControls;
  };
  for (let i = 0; i < 80 * 20 && !(down && session.flight.airspeedKnots < 2); i++) session.advance(pilot, 0.05, environment, () => field.elevation);
  const s = session.flight, north = s.positionNed.x - runway.centre[1], east = s.positionNed.y - runway.centre[0];
  assert.ok(down && s.onGround && s.airspeedKnots < 2, "she never stopped");
  assert.equal(s.lost, undefined);
  assert.ok(rate > -7, `${rate} m/s`);
  assert.equal(s.airframe?.drag ?? 0, 0);
  assert.ok(Math.abs(east * Math.sin(runway.heading) + north * Math.cos(runway.heading)) < runway.length / 2);
  assert.equal(s.aircraft, ID);
});

test("she leaves the runway sooner in reheat, and full stick does not bend her", () => {
  const run = (lever: number) => {
    let s: FlightState = phantom.createFlightState("runway", 0), from = 0;
    for (let t = 0; t < 45 && (s.onGround || s.heightAboveGroundMeters < 4); t += STEP) {
      s = phantom.stepFlight(s, { ...neutralControls, throttle: s.throttle < lever ? 1 : 0, pitch: s.indicatedAirspeedKnots > 120 ? Math.max(0, Math.min(1, (11 / deg - s.pitchRadians) * 6)) : 0 });
      from = s.positionNed.x;
    }
    assert.ok(!s.onGround);
    return from - phantom.createFlightState("runway", 0).positionNed.x;
  };
  const wet = run(1), dry = run(phantom.dryLever - 0.005);
  assert.ok(wet < 900 && dry > 1.4 * wet && dry < 1800, `${wet} m and ${dry} m`);
  let s: FlightState = phantom.createFlightState("airborne", 0, { altitudeMetres: 3000, speedMps: 280 }), most = 0;
  for (let t = 0; t < 4; t += STEP) { s = phantom.stepFlight(s, { ...neutralControls, pitch: 1 }); most = Math.max(most, s.loadFactor); }
  assert.ok(most > 5 && most < phantomDefinition.gLimits!.bendHigh, `${most} G`);
});

test("at high angles of attack the stick rolls her little and drags the nose the wrong way", () => {
  const roll = (model: Model, degrees: number) => {
    const s = model.createFlightState("airborne", 0, { altitudeMetres: 4000, speedMps: 115 });
    let now: FlightState = s, bank = 0;
    const pitch = () => Math.max(-1, Math.min(1, (degrees / deg - now.angleOfAttackRadians) * 4 + 0.3));
    for (let t = 0; t < 5; t += STEP) now = model.stepFlight(now, { ...neutralControls, pitch: pitch() });
    bank = now.rollRadians;
    for (let t = 0; t < 2; t += STEP) now = model.stepFlight(now, { ...neutralControls, pitch: pitch(), roll: 1 });
    return (now.rollRadians - bank) * deg;
  };
  const high = roll(phantom, 18), low = roll(phantom, 6);
  assert.ok(high < 25 && low > 3 * high, `${high} and ${low} degrees`);
});

test("the cruise pilot holds her without reheat", () => {
  let s: FlightState = phantom.createFlightState("airborne", 0, { altitudeMetres: 2000, speedMps: 200 });
  const pilot = createCruisePilot(s);
  for (let t = 0; t < 40; t += STEP) s = phantom.stepFlight(s, pilot(s));
  assert.ok(Math.abs(s.altitudeMeters - 2000) < 60 && Math.abs(s.airspeedKnots - 200 / 0.51444) < 20 && !s.reheat);
});

test("the menu and links offer her only what she can do", () => {
  const chosen = chooseAircraft({ ...newBriefing(), start: "deck" }, "phantom");
  assert.deepEqual([chosen.aircraft, chosen.start, chosen.objective], ["phantom", "runway", "exercise"]);
  assert.ok(offered(chosen, "exercise") && !offered(chosen, "deck") && offered(chosen, "kinloss") && offered(newBriefing(), "exercise"));
  assert.deepEqual(readBriefing(JSON.stringify(chosen)), chosen);
  const url = new URL("https://example.test/?region=moray");
  setPlan(url, flightFrom(chosen));
  assert.equal(url.searchParams.get("aircraft"), "phantom");
  assert.ok(!isSceneLink(url.searchParams), "she flies in the same lasting world");
  assert.deepEqual(briefingFrom(readPlan(url.searchParams), newBriefing()), chosen);
  setPlan(url, flightFrom(chooseAircraft(chosen, "buccaneer")));
  assert.ok(!url.searchParams.has("aircraft") && !("aircraft" in readPlan(url.searchParams)));
  for (const start of ["deck", "approach"] as Start[]) assert.equal(readPlan(new URLSearchParams({ aircraft: "phantom", start, objective: "ark" })).start, "runway");
});

test("she is not sent to bomb ships or land on Ark Royal", () => {
  const choices = (loadout: 0 | 8) => allChoices({ stores: createStores("free", "alpha", loadout), contacts: [], runways: landingRunways(field), carrier: true }).map(c => c.key);
  assert.ok(choices(8).includes("ark"));
  assert.deepEqual(choices(0), ["field:lossiemouth"]);
});

test("the model has every part that the game moves or hides", () => {
  const file = readFileSync("public/models/phantom-patrol.glb"), names = JSON.parse(file.toString("utf8", 20, 20 + file.readUInt32LE(12))).nodes.map((n: { name: string }) => n.name);
  for (const part of ["tanks", "pylons", "sidewinders", "sparrows", "mainGearL", "mainGearR", "noseGear", "stabilator", "rudder"]) assert.ok(names.includes(part), part);
});
