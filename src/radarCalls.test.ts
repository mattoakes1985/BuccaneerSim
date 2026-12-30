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
import { radioReplies } from "./radioReplies.ts";
import phrases from "./radioPhrases.json" with { type: "json" };
import { createRadioTraffic, interceptHeading, type RadioListener, type RadioMemory } from "./radioTraffic.ts";
import { createFlightState } from "./simulation.ts";
import { createCruiser, CRUISER_ID, stepSurfaceShip } from "./sovietCruiser.ts";

const NM = 1852, ME = "aircraft:player", RAIDER = "aircraft:raider", SHIP = "ship:raider";
const strangers = { [RAIDER]: { report: "bear", reply: "bearSeen", identity: "bear", name: "Soviet Bear" }, [SHIP]: { report: "cruiser", reply: "cruiserReply", identity: "cruiser", name: "Soviet cruiser" } };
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

test("a new threat is given with bearing, range, height and heading, and is not the listener's to chase", () => {
  // 40 NM east, crossing north to south at the listener's own speed.
  const { lines, heard } = listen(40, t => [track(RAIDER, 20 * NM - 150 * t, 40 * NM, { northMps: -150 })]);
  assert.match(lines[0], /^New contact, bearing 06\d range 4[45] miles, angels 28 heading 180\. Unidentified\. Stand by\.$/);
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
  assert.match(lines[0], /^New contact, bearing 090 range 45 miles, from Lossiemouth, angels 28 heading \d{3}\. Unidentified\. Stand by\.$/);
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
  assert.deepEqual(Object.entries(phrases).flatMap(([voice, lines]) => Object.keys(lines).filter(key => !radioClips(voice, [key])).map(key => voice + " " + key)), []);
});

test("radar works the other aircraft too: most of its calls are to them, each is answered, and none asks anything of the player", () => {
  const field: Airfield = JSON.parse(readFileSync(new URL("./airfields/lossiemouth.json", import.meta.url), "utf8")), base = createFlightState("airborne", 0);
  // With a Bear on its way from the start, and on an ordinary flight.
  for (const [seed, bear] of [[2, 0], [7, undefined]] as const) {
    const aircraft = createMorayAirTraffic(0, bear, seed), cruiser = createCruiser(), theatre = createMorayTheatre(field, () => 0, seed), calls: SentRadio[] = [];
    const find = (id: string) => aircraft.find(a => a.id === id)?.state;
    for (let i = 1; i <= 9000; i++) {
      const time = i / 10, turn = time / 150;
      for (const { state } of aircraft) state.sortie ? stepSortie(state, 0.1, undefined, find, time) : stepAutonomousAircraft(state, 0.1);
      stepSurfaceShip(cruiser, 0.1, time);
      theatre.observe({ ...base, simulationTime: time, onGround: false, altitudeMeters: 900, heightAboveGroundMeters: 900, positionNed: { x: 10_000 + 15_000 * Math.sin(turn), y: 5000 - 15_000 * Math.cos(turn), z: -900 },
        velocityNed: { x: 100 * Math.cos(turn), y: 100 * Math.sin(turn), z: 0 } }, () => aircraft, () => [{ id: CRUISER_ID, state: cruiser }]);
      const call = theatre.next(time, { busy: false, routine: true });
      if (call) calls.push(call);
    }
    const radar = calls.filter(c => c.stationId === "moray-radar"), others = radar.filter(c => c.recipientId !== ME), all = calls.map(c => c.text).join("\n");
    assert.ok(others.length > radar.length / 2, `${others.length} of ${radar.length}:\n${all}`);
    assert.ok(others.every(c => !c.text.includes("Jackal") && !c.contact && !radioReplies(c).length));
    for (const id of ["aircraft:nimrod-patrol-1", "aircraft:shackleton-patrol-1"]) assert.ok(others.some(c => c.recipientId === id) && calls.some(c => c.stationId === id && c.text.startsWith("Roger")), all);
    // The fighters are kept up to date, and a player told to keep clear hears no more about it until they go home.
    if (bear === 0) assert.ok(calls.filter(c => c.text === "Sabre, looking.").length >= 2, all);
    const clear = calls.findIndex(c => c.text.includes("Keep clear")), seen = calls.findIndex(c => c.text.includes("returning to base"));
    if (clear >= 0) assert.ok(!calls.slice(clear + 1, seen < 0 ? undefined : seen).some(c => c.recipientId === ME && /(Unidentified contact|Soviet Bear\.).*(angels|heading)/.test(c.text)), all);
  }
});

test("an update leaves out a height and heading that have not changed", () => {
  const { lines } = listen(180, t => [track(RAIDER, 0, 45 * NM - 150 * t, { eastMps: -150 })]);
  assert.match(lines[1], /^Unidentified contact, bearing 090 range \d+ miles\.$/);
});
