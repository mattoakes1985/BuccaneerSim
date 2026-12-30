import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { Airfield } from "./airfieldGeometry.ts";
import type { AutonomousAircraft } from "./autonomousAircraft.ts";
import { acknowledgement, needsDecision, radioReplies } from "./radioReplies.ts";
import { createMorayTheatre } from "./morayTheatre.ts";
import type { SentRadio } from "./radioNetwork.ts";
import phrases from "./radioPhrases.json" with { type: "json" };
import { landingRunway } from "./landing.ts";
import type { RadarTrack } from "./radarSensor.ts";
import { createRadioTraffic, type RadioListener, type RadioRequest } from "./radioTraffic.ts";
import { AIR_START } from "./scenario.ts";
import { startMoray } from "./sortie.ts";

const NM = 1852, ME = "aircraft:player", RADAR = "moray-radar", RAIDER = "aircraft:raider", NIMROD = "aircraft:nimrod-patrol-1";
const call = (...clips: string[]) => ({ stationId: RADAR, recipientId: ME, text: "", simulationTime: 0, clips });
const lossie: Airfield = JSON.parse(readFileSync(new URL("./airfields/lossiemouth.json", import.meta.url), "utf8"));

/** A listener at 2,000 ft on radar. `ask` is put to the station at 30 s, once the introductions are over. */
function exchange(ask: (heard: SentRadio[]) => RadioRequest, { station = RADAR, alert, raider = true, nimrod = true, ship = false, until = 60 }: { station?: string; alert?: string; raider?: boolean; nimrod?: boolean; ship?: boolean; until?: number } = {}) {
  const radio = createRadioTraffic({ flights: [], patrols: [], radar: RADAR, friends: { [NIMROD]: { ask: "askMariner", name: "mariner" } },
    strangers: { [RAIDER]: { report: "bear", reply: "bearSeen", identity: "bear", name: "Soviet Bear" } } });
  const track = (id: string, north: number, east: number, altitude: number): RadarTrack => ({ id, north, east, altitude, northMps: 0, eastMps: 0, seenAt: 0, live: true });
  const listener: RadioListener = { stationId: ME, north: 0, east: 0, altitude: 600, heading: 0, northMps: 100, eastMps: 0, onGround: false };
  const state: AutonomousAircraft = { aircraftId: "nimrod-mr1", north: 10 * NM, east: 0, altitude: 1500, heading: 0, speed: 0, route: [], waypoint: 0 };
  const heard: SentRadio[] = [];
  let answered: boolean | undefined;
  for (let time = 0; time < until; time += 0.25) {
    radio.observe(time, () => ({ time, listener, aircraft: nimrod ? [{ id: NIMROD, state }] : [],
      tracks: [track(ME, 0, 0, 600), ...(nimrod ? [track(NIMROD, 10 * NM, 0, 1500)] : []), ...(raider ? [{ ...track(RAIDER, 0, 20 * NM, 3048), ...(ship ? { surface: true } : {}) }] : [])] }));
    if (time === 30) { answered = radio.request(ask(heard), station, alert); }
    const sent = radio.next(time, { busy: false, routine: true });
    if (sent) heard.push(sent);
  }
  return { before: heard.filter(c => c.simulationTime < 30).map(c => c.text), after: heard.filter(c => c.simulationTime >= 30), lines: heard.filter(c => c.simulationTime >= 30).map(c => c.text), answered };
}

test("routine calls are acknowledged by the pilot, and only decisions reach the menu", () => {
  assert.equal(acknowledgement(call("player", "identified")), "roger");
  assert.equal(acknowledgement({ ...call("playerLand"), stationId: "lossiemouth-tower" }), "clearToLand");
  assert.deepEqual(radioReplies(call("player", "identified")).map(r => r.label), ["Say again"]);
  for (const [clips, first] of [[["player", "traffic", "clock3"], "Traffic in sight"], [["player", "contact", "unknown"], "Investigating"], [["player", "ceaseAttack"], "Ceasing attack"], [["playerAround"], "Going around"]] as const) {
    assert.ok(needsDecision(call(...clips)));
    assert.equal(acknowledgement(call(...clips)), undefined);
    assert.equal(radioReplies(call(...clips))[0].label, first);
  }
});

test("nobody answers a broadcast, a closing roger, the talk-down controller or a call to someone else", () => {
  for (const quiet of [call("alertHigh"), call("player", "roger"), { ...call("onLine"), stationId: "moray-talkdown" }, { ...call("scramble"), recipientId: NIMROD }]) {
    assert.equal(acknowledgement(quiet), undefined);
    assert.deepEqual(radioReplies(quiet), []);
  }
});

test("the player can say every reply", () => {
  const words = Object.keys(phrases["pilot-jackal"]);
  for (const clips of [["traffic"], ["unknown"], ["ceaseAttack"], ["waveOff"], ["identified"]]) for (const { clip } of radioReplies(call(...clips))) assert.ok(words.includes(clip), clip);
  for (const clips of [["playerLand"], ["join28"], ["playerContinue"], ["bearSeen"], ["identified"]]) assert.ok(words.includes(acknowledgement(call(...clips))!));
});

