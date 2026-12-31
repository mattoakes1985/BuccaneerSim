import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { carrierPose } from "./carrier.ts";
import { addWaypoint, ARRIVED_NM, chartPoints, CONTACT_LIFE, createNavigation, MAX_WAYPOINTS, NM, passWaypoint, plotContact, readNavigation, removeWaypoint, selectNext, steer, timeText, type ChartPoint } from "./navigation.ts";
import { CHART_CELL, CHART_CELLS, chartCorner, chartRow, morayTowns } from "./navChart.ts";
import { regionFor } from "./regions.ts";
import { OUTER_STYLES } from "./outerTerrain.ts";
import { createTerrainStore } from "./terrain.ts";

const near = (a: number, b: number, by = 1) => assert.ok(Math.abs(a - b) <= by, `${a} is not near ${b}`);

test("steering gives a bearing, a distance and the time at the present speed", () => {
  const south = steer({ north: 0, east: 0 }, 200, { north: -10 * NM, east: 0 });
  assert.equal(south.bearing, 180);
  near(south.rangeNm, 10, 1e-9);
  near(south.seconds!, 92.6, 0.01);
  near(steer({ north: 0, east: 0 }, 200, { north: 5, east: -5 }).bearing, 315, 1e-9);
  assert.equal(steer({ north: 0, east: 0 }, 5, { north: 5, east: 5 }).seconds, undefined, "standing still never arrives");
  assert.deepEqual([9, 119.6, 3725].map(timeText), ["0:09", "2:00", "1:02:05"]);
});

test("waypoints reuse free letters, are limited, and lead on to the next when reached", () => {
  const nav = createNavigation();
  for (let i = 0; i < MAX_WAYPOINTS; i++) assert.ok(addWaypoint(nav, { north: i * 10 * NM, east: 0 }));
  assert.equal(addWaypoint(nav, { north: 0, east: 0 }), undefined);
  removeWaypoint(nav, "B");
  assert.equal(addWaypoint(nav, { north: 10 * NM, east: 0 })!.id, "B");
  assert.deepEqual(nav.waypoints.slice(0, 3).map(w => w.id), ["A", "B", "C"]);
  passWaypoint(nav, { north: (10 - 1.1 * ARRIVED_NM) * NM, east: 0 });
  assert.equal(nav.selected, "B");
  passWaypoint(nav, { north: (10 - 0.9 * ARRIVED_NM) * NM, east: 0 });
  assert.equal(nav.selected, "C");
  nav.selected = "L";
  passWaypoint(nav, nav.waypoints.at(-1)!);
  assert.equal(nav.selected, "L", "the last waypoint stays selected");
  assert.deepEqual(JSON.parse(JSON.stringify(nav)), nav);
});

test("one button steps through every point and then lets go", () => {
  const nav = createNavigation(), home: ChartPoint = { id: "home", name: "Home", kind: "airfield", north: 0, east: 0 };
  addWaypoint(nav, { north: 1, east: 1 });
  nav.selected = undefined;
  const seen = Array.from({ length: 3 }, () => { selectNext(nav, chartPoints(nav, [home], 0)); return nav.selected; });
  assert.deepEqual(seen, ["home", "A", undefined]);
});

test("a contact stays where it was reported until someone reports it again", () => {
  const nav = createNavigation(), own = { north: 1000, east: 2000 };
  plotContact(nav, { id: "x", name: "Soviet Bear", friendly: false }, own, 5);
  assert.equal(nav.contacts.length, 0, "a name without a position cannot be plotted");
  plotContact(nav, { id: "x", name: "Unidentified", friendly: false, position: { bearing: 90, rangeNm: 10 } }, own, 10);
  near(nav.contacts[0].north, 1000);
  near(nav.contacts[0].east, 2000 + 10 * NM);
  plotContact(nav, { id: "x", name: "Soviet Bear", friendly: false }, { north: 0, east: 0 }, 50);
  assert.equal(nav.contacts[0].name, "Soviet Bear");
  assert.equal(nav.contacts[0].time, 10, "naming it is not a new position");
  plotContact(nav, { id: "x", name: "Soviet Bear", friendly: false, age: 16, position: { bearing: 0, rangeNm: 2, from: { north: 0, east: 0 } } }, own, 100);
  assert.equal(nav.contacts.length, 1);
  near(nav.contacts[0].north, 2 * NM);
  assert.equal(nav.contacts[0].time, 84);
  assert.equal(chartPoints(nav, [], 84 + CONTACT_LIFE).length, 0);
});

