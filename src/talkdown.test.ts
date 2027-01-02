import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { offset } from "./airfieldGeometry.ts";
import type { AutonomousAircraft } from "./autonomousAircraft.ts";
import { findLanding, landingRunways, type LandingRunway } from "./landing.ts";
import { createMorayTheatre } from "./morayTheatre.ts";
import { OUTER_STYLES } from "./outerTerrain.ts";
import type { SentRadio } from "./radioNetwork.ts";
import { AIR_START, region } from "./scenario.ts";
import { createNavRadio } from "./navRadio.ts";
import { headingText } from "./navigator.ts";
import { runwayApproach, runwayReadout, startMoray } from "./sortie.ts";
import { createStores } from "./stores.ts";
import { createTalkdown, TALKDOWN_REACH, type TalkdownFix } from "./talkdown.ts";
import { createTerrainStore } from "./terrain.ts";

const [lossie] = region.airfields, FEET = 0.3048, DEGREE = Math.PI / 180, STEP = 0.25;
const all = region.airfields.flatMap(f => landingRunways(f));
const pick = (id: string) => findLanding(region.airfields, id)!;
const bytes = readFileSync(new URL("../public/terrain/overview.bin", import.meta.url));
const terrain = createTerrainStore(region.manifest, new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2), OUTER_STYLES.moray, region.airfields);
const ground = (north: number, east: number) => terrain.groundHeight(east, north);

interface Begin { range: number; right: number; turn: number; feet: number; limit?: number; knots?: number; again?: boolean; bank?: number }
/**
 * A pilot who sees nothing and does only what the controller says, about two seconds late, with a heading they never
 * quite hold and a descent they set by feel.
 */
function fly(l: LandingRunway, { range, right, turn, feet, limit = 1500, knots = 250, again, bank = 35 }: Begin, traffic: (t: number) => { id: string; state: AutonomousAircraft }[] = () => [], sag = 0) {
  const theatre = createMorayTheatre(lossie, ground), base = startMoray("airborne", lossie, AIR_START), { runway: r } = l;
  let [east, north] = offset(r.centre, r.heading, -r.length / 2 + r.displaced[0] + 300 - range, right);
  let heading = r.heading + turn, altitude = feet * FEET, wanted = heading, way = 0, speed = knots * 0.5144, slow = speed, level: number | undefined = altitude, rate = 0;
  const heard: (SentRadio & { position?: { range: number; right: number; speed: number; heading: number } })[] = [], todo: { at: number; keys: readonly string[] }[] = [];
  let lowest = Infinity;
  for (let t = 0; t < limit; t += STEP) {
    speed = Math.max(slow, speed - 1.2 * STEP);
    const flight = { ...base, simulationTime: t, altitudeMeters: altitude, headingRadians: heading, positionNed: { x: north, y: east, z: -altitude },
      velocityNed: { x: speed * Math.cos(heading), y: speed * Math.sin(heading), z: 0 } };
    const a = runwayApproach(flight, l.field, r);
    if (heard.some(c => c.clips?.includes("decision"))) return { a, heard, t, lowest };
    if (!again && heard.some(c => c.priority === "urgent")) return { a, heard, t, lowest, around: true };
    lowest = Math.min(lowest, a.final && a.range < 9000 ? Infinity : altitude - ground(north, east));
    theatre.observe(flight, () => traffic(t), () => [], l, true);
    const call = theatre.next(t, { busy: false, routine: true });
    if (call) { heard.push({ ...call, position: { range: a.range, right: a.right, speed, heading } }); if (call.stationId === "moray-talkdown") todo.push({ at: t + call.seconds + 2, keys: call.clips! }); }
    while (todo[0]?.at <= t) {
      const { keys } = todo.shift()!, has = (k: string) => keys.includes(k), slope = 68 * Math.tan(3 * DEGREE);
      if (keys.some(k => /^(steer|turn)/.test(k))) wanted = (Number(keys.slice(-3).map(k => k.slice(5)).join("")) + 0.5) * DEGREE, way = has("turnRight") ? 1 : has("turnLeft") ? -1 : 0;
      const to = keys.find(k => k.startsWith("feet"));
      if (to) level = Number(to.slice(4)) * FEET;
      if (has("goAround") || has("breakOff") || has("breakFast")) { level = 2000 * FEET; slow = 128; speed = Math.max(speed, 110); }
      if (has("slow250")) slow = Math.min(slow, 128);
      if (has("checks") || has("fast")) slow = 68;
      if (has("beginDescent")) { level = undefined; rate = slope * (1 + sag); }
      if (has("slightHigh")) rate = slope * 1.15;
      if (has("high")) rate = slope * 1.45;
      if (has("slightLow")) rate = slope * 0.85;
      if (has("low")) rate = slope * 0.55;
      if (has("onPath")) rate += (slope - rate) * 0.7;
    }
    let off = Math.atan2(Math.sin(wanted - heading), Math.cos(wanted - heading));
    if (Math.abs(off) > 2 && way) off = way * Math.abs(off);
    const most = (9.81 * Math.tan(bank * DEGREE) / speed) * STEP;
    heading += Math.max(-most, Math.min(most, off * 0.3));
    altitude += level === undefined ? -rate * STEP : Math.max(-8 * STEP, Math.min(8 * STEP, level - altitude));
    north += speed * Math.cos(heading) * STEP; east += speed * Math.sin(heading) * STEP;
  }
  return { a: undefined, heard, t: limit, lowest };
}
const text = (heard: SentRadio[]) => heard.map(c => c.simulationTime.toFixed(0).padStart(5) + " " + c.text).join("\n");

