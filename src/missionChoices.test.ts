import assert from "node:assert/strict";
import test from "node:test";
import { allChoices, pointChoices, taskPoint, type Situation } from "./missionChoices.ts";
import { landingRunways } from "./landing.ts";
import { readPlan } from "./missions.ts";
import { createNavRadio } from "./navRadio.ts";
import { AIR_START, BASE, region } from "./scenario.ts";
import { createFlightState } from "./simulation.ts";
import { CRUISER_ID, createCruiser } from "./sovietCruiser.ts";
import { byPlot, createStores, strikeGuide } from "./stores.ts";

const runways = region.airfields.flatMap(f => landingRunways(f));
const ship = { id: CRUISER_ID, name: "Unidentified", friendly: false, surface: true, north: 0, east: 0, time: 0, rangeNm: 12.4 };
const bear = { id: "aircraft:bear-1", name: "Unidentified", friendly: false, altitudeFt: 9000, north: 0, east: 0, time: 0, rangeNm: 3 };
const sabre = { ...bear, id: "sabre", name: "Sabre One", friendly: true };
const situation = (stores = createStores("free"), contacts: Situation["contacts"] = []): Situation => ({ stores, contacts, runways, carrier: true });
const labels = (s: Situation) => allChoices(s).map(c => c.label);

test("a normal flight offers places to land and reported ships, and no practice ships", () => {
  assert.equal(readPlan(new URLSearchParams("region=moray")).objective, "free");
  assert.deepEqual(labels(situation()), ["LAND ON ARK ROYAL", "LAND AT LOSSIEMOUTH", "LAND AT KINLOSS", "LAND AT INVERNESS"]);
  const seen = labels(situation(undefined, [bear, sabre, ship]));
  assert.equal(seen[0], "INVESTIGATE UNIDENTIFIED · 12 NM", "a ship to find comes first");
  assert.equal(seen.at(-1), "STEER TO UNIDENTIFIED · 3 NM", "an aircraft is only something to steer to");
  assert.ok(!seen.some(l => /ALPHA|BRAVO|CHARLIE|SABRE/.test(l)));
});

test("a training flight offers the practice ships and says when one is out", () => {
  const stores = createStores("target", "bravo");
  stores.ships[1].hitAt = stores.ships[1].disabledAt = 1;
  const strikes = allChoices(situation(stores)).filter(c => c.task?.kind === "strike");
  assert.deepEqual(strikes.map(c => [c.label, c.current]), [["PRACTISE ON ALPHA", false], ["PRACTISE ON BRAVO · OUT", true], ["PRACTISE ON CHARLIE", false]]);
  stores.objective = "ark";
  assert.ok(labels(situation(stores)).includes("PRACTISE ON ALPHA"), "still a training flight after changing task");
});

test("the cruiser can be attacked only once she is named and on the plot", () => {
  const stores = createStores("free"), cruiser = createCruiser();
  stores.others.push(cruiser);
  const strike = (s: Situation) => pointChoices(s, CRUISER_ID).some(c => c.task?.kind === "strike");
  assert.ok(!strike(situation(stores, [ship])));
  cruiser.named = true;
  assert.ok(strike(situation(stores, [ship])));
  assert.ok(!strike(situation(stores, [])));
});

test("each task belongs to one mark, which offers that task", () => {
  const stores = createStores("free");
  assert.equal(taskPoint(stores), undefined);
  stores.objective = "contact";
  stores.contact = bear.id;
  assert.equal(taskPoint(stores), bear.id);
  assert.equal(pointChoices(situation(stores, [bear]), bear.id)[0].current, true);
  assert.deepEqual(pointChoices(situation(), "kinloss").map(c => c.task?.kind), runways.filter(r => r.field.id === "kinloss").map(() => "land"));
  assert.deepEqual(pointChoices(situation(), "A"), [], "a waypoint has nothing to do at it");
});

test("the navigator steers for the reported position of the chosen contact, never the true one", () => {
  const nav = createNavRadio(region.airfields, BASE), flight = createFlightState("airborne", 0, AIR_START), stores = createStores("free");
  const guide = () => strikeGuide(stores, flight, () => 0);
  stores.objective = "contact";
  stores.contact = ship.id;
  assert.equal(nav.ask("target", flight, stores).keys[0], "nothing", "no report, no bearing");
  stores.mark = { name: "Unidentified", bearing: Math.PI / 2, nm: 12.3 };
  assert.equal(nav.ask("target", flight, stores).caption, "Unidentified · 090° · 12.3 NM");
  assert.match(nav.ask("turn", flight, stores).caption, /^Unidentified · (Left|Right) onto 090°/);
  assert.equal(nav.ask("nextShip", flight, stores).keys[0], "nothing");
  assert.equal(stores.objective, "contact");
  flight.simulationTime = 40;
  assert.match(nav.update(flight, stores, guide())!.caption, /^Unidentified · .*090° · 12.3 NM/);
  // A strike on the cruiser goes by the plot until she is close enough to see.
  const cruiser = createCruiser();
  stores.others.push(cruiser);
  stores.selected = cruiser.id as typeof stores.selected;
  stores.objective = "target";
  assert.ok(byPlot(stores, flight));
  flight.simulationTime = 90;
  assert.match(nav.update(flight, stores, guide())!.caption, /090° · 12.3 NM/);
  flight.positionNed = { ...flight.positionNed, x: cruiser.motion.north - 3000, y: cruiser.motion.east };
  assert.ok(!byPlot(stores, flight));
});

test("an order is offered on the map as the ship's own job, and picking it takes it up", () => {
  const order = { kind: "shadow" as const, target: CRUISER_ID, accepted: false, held: 0, idle: 0 }, stores = createStores("free");
  const [first] = allChoices({ ...situation(stores, [{ ...ship, name: "Soviet cruiser" }]), order });
  assert.deepEqual([first.label, first.ordered, first.task?.kind], ["ORDER: SHADOW SOVIET CRUISER · 12 NM", true, "contact"]);
  stores.objective = "contact";
  stores.contact = ship.id;
  const current = (accepted: boolean) => pointChoices({ ...situation(stores, [ship]), order: { ...order, accepted } }, CRUISER_ID)[0].current;
  assert.deepEqual([current(false), current(true)], [false, true]);
});