const load = (id: "moray" | "glens") => {
  const region = regionFor(id), bytes = readFileSync(new URL(`../public${region.path}/overview.bin`, import.meta.url));
  return createTerrainStore(region.manifest, new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2), OUTER_STYLES[id], region.airfields);
};
const store = load("moray");
const chart = (land: typeof store, north: number, east: number) => {
  const corner = chartCorner(land), row = chartRow(land, Math.round((corner.north - north) / CHART_CELL)), i = Math.round((east - corner.west) / CHART_CELL);
  return { height: row.height[i], water: row.water[i] };
};

test("the chart puts towns and airfields ashore, the carrier at sea and Loch Ness inland", () => {
  for (const place of morayTowns) assert.equal(chart(store, place.north, place.east).water, 0, place.name);
  for (const field of regionFor("moray").airfields) assert.equal(chart(store, field.runways[0].centre[1], field.runways[0].centre[0]).water, 0, field.id);
  for (let t = 0; t < 6000; t += 300) { const ship = carrierPose(t); assert.equal(chart(store, ship.north, ship.east).water, 1); }
  // Off Urquhart Castle, NH 535 285.
  const ness = chart(store, 828_500 - 869_302.6, 253_500 - 320_350.8);
  assert.equal(ness.water, 1);
  assert.ok(ness.height > 5 && ness.height < 30);
});

for (const id of ["moray", "glens"] as const) test(`the ${id} chart agrees with the ground the aircraft flies over`, () => {
  const land = id === "moray" ? store : load(id), corner = chartCorner(land);
  for (let row = 0; row <= CHART_CELLS; row += 50) {
    const { height } = chartRow(land, row);
    for (let i = 0; i <= CHART_CELLS; i += 25) near(height[i], land.coarseHeight(corner.west + i * CHART_CELL, corner.north - row * CHART_CELL), 12);
  }
});

test("a saved chart comes back, and damaged marks are dropped without losing the rest", () => {
  const nav = createNavigation();
  addWaypoint(nav, { north: 1, east: 2 });
  plotContact(nav, { id: "x", name: "Soviet cruiser", friendly: false, surface: true, position: { bearing: 0, rangeNm: 1 } }, { north: 0, east: 0 }, 5000);
  const text = JSON.stringify(nav);
  assert.deepEqual(readNavigation(JSON.parse(text), 5100), nav);
  assert.equal(readNavigation(JSON.parse(text), 5000 + CONTACT_LIFE).contacts.length, 0, "old sightings are rubbed out");
  for (const bad of [undefined, null, 7, [], { waypoints: 3, contacts: "x" }]) assert.deepEqual(readNavigation(bad, 0), createNavigation());
  const mixed = { waypoints: [null, { id: "Z", north: 0, east: 0 }, { id: "B", north: "1", east: 0 }, { id: "A", north: 1, east: 2 }, { id: "A", north: 9, east: 9 }], contacts: [{ id: "x", north: 0, east: 0 }] };
  assert.deepEqual(readNavigation(mixed, 0), { waypoints: [{ id: "A", north: 1, east: 2 }], contacts: [] });
});
test("a contact is carried along the way it was going, for as long as that is a fair guess", () => {
  const nav = createNavigation(), track = { northMps: 200, eastMps: -100 };
  plotContact(nav, { id: "x", name: "Unidentified", friendly: false, position: { bearing: 0, rangeNm: 10 }, track }, { north: 0, east: 0 }, 1000);
  const at = (now: number) => chartPoints(nav, [], now)[0];
  assert.deepEqual([at(1000), at(1060)].map(p => [Math.round(p.north), Math.round(p.east)]), [[18520, 0], [30520, -6000]]);
  assert.deepEqual(at(1300), at(1900), "after five minutes nobody can say");
  assert.deepEqual(readNavigation(JSON.parse(JSON.stringify(nav)), 1100), nav);
});