test("flying only what the controller says ends on the centreline and glidepath, from anywhere, for every runway", () => {
  const starts: Begin[] = [
    { range: 16_000, right: 400, turn: 0, feet: 1500 }, { range: 25_000, right: 9000, turn: 2, feet: 5000, knots: 410 },
    { range: 2000, right: -5000, turn: Math.PI, feet: 1000 }, { range: -4000, right: 300, turn: 0.2, feet: 3000 },
    { range: 9000, right: -3000, turn: -1.5, feet: 2000 }, { range: 6000, right: 100, turn: Math.PI, feet: 800, knots: 410 },
    { range: 17_500, right: 10_000, turn: -0.7, feet: 2000, knots: 410 },
  ];
  for (const l of all) for (const [i, start] of starts.entries()) {
    const { a, heard, t, around, lowest } = fly(l, start, undefined, i % 2 ? 0.12 : -0.12);
    if (process.env.SHOW === l.id + i) console.log(text(heard));
    const where = `${l.id} from start ${i}, ${Math.round(t)} s:\n${text(heard)}`;
    assert.ok(a && !around, where);
    if (process.env.SHOW === "all") console.log(l.id, i, Math.round(t), a.right.toFixed(1), a.error.toFixed(1), Math.round(lowest));
    assert.ok(Math.abs(a.right) < 25 && Math.abs(a.error) < 12, `${a.right.toFixed(0)} m right, ${a.error.toFixed(0)} m high, ${where}`);
    assert.ok(lowest > 150, `${lowest.toFixed(0)} m above the ground, ${where}`);
    const calls = heard.map(c => c.clips!.join(" "));
    // One heading for each turn, and never a long silence.
    const turns = heard.filter(c => /^(turn|steer)/.test(c.clips![0]));
    turns.forEach((c, j) => assert.ok(!j || c.simulationTime - turns[j - 1].simulationTime > 15, `two headings for one turn, ${where}`));
    heard.forEach((c, j) => assert.ok(!j || c.simulationTime - heard[j - 1].simulationTime < 60, `silence, ${where}`));
    assert.ok(heard.filter(c => /^feet1500/.test(c.clips![1] ?? "")).length <= 1, `heights change back and forth, ${where}`);
    // Slow, lined up and pointing the right way before starting down or being cleared.
    for (const c of heard) if (/beginDescent|^clear$/.test(c.clips!.join(" "))) {
      const at = c.position!;
      assert.ok(Math.abs(at.right) <= Math.max(45, at.range * 0.016) && at.speed < 90, `${c.text} at ${JSON.stringify(at)}, ${where}`);
    }
    for (const once of ["identified", "checks", "beginDescent", "clear", "decision"]) assert.equal(calls.filter(c => c.split(" ").includes(once)).length, 1, `${once}, ${where}`);
  }
});

