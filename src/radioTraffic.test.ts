import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { Airfield } from "./airfieldGeometry.ts";
import { stepSortie } from "./aiSortie.ts";
import { stepAutonomousAircraft, type AutonomousAircraft } from "./autonomousAircraft.ts";
import { createMorayAirTraffic } from "./morayAirTraffic.ts";
import { createRadioNetwork, type SentRadio } from "./radioNetwork.ts";
import type { QueuedRadio } from "./radioQueue.ts";
import { morayRadioStations, playerRadioStation, radioStation, transmissionCaption } from "./radioStations.ts";
import { morayRadarSpec } from "./morayRadio.ts";
import { createRadarSensor } from "./radarSensor.ts";
import { createRadioTraffic, trafficConflict, type RadioListener, type RadioTrafficOptions } from "./radioTraffic.ts";
import phrases from "./radioPhrases.json" with { type: "json" };

const field: Airfield = JSON.parse(readFileSync(new URL("./airfields/lossiemouth.json", import.meta.url), "utf8"));
const [main, ...crossing] = field.runways;
const LEAD = "aircraft:phantom-patrol-1", WING = "aircraft:phantom-patrol-2", NIMROD = "aircraft:nimrod-patrol-1", SHACK = "aircraft:shackleton-patrol-1";
const options: RadioTrafficOptions = {
  flights: [{ leader: LEAD, wingman: WING, ground: "lossiemouth-ground", tower: "lossiemouth-tower", radar: "moray-radar" }],
  patrols: [{ id: NIMROD, radar: "moray-radar" }, { id: SHACK, radar: "moray-radar" }],
  radar: "moray-radar", identities: { [LEAD]: "sabre", [WING]: "sabre", [NIMROD]: "mariner", [SHACK]: "watchman" },
};
const parked: RadioListener = { stationId: "aircraft:player", north: -800, east: -800, altitude: 15, heading: 0, northMps: 0, eastMps: 0, onGround: true };
const STEP = 1 / 30;
function run(seconds: number, listener: (t: number) => RadioListener, extra: Partial<RadioTrafficOptions> = {}, channel = { busy: false, routine: true }) {
  const aircraft = createMorayAirTraffic().map(({ id, state }) => ({ id, state }));
  const find = (id: string) => aircraft.find(a => a.id === id)?.state;
  const radio = createRadioTraffic({ ...options, ...extra });
  const radar = createRadarSensor(morayRadarSpec, () => 0);
  const heard: SentRadio[] = [];
  for (let i = 1; i <= seconds / STEP; i++) {
    const time = i * STEP, own = listener(time);
    const other = { north: own.north, east: own.east, altitude: own.altitude, speed: Math.hypot(own.northMps, own.eastMps) };
    for (const { state } of aircraft) state.sortie ? stepSortie(state, STEP, other, find) : stepAutonomousAircraft(state, STEP);
    radar.observe(time, () => [{ id: own.stationId, north: own.north, east: own.east, altitude: own.altitude }, ...aircraft.map(({ id, state: s }) => ({ id, north: s.north, east: s.east, altitude: s.altitude }))]);
    radio.observe(time, () => ({ time, listener: own, aircraft, tracks: radar.tracks(time) }));
    const call = radio.next(time, channel);
    if (call) heard.push(call);
  }
  return heard;
}
const said = (calls: SentRadio[]) => calls.map(transmissionCaption);

test("a Phantom sortie is heard in order from the ground, without overlaps or chatter", () => {
  const calls = run(1050, () => parked), lines = said(calls);
  if (process.env.SHOW) for (const c of calls) console.log(c.simulationTime.toFixed(0).padStart(5), transmissionCaption(c));
  const order = ["Lossie Ground, Sabre, two Phantoms, taxi", "Sabre, Lossie Ground, taxi", "ready for departure", "clear take-off", "Sabre Two, airborne",
    "Sabre, on patrol", "Moray Radar, roger", "Sabre Two, in formation", "inbound to land", "clear to join", "Sabre One, finals", "Sabre One, clear to land",
    "Sabre Two, finals", "Sabre Two, clear to land", "runway vacated"];
  let at = -1;
  for (const text of order) {
    const next = lines.findIndex((l, i) => i > at && l.includes(text));
    assert.ok(next > at, `"${text}" missing or out of order in:\n${lines.join("\n")}`);
    at = next;
  }
  for (let i = 1; i < calls.length; i++) assert.ok(calls[i].simulationTime >= calls[i - 1].simulationTime + calls[i - 1].seconds);
  assert.ok(calls.length < 24, `${calls.length} calls in 17 minutes`);
  assert.ok(!lines.some(l => l.includes("Jackal One")), "no radar service on the ground");
});