test("asking for the picture gets the threat first, then friendly aircraft, and the alert state", () => {
  const { lines, answered } = exchange(() => "picture", { alert: "high" });
  assert.equal(answered, true);
  assert.deepEqual(lines, ["Moray Radar, Jackal One, request picture.",
    "Jackal One, Moray Radar. Unidentified contact, bearing 090 range 20 miles, angels 10. Friendly, Mariner One, Nimrod. Bearing 000 range 10 miles. Alert state is high.", "Roger, Jackal One."]);
});

test("a picture without threats says so, and the pilot acknowledges it", () => {
  const { lines } = exchange(() => "picture", { raider: false });
  assert.match(lines[1], /No unidentified contacts\. Friendly, Mariner One/);
  assert.equal(lines[2], "Roger, Jackal One.");
  assert.match(exchange(() => "picture", { raider: false, nimrod: false }).lines[1], /^Jackal One, Moray Radar\. No unidentified contacts\.$/);
});

test("answering a contact report gets a roger, and saying it again repeats it word for word", () => {
  const pick = (label: string) => (heard: SentRadio[]): RadioRequest => {
    const to = heard.find(c => needsDecision(c))!;
    return { reply: radioReplies(to).find(r => r.label === label)!, to };
  };
  assert.deepEqual(exchange(pick("Investigating"), { ship: true }).lines, ["Jackal One, investigating.", "Jackal One, Moray Radar. Roger. The contact is yours."]);
  const { before, after } = exchange(pick("Say again"), { ship: true });
  assert.equal(after[0].text, "Jackal One, say again.");
  assert.ok(before.includes(after[1].text) && needsDecision(after[1]));
});

test("a friendly aircraft says where it is, and one that is not there does not answer", () => {
  const { lines, after } = exchange(() => ({ position: NIMROD }), { station: NIMROD });
  assert.deepEqual(lines, ["Mariner One, Jackal One, say your position.", "Jackal One, Mariner One. From Lossiemouth we bear 000 range 10 miles, angels 5.", "Roger, Jackal One."]);
  assert.equal(after[1].contact?.friendly, true);
  const silent = exchange(() => ({ position: NIMROD }), { station: NIMROD, nimrod: false });
  assert.deepEqual([silent.answered, silent.lines], [false, []]);
});

test("asking the tower to land gives joining instructions far out and one clearance on final", () => {
  const l = landingRunway(lossie), heading = l.runway.heading, flight = startMoray("airborne", lossie, AIR_START);
  // As from the menu, the runway is chosen and the request made together.
  const run = (from: number, askAt: number) => {
    const theatre = createMorayTheatre(lossie, () => 0), lines: string[] = [];
    for (let t = 0; t < 40; t += 0.25) {
      const range = from - 68 * t, d = -l.runway.length / 2 + l.runway.displaced[0] + 300 - range;
      if (t === askAt) assert.equal(theatre.ask("landing", "lossiemouth-tower"), true);
      theatre.observe({ ...flight, simulationTime: t, headingRadians: heading, altitudeMeters: 300, onGround: false,
        positionNed: { x: l.runway.centre[1] + d * Math.cos(heading), y: l.runway.centre[0] + d * Math.sin(heading), z: -300 } }, () => [], () => [], t < askAt ? undefined : l);
      const sent = theatre.next(t, { busy: false, routine: true });
      if (sent && /tower/.test(sent.stationId + sent.recipientId)) lines.push(sent.text);
    }
    return lines;
  };
  const far = run(14_000, 1);
  assert.equal(far[0], "Lossie Tower, Jackal One, request landing clearance.");
  assert.match(far[1], /clear to join, runway zero five\. Call finals\.$/);
  assert.equal(far.filter(t => /Lossie Tower, clear/.test(t)).length, 1);
  assert.equal(run(4800, 1).filter(t => /Lossie Tower, clear to land/.test(t)).length, 1);
});

test("an answer goes out ahead of other calls that are waiting, however long the channel was busy", () => {
  const radio = createRadioTraffic({ flights: [{ leader: RAIDER, wingman: RAIDER, ground: RADAR, tower: RADAR, radar: RADAR }], patrols: [], radar: RADAR });
  const listener: RadioListener = { stationId: ME, north: 0, east: 0, altitude: 600, heading: 0, northMps: 100, eastMps: 0, onGround: false }, heard: string[] = [];
  for (let time = 0; time < 60; time += 0.25) {
    if (time === 1) radio.report([{ type: "scramble", target: RAIDER }, { type: "alert", alert: "raised", eased: false }]);
    if (time === 2) assert.ok(radio.request({ reply: { label: "Unable", clip: "unable", answer: "roger" }, to: { ...call("shadow"), contact: { id: "ship", name: "Ship", friendly: false, surface: true } } }, RADAR));
    radio.observe(time, () => ({ time, listener, aircraft: [], tracks: [] }));
    const sent = radio.next(time, { busy: time < 30, routine: true });
    if (sent) heard.push(sent.text);
  }
  assert.deepEqual(heard.slice(0, 2), ["Jackal One, unable.", "Jackal One, Moray Radar. Roger. Nobody will be watching the ship."]);
  assert.ok(heard.some(t => /Scramble/.test(t)));
});
