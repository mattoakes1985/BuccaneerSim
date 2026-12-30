import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { Airfield } from "./airfieldGeometry.ts";
import { stepSortie } from "./aiSortie.ts";
import { stepAutonomousAircraft } from "./autonomousAircraft.ts";
import { createMorayAirTraffic } from "./morayAirTraffic.ts";
import { createMorayTheatre } from "./morayTheatre.ts";
import type { RadarTrack } from "./radarSensor.ts";
import { radioClips, type SentRadio } from "./radioNetwork.ts";
import phrases from "./radioPhrases.json" with { type: "json" };
import { createRadioTraffic, interceptHeading, type RadioListener, type RadioMemory } from "./radioTraffic.ts";
import { createFlightState } from "./simulation.ts";
import { createCruiser, CRUISER_ID, stepSurfaceShip } from "./sovietCruiser.ts";

const NM = 1852, ME = "aircraft:player", RAIDER = "aircraft:raider", SHIP = "ship:raider";
const strangers = { [RAIDER]: { report: "bear", reply: "bearReply", identity: "bear", name: "Soviet Bear" }, [SHIP]: { report: "cruiser", reply: "cruiserReply", identity: "cruiser", name: "Soviet cruiser" } };
const own: RadioListener = { stationId: ME, north: 0, east: 0, altitude: 600, heading: 0, northMps: 180, eastMps: 0, onGround: false };
const track = (id: string, north: number, east: number, more: Partial<RadarTrack> = {}): RadarTrack => ({ id, north, east, altitude: 8534, northMps: 0, eastMps: 0, seenAt: 0, live: true, ...more });

/** Calls to a listener who stays put, given what the radar holds each second. */
function listen(seconds: number, held: (t: number) => RadarTrack[], { seen = true, memory }: { seen?: boolean; memory?: RadioMemory } = {}) {
  const radio = createRadioTraffic({ flights: [], patrols: [], radar: "moray-radar", strangers, memory }), heard: SentRadio[] = [];
  for (let time = 0; time < seconds; time += 0.25) {
    radio.observe(time, () => ({ time, listener: own, aircraft: [], tracks: [...(seen ? [track(ME, 0, 0, { altitude: 600 })] : []), ...held(time)] }));
    const call = radio.next(time, { busy: false, routine: true });
    if (call && call.stationId !== ME && !/Identified\.$/.test(call.text)) heard.push(call);
  }
  return { heard, lines: heard.map(c => c.text.replace("Jackal One, Moray Radar. ", "")), radio };
}

test("a new threat is given with bearing, range, height, heading and a steer that leads it", () => {
  // 40 NM east, crossing north to south at the listener's own speed.
  const { lines, heard } = listen(40, t => [track(RAIDER, 20 * NM - 150 * t, 40 * NM, { northMps: -150 })]);
  assert.match(lines[0], /^New contact, bearing 06\d range 4[45] miles, angels 28 heading 180\. Unidentified\. Investigate\. Steer 130\.$/);
  assert.equal(lines.length, 1);
  assert.equal(heard[0].contact!.friendly, false);
});

test("a steer meets the contact, or points at it when it cannot be caught", () => {
  const me = { north: 0, east: 0, northMps: 200, eastMps: 0 }, target = { north: 0, east: 40_000, northMps: 100, eastMps: 0 };
  const steer = interceptHeading(me, target) * Math.PI / 180, t = 40_000 / (200 * Math.sin(steer));
  assert.ok(Math.abs(200 * Math.cos(steer) * t - 100 * t) < 1);
  assert.equal(interceptHeading(me, { ...target, eastMps: 400, northMps: 0 }), 90);
});