const blocker = (l: LandingRunway): AutonomousAircraft => ({ aircraftId: "phantom-fgr2", phase: "landing", north: l.runway.centre[1], east: l.runway.centre[0], altitude: l.field.elevation, heading: l.runway.heading, speed: 20, route: [], waypoint: 0 });
const straightIn: Begin = { range: 16_000, right: 0, turn: 0, feet: 1500 };

test("from a couple of hundred random starts nobody is lost, few are sent around, and those get down next time", () => {
  let seed = 7, sentRound = 0;
  const random = (low: number, high: number) => low + (high - low) * ((seed = seed * 16_807 % 2_147_483_647) / 2_147_483_647);
  for (let i = 0; i < 240; i++) {
    const l = all[i % all.length], start = { range: random(-15_000, 30_000), right: random(-18_000, 18_000), turn: random(0, 6.28), feet: random(2000, 7000), knots: random(200, 450), again: true };
    const { a, heard } = fly(l, start, undefined, random(-0.15, 0.15)), where = `${l.id} ${JSON.stringify(start)}:\n${text(heard)}`;
    assert.ok(a, where);
    assert.ok(Math.abs(a.right) < 45 && Math.abs(a.error) < 20, `${a.right.toFixed(0)} m right, ${a.error.toFixed(0)} m high, ${where}`);
    const tries = heard.filter(c => c.priority === "urgent").length;
    if (tries) sentRound++;
    assert.ok(tries < 2, where);
  }
  if (process.env.SHOW) console.log("sent round", sentRound);
  assert.ok(sentRound < 12, `${sentRound} sent around`);
});

test("a slow turn is left to finish: no new heading part way round, and none said twice", () => {
  for (const l of all) for (const bank of [15, 20]) {
    const { a, heard } = fly(l, { range: 20_900, right: 4000, turn: -2.6, feet: 1000, knots: 410, again: true, bank });
    const said = heard.filter(c => /^(turn|steer)/.test(c.clips![0])), where = `${l.id} at ${bank} degrees:\n${text(heard)}`;
    assert.ok(a, where);
    said.forEach((c, i) => assert.ok(!i || c.text !== said[i - 1].text, `said twice, ${where}`));
    // Heading when each call came, against the one it replaced.
    said.forEach((c, i) => {
      if (!i) return;
      const before = Number(said[i - 1].clips!.slice(-3).map(k => k.slice(5)).join("")) * DEGREE, left = Math.abs(Math.atan2(Math.sin(before - c.position!.heading), Math.cos(before - c.position!.heading)));
      assert.ok(left < 0.25, `${c.text} with ${Math.round(left / DEGREE)} degrees still to turn, ${where}`);
    });
  }
});

test("the controller holds back the clearance while the runway is in use, and sends the player around if it stays that way", () => {
  const l = pick("lossiemouth-23"), on = (until: number) => (t: number) => t < until ? [{ id: "aircraft:phantom-patrol-1", state: blocker(l) }] : [];
  const soon = fly(l, straightIn, on(120)), calls = soon.heard.map(c => c.clips!.join(" "));
  assert.ok(!soon.around && calls.indexOf("continue") > 0 && calls.indexOf("clear") > calls.indexOf("continue"), text(soon.heard));
  const never = fly(l, straightIn, on(Infinity));
  assert.ok(never.around && never.a!.range > 1200 && !never.heard.some(c => c.clips?.includes("clear")), text(never.heard));
  assert.equal(never.heard.at(-1)!.priority, "urgent");
  // The tower does not talk over the controller.
  assert.ok(![...soon.heard, ...never.heard].some(c => c.stationId.endsWith("tower")));
});