test("an airborne listener gets each radar contact once, spaced apart, addressed to its own station", () => {
  const air = { ...parked, north: 4500, east: 6000, altitude: 305, onGround: false };
  const calls = run(300, () => air).filter(c => c.text.includes("New contact"));
  const names = calls.map(c => /Friendly, (\w+)/.exec(c.text)?.[1]);
  assert.deepEqual([...names].sort(), ["Mariner", "Sabre", "Watchman"]);
  for (const c of calls) assert.equal(c.recipientId, "aircraft:player");
  assert.match(calls[0].text, /bearing \d{3} range \d+ miles?, (above|below) you\. Friendly/);
  for (const c of calls) {
    const [, bearing, miles] = /bearing (\d{3}) range (\d+)/.exec(c.text)!;
    assert.deepEqual(c.contact!.position, { bearing: Number(bearing), rangeNm: Number(miles) }, "the plot shows what was said");
    assert.equal(c.contact!.friendly, true);
  }
  for (let i = 1; i < calls.length; i++) assert.ok(calls[i].simulationTime - calls[i - 1].simulationTime >= 45);
});

test("the radar controller identifies the listener at height, loses it at low level and then stops giving contacts", () => {
  // 10 NM out to sea: 2,000 ft, then 200 ft from 100 s, then 2,000 ft again from 200 s.
  const at = (t: number) => ({ ...parked, north: 18_520, east: 0, altitude: t > 100 && t < 200 ? 61 : 610, onGround: false });
  const calls = run(260, at).filter(c => c.recipientId === "aircraft:player");
  const service = calls.filter(c => /Identified|lost/.test(c.text));
  assert.deepEqual(service.map(c => c.text), ["Identified.", "Radar contact lost.", "Identified."].map(t => "Jackal One, Moray Radar. " + t));
  const [first, lost, again] = service.map(c => c.simulationTime);
  assert.ok(first < 20 && lost > 108 && lost < 130 && again > 206 && again < 230, `${first} ${lost} ${again}`);
  assert.ok(calls.some(c => c.text.includes("New contact") && c.simulationTime < lost));
  assert.ok(!calls.some(c => c.text.includes("New contact") && c.simulationTime > lost && c.simulationTime < again));
});