test("updates follow a moving threat, about once a minute, and one that stays put is not repeated", () => {
  const { lines, heard } = listen(400, t => [track(RAIDER, 0, 45 * NM - 150 * t, { eastMps: -150 })]);
  const updates = heard.slice(1);
  assert.ok(updates.length >= 4 && updates.length <= 6 && lines.slice(1).every(l => l.startsWith("Unidentified contact, bearing")), lines.join("\n"));
  for (let i = 1; i < heard.length; i++) assert.ok(heard[i].simulationTime - heard[i - 1].simulationTime >= 55);
  assert.equal(listen(400, () => [track(RAIDER, 0, 45 * NM)]).lines.length, 1);
});

test("the unknown comes before the one already named, and a named threat is still followed", () => {
  const memory = { known: [RAIDER], reported: { [RAIDER]: 0 } };
  const { lines } = listen(200, t => [track(RAIDER, 0, 20 * NM + 150 * t, { altitude: 200, eastMps: 150 }), track(SHIP, 30 * NM, 0, { surface: true })], { memory });
  assert.equal(lines[0], "New contact, bearing 000 range 30 miles, on the surface. Unidentified. Investigate.");
  assert.match(lines[1], /^Soviet Bear\. Bearing 090 range \d+ miles, low level, heading 090\.$/);
  assert.ok(!lines.slice(1).some(l => l.includes("Steer")), lines.join("\n"));
});

test("a contact reported on an earlier flight is given again, but not as new", () => {
  const { lines } = listen(60, () => [track(RAIDER, 0, 45 * NM)], { memory: { known: [], reported: { [RAIDER]: 0 } } });
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^Unidentified contact, bearing 090/);
});

test("a listener below the radar gets positions from Lossiemouth, without a steer", () => {
  const { lines, heard } = listen(60, () => [track(RAIDER, 0, 45 * NM)], { seen: false });
  assert.match(lines[0], /^New contact, bearing 090 range 45 miles, from Lossiemouth, angels 28 heading \d{3}\. Unidentified\. Investigate\.$/);
  assert.deepEqual(heard[0].contact!.position, { bearing: 90, rangeNm: 45, from: { north: 0, east: 0 } });
});

test("ordinary flights hear about threats within the first two minutes, high or low, and never about friends", () => {
  const field: Airfield = JSON.parse(readFileSync(new URL("./airfields/lossiemouth.json", import.meta.url), "utf8")), base = createFlightState("airborne", 0);
  for (const [seed, altitude] of [[7, 60], [77, 300], [777, 1500]]) {
    const aircraft = createMorayAirTraffic(0, undefined, seed), cruiser = createCruiser(), theatre = createMorayTheatre(field, () => 0, seed), lines: string[] = [];
    const find = (id: string) => aircraft.find(a => a.id === id)?.state;
    for (let i = 1; i <= 1200; i++) {
      const time = i / 10;
      for (const { state } of aircraft) state.sortie ? stepSortie(state, 0.1, undefined, find, time) : stepAutonomousAircraft(state, 0.1);
      stepSurfaceShip(cruiser, 0.1, time);
      theatre.observe({ ...base, simulationTime: time, onGround: false, altitudeMeters: altitude, heightAboveGroundMeters: altitude,
        positionNed: { x: 4500 + 100 * time, y: 6000, z: -altitude }, velocityNed: { x: 100, y: 0, z: 0 } }, () => aircraft, () => [{ id: CRUISER_ID, state: cruiser }]);
      const call = theatre.next(time, { busy: false, routine: true });
      if (call?.recipientId === ME) lines.push(call.text);
    }
    assert.ok(lines.some(l => l.includes("Unidentified")) && !lines.some(l => l.includes("Friendly")), `${altitude} m: ${lines.join("\n")}`);
  }
});

test("everything the radar controller can say has been recorded, since one missing take silences the whole call", () => {
  assert.deepEqual(Object.keys(phrases["radar-moray"]).filter(key => !radioClips("radar-moray", [key])), []);
});

test("an update leaves out a height and heading that have not changed", () => {
  const { lines } = listen(180, t => [track(RAIDER, 0, 45 * NM - 150 * t, { eastMps: -150 })]);
  assert.match(lines[1], /^Unidentified contact, bearing 090 range \d+ miles\.$/);
});