test("a dangerous approach is sent around once, then brought back for another", () => {
  const talkdown = createTalkdown(), heard: string[] = [];
  const at = (time: number, range: number, right: number, error: number): TalkdownFix => ({ time, id: "a", number: "23", runwayHeading: 0, range, right, error, heading: 0, speed: 68,
    altitudeFt: 700, safeFt: () => 800, blocked: false, wait: false });
  const hear = (f: TalkdownFix) => { const c = talkdown.observe(f); if (c) { heard.push(c.keys.join(" ")); talkdown.sent(c.keys, f.time, 2); } };
  for (let t = 0; t < 40; t += 0.25) hear(at(t, 5000 - 68 * t, 0, -t * 2));
  assert.equal(heard.filter(c => c === "goAround").length, 1, heard.join("\n"));
  assert.ok(heard.some(c => c.startsWith("low")) && heard.indexOf("goAround") > heard.findIndex(c => c.startsWith("low")));
  for (let t = 60; t < 90; t += 0.25) hear(at(t, -2000 - 68 * (t - 60), 0, 200));
  assert.match(heard.slice(heard.indexOf("goAround")).join("\n"), /turn(Left|Right) digit/);
});

test("Ark Royal allows a correcting outer-final deviation but still waves off an unrecoverable or fouled approach", () => {
  const check = (right: number, heading: number, blocked = false, range = 3500) => {
    const controller = createTalkdown(), fix = (time: number): TalkdownFix => ({ time, id: "ark", number: "", runwayHeading: 0,
      range, right, error: 0, heading, speed: 68, altitudeFt: 700, safeFt: () => 0, blocked, wait: false, deck: { bolter: false } });
    const first = controller.observe(fix(0))!;
    if (first.urgent) return first;
    controller.sent(first.keys, 0, 0.5);
    return controller.observe(fix(1));
  };
  assert.ok(!check(260, -0.06)?.urgent, "closing onto the line from just outside the outer guide");
  assert.equal(check(260, 0.06)?.urgent, true, "moving further away");
  assert.equal(check(140, -0.06, false, 1500)?.urgent, true, "too close for the same correction");
  assert.equal(check(0, 0, true, 2200)?.urgent, true, "a fouled deck always requires a wave-off");
});

test("the display follows the controller, and the navigator leaves the headings to them", () => {
  const l = pick("kinloss-26"), stores = createStores("lossiemouth"), nav = createNavRadio(region.airfields, lossie), f = startMoray("airborne", lossie, AIR_START);
  stores.landing = l;
  stores.talkdown = true;
  assert.equal(nav.update(f, stores, null), null);
  const steer = { stage: "in" as const, heading: Math.PI, heightFt: 1500, descending: false };
  assert.match(runwayReadout(f, runwayApproach(f, l.field, l.runway), headingText, steer).text, /^TALKDOWN 26 · (. )?180°\n1,500 FT$/);
  assert.equal(runwayReadout(f, runwayApproach(f, l.field, l.runway), headingText, null).cue, "NO CONTACT");
  // On the glidepath eight kilometres out, further than the ordinary guidance reaches.
  const [east, north] = offset(l.runway.centre, l.runway.heading, -l.runway.length / 2 + l.runway.displaced[0] + 300 - 8000, 0);
  const far = { ...f, headingRadians: l.runway.heading, altitudeMeters: l.field.elevation + 2.58 + 8000 * Math.tan(3 * DEGREE), positionNed: { x: north, y: east, z: 0 } };
  assert.ok(!runwayApproach(far, l.field, l.runway).final);
  assert.match(runwayReadout(far, runwayApproach(far, l.field, l.runway, TALKDOWN_REACH), headingText, { ...steer, stage: "final", descending: true }).text, /ON LINE · ON SLOPE/);
});