test("a collision warning does not depend on radar", () => {
  const radio = createRadioTraffic(options), own = { ...parked, north: 20_000, altitude: 60, northMps: 150, onGround: false };
  const other: AutonomousAircraft = { aircraftId: "x", north: 24_000, east: own.east, altitude: 60, heading: Math.PI, speed: 150, route: [], waypoint: 0 };
  radio.observe(0, () => ({ time: 0, listener: own, aircraft: [{ id: NIMROD, state: other }], tracks: [] }));
  assert.match(radio.next(0, { busy: true, routine: false })?.text ?? "", /Traffic, twelve o'clock/);
});

test("calls out of range or out of service are not heard, and a player-operated station is not spoken for", () => {
  assert.deepEqual(run(120, () => ({ ...parked, north: 90_000 })), []);
  const offshore = said(run(120, () => ({ ...parked, north: 20_000 })));
  assert.ok(offshore.some(l => l.includes("clear take-off")) && !offshore.some(l => l.includes("Ground")));
  const lines = said(run(120, () => parked, { isAi: id => id !== "lossiemouth-ground" }));
  assert.ok(lines.some(l => l.startsWith("Sabre One: Lossie Ground")) && !lines.some(l => l.startsWith("Lossie Ground:")));
});

test("quiet keeps routine calls off the air but not safety calls", () => {
  assert.deepEqual(run(200, () => parked, {}, { busy: false, routine: false }), []);
  // On short final to 05 while a Phantom is on the crossing runway.
  const r = crossing[0];
  const phantom: AutonomousAircraft = { aircraftId: "phantom-fgr2", phase: "takeoff", north: r.centre[1], east: r.centre[0], altitude: field.elevation, heading: r.heading + Math.PI, speed: 60, route: [], waypoint: 0 };
  const radio = createRadioTraffic(options), own = { ...parked, altitude: 90, onGround: false, 
    landing: { id: "lossiemouth-05", requested: false, tower: "lossiemouth-tower", inbound: "inboundLossiemouth", join: "join05", runway: main, crossing, elevation: field.elevation, finalRange: 1500 } };
  const heard: SentRadio[] = [];
  for (let time = 0; time < 10; time += 0.25) {
    radio.observe(time, () => ({ time, listener: own, aircraft: [{ id: LEAD, state: phantom }], tracks: [] }));
    const call = radio.next(time, { busy: true, routine: false });
    if (call) heard.push(call);
  }
  assert.equal(heard.length, 1);
  assert.match(heard[0].text, /Jackal One, Lossie Tower, go around/);
  assert.equal(heard[0].priority, "urgent");
});

test("traffic warnings need a fast, close convergence", () => {
  const own = { ...parked, north: 0, east: 0, altitude: 500, northMps: 120, eastMps: 0, onGround: false };
  const other = { aircraftId: "x", north: 6000, east: 100, altitude: 550, heading: Math.PI, speed: 150, route: [], waypoint: 0 };
  assert.equal(trafficConflict(own, other), true);
  assert.equal(trafficConflict(own, { ...other, altitude: 1200 }), false);
  assert.equal(trafficConflict(own, { ...other, east: 3000 }), false);
  assert.equal(trafficConflict(own, { ...other, heading: 0 }), false, "opening");
  assert.equal(trafficConflict(own, { ...other, north: 300, heading: 0, speed: 100 }), false, "slow join");
});

test("the network sends urgent calls over routine ones, and expired or repeated calls are dropped", () => {
  const net = createRadioNetwork(() => 5), clear = { busy: false, routine: true };
  const msg = (text: string, more: Partial<QueuedRadio> = {}): QueuedRadio => ({ stationId: "moray-radar", recipientId: "x", text, simulationTime: 0, priority: "routine", expiresAt: 30, ...more });
  net.submit(msg("old", { topic: "t" }), 0);
  net.submit(msg("new", { topic: "t", replies: [msg("reply")] }), 0);
  assert.equal(net.next(0, clear)?.text, "new");
  assert.equal(net.ready("t", 60, 10), false);
  assert.equal(net.next(3, clear), undefined);
  assert.equal(net.next(5.7, clear)?.text, "reply");
  net.submit(msg("late", { expiresAt: 12 }), 6);
  net.submit(msg("break", { priority: "urgent" }), 6);
  assert.equal(net.next(6.1, { busy: true, routine: false })?.text, "break");
  assert.equal(net.next(30, clear), undefined);
  assert.equal(net.ready("t", 60, 61), true);
});

test("a prompt call waits for the exchange in progress, then goes ahead of routine calls without the usual gap", () => {
  const net = createRadioNetwork(() => 5), clear = { busy: false, routine: true };
  const msg = (text: string, more: Partial<QueuedRadio> = {}): QueuedRadio => ({ stationId: "moray-radar", recipientId: "x", text, simulationTime: 0, priority: "routine", expiresAt: 60, ...more });
  net.submit(msg("first", { replies: [msg("reply")] }), 0);
  assert.equal(net.next(0, clear)?.text, "first");
  net.submit(msg("routine"), 1);
  net.submit(msg("prompt", { priority: "prompt" }), 2);
  assert.equal(net.next(3, clear), undefined);
  assert.equal(net.next(5.7, clear)?.text, "reply");
  assert.equal(net.next(11.4, { busy: true, routine: true }), undefined);
  assert.equal(net.next(11.4, clear)?.text, "prompt");
  assert.equal(net.next(17.1, clear), undefined);
  net.submit(msg("break", { priority: "urgent" }), 17.2);
  assert.equal(net.next(17.2, clear)?.text, "break");
  assert.equal(net.next(26.5, clear)?.text, "routine");
});

test("every phrase belongs to a station voice, and runway calls match the sortie plan", () => {
  const voices = new Set([...morayRadioStations, playerRadioStation].map(s => s.voiceId));
  for (const voice of Object.keys(phrases)) assert.ok(voices.has(voice), voice);
  assert.ok(createMorayAirTraffic()[0].state.sortie!.plan.runway.numbers.includes("28"));
  const player = radioStation("aircraft:player")!.callsign;
  assert.ok(phrases["radar-moray"].player.startsWith(player) && phrases["tower-lossie"].playerAround.startsWith(player));
});

test("Ark Royal clears her own aircraft to land, and waves the listener off a foul deck once in a while", () => {
  const ARK = "aircraft:ark-buccaneer-1", ship = { id: "ark-royal", north: 23_000, east: 1000, altitude: 50 };
  const aircraft = createMorayAirTraffic().filter(a => a.id === ARK), own = { ...parked, north: 20_000, east: 1000, altitude: 120, onGround: false };
  const listen = (listener: RadioListener, foul: boolean) => {
    const radio = createRadioTraffic({ ...options, carrier: { ship: "ark-royal", aircraft: ARK } }), heard: SentRadio[] = [], { state } = createMorayAirTraffic().find(a => a.id === ARK)!;
    for (let i = 1; i < 75 / STEP; i++) {
      const time = i * STEP;
      stepSortie(state, STEP, undefined, undefined, time);
      radio.observe(time, () => ({ time, listener, aircraft: [{ id: ARK, state }], tracks: [], ships: [ship], foulDeck: foul && time < 12 }));
      const call = radio.next(time, { busy: false, routine: true });
      if (call) heard.push(call);
    }
    return said(heard);
  };
  assert.equal(aircraft.length, 1);
  const lines = listen(own, true);
  assert.equal(lines.filter(l => l.includes("foul deck")).length, 1);
  assert.ok(lines.findIndex(l => l.startsWith("Lance One:")) < lines.findIndex(l => l.includes("deck clear, land")), lines.join("\n"));
  assert.deepEqual(listen({ ...own, north: -30_000 }, false), [], "too far away to hear her");
});
