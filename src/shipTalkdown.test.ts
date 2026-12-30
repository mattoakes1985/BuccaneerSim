import assert from "node:assert/strict";
import test from "node:test";
import { DECK, carrierPose, landingOffset } from "./carrier.ts";
import { headingText } from "./navigator.ts";
import { createMorayTheatre } from "./morayTheatre.ts";
import type { SentRadio } from "./radioNetwork.ts";
import { AIR_START, region } from "./scenario.ts";
import { arkApproach, arkReadout, caught } from "./shipTalkdown.ts";
import { createCarrierFlight, neutralControls, SIMULATION_STEP_SECONDS, stepFlight, type FlightState } from "./simulation.ts";
import { startMoray } from "./sortie.ts";

const [lossie] = region.airfields, FEET = 0.3048, DEGREE = Math.PI / 180, STEP = 0.25;
const task = { objective: "ark", contact: "", selected: "destroyer", training: false } as const;

interface Begin { north: number; east: number; heading: number; feet: number; knots?: number; time?: number; hook?: boolean; sag?: number }
/** A pilot who sees nothing and does what Ark Royal says, about a second and a half late, holding headings and descents roughly. */
function fly({ north, east, heading, feet, knots = 250, time = 0, hook = true, sag = 0 }: Begin, limit = 1500, change: (f: FlightState, t: number) => Partial<FlightState> = () => ({})) {
  const theatre = createMorayTheatre(lossie, () => 0), base = startMoray("airborne", lossie, AIR_START), ship = carrierPose(time);
  north += ship.north; east += ship.east;
  let altitude = feet * FEET, wanted = heading, way = 0, speed = knots * 0.5144, slow = speed, level: number | undefined = altitude, rate = 0;
  const heard: SentRadio[] = [], todo: { at: number; keys: readonly string[] }[] = [];
  for (let t = time; t < time + limit; t += STEP) {
    speed = Math.max(slow, speed - 1.2 * STEP);
    const plain: FlightState = { ...base, simulationTime: t, altitudeMeters: altitude, headingRadians: heading, gearDown: true, carrier: { ...base.carrier!, hook },
      positionNed: { x: north, y: east, z: -altitude }, velocityNed: { x: speed * Math.cos(heading), y: speed * Math.sin(heading), z: 0 } };
    const flight = { ...plain, ...change(plain, t) }, a = arkApproach(flight, theatre.steer()?.stage);
    if (theatre.steer()?.stage === "final" && a.range < 250) return { a, heard, t, flight };
    if (heard.some(c => c.priority === "urgent")) return { a, heard, t, flight, around: true };
    theatre.observe(flight, () => [], () => [], undefined, true, task);
    const call = theatre.next(t, { busy: false, routine: true });
    if (call) { heard.push(call); if (call.stationId === "ark-royal") todo.push({ at: t + call.seconds + 1, keys: call.clips! }); }
    while (todo[0]?.at <= t) {
      const { keys } = todo.shift()!, has = (k: string) => keys.includes(k), slope = 67 * 0.0502;
      if (keys.some(k => /^(steer|turn)/.test(k))) wanted = (Number(keys.slice(-3).map(k => k.slice(5)).join("")) + 0.3) * DEGREE, way = has("turnRight") ? 1 : has("turnLeft") ? -1 : 0;
      const to = keys.find(k => k.startsWith("feet"));
      if (to) level = Number(to.slice(4)) * FEET;
      if (has("slow250")) slow = Math.min(slow, 128);
      if (has("checks") || has("fast")) slow = 67;
      if (has("beginDescent")) { level = undefined; rate = slope * (1 + sag); }
      if (has("slightHigh")) rate = slope * 1.12;
      if (has("high")) rate = slope * 1.35;
      if (has("slightLow")) rate = slope * 0.88;
      if (has("low")) rate = slope * 0.6;
      if (has("onPath")) rate += (slope - rate) * 0.7;
    }
    // The deck is in sight by now, and the sight shows which way to turn.
    if (heard.some(c => c.clips?.includes("decision"))) wanted = theatre.steer()!.heading;
    let off = Math.atan2(Math.sin(wanted - heading), Math.cos(wanted - heading));
    if (Math.abs(off) > 2 && way) off = way * Math.abs(off);
    const most = (9.81 * Math.tan(35 * DEGREE) / speed) * STEP;
    heading += Math.max(-most, Math.min(most, off * 0.3));
    altitude += level === undefined ? -rate * STEP : Math.max(-8 * STEP, Math.min(8 * STEP, level - altitude));
    north += speed * Math.cos(heading) * STEP; east += speed * Math.sin(heading) * STEP;
  }
  return { a: undefined, heard, t: time + limit, flight: base };
}
const text = (heard: SentRadio[]) => heard.map(c => c.simulationTime.toFixed(0).padStart(5) + " " + c.text).join("\n");

test("the approach is a still runway for an aircraft flying it, and ends on the wires", () => {
  const f = createCarrierFlight("approach", 500), a = arkApproach(f);
  assert.ok(Math.abs(a.right) < 1 && Math.abs(a.error) < 1.5, JSON.stringify(a));
  const later = { ...f, simulationTime: 510, positionNed: { ...f.positionNed, x: f.positionNed.x + 10 * f.velocityNed.x, y: f.positionNed.y + 10 * f.velocityNed.y } };
  const b = arkApproach(later);
  assert.ok(Math.abs(b.right) < 1 && Math.abs(a.range - b.range - 10 * Math.hypot(f.velocityNed.x, f.velocityNed.y)) < 3 && Math.abs(b.course - a.course) < 0.002);
});

test("doing only what Ark Royal says brings an aircraft to the wires, from anywhere", () => {
  let seed = 11, worst = { right: 0, error: 0 }, around = 0;
  const random = (low: number, high: number) => low + (high - low) * ((seed = seed * 16_807 % 2_147_483_647) / 2_147_483_647);
  for (let i = 0; i < 60; i++) {
    const begin: Begin = { north: random(-25_000, 25_000), east: random(-25_000, 25_000), heading: random(0, 6.28), feet: random(1000, 6000), knots: random(200, 420), time: random(0, 6000), sag: random(-0.12, 0.12) };
    if (Math.hypot(begin.north, begin.east) < 4000) continue;
    const r = fly(begin), where = `${i} ${JSON.stringify(begin)}, ${Math.round(r.t - begin.time!)} s:\n${text(r.heard)}`;
    if (process.env.SHOW === String(i)) console.log(where, r.a);
    assert.ok(r.a, where);
    if (r.around) { around++; if (process.env.SHOW) console.log("around", i, r.a, text(r.heard).split("\n").at(-1)); continue; }
    if (process.env.SHOW === "all") console.log(i, Math.round(r.t - begin.time!), r.a.right.toFixed(1), r.a.error.toFixed(1), r.heard.length);
    worst = { right: Math.max(worst.right, Math.abs(r.a.right)), error: Math.max(worst.error, Math.abs(r.a.error)) };
    for (const once of ["inboundArk", "identified", "checks", "beginDescent", "clear", "decision"]) assert.equal(r.heard.filter(c => c.clips!.includes(once)).length, 1, `${once}, ${where}`);
  }
  if (process.env.SHOW) console.log(worst, "around", around);
  assert.ok(worst.right < 8 && worst.error < 7, JSON.stringify(worst));
  assert.ok(around < 3, `${around} sent around`);
});

const near: Begin = { north: -16_000, east: 0, heading: 0, feet: 1500, knots: 200 };
test("a hook left up is noticed, a foul deck is a wave-off, and a bolter is brought round again", () => {
  const noHook = fly({ ...near, hook: false });
  assert.ok(noHook.heard.some(c => c.clips![0] === "hook"), text(noHook.heard));
  const bolted = createMorayTheatre(lossie, () => 0), f = createCarrierFlight("approach", 0), heard: SentRadio[] = [];
  const step = (flight: FlightState) => { bolted.observe(flight, () => [], () => [], undefined, true, task); const c = bolted.next(flight.simulationTime, { busy: false, routine: true }); if (c) heard.push(c); };
  for (let t = 0; t < 90; t += 0.25) {
    const past = t > 25;
    step({ ...f, simulationTime: t, altitudeMeters: past ? Math.min(450, 23 + (t - 25) * 10) : f.altitudeMeters + f.velocityNed.z * -t,
      carrier: { ...f.carrier!, phase: past && t < 32 ? "bolter" : "flying" }, positionNed: { ...f.positionNed, x: f.positionNed.x + t * f.velocityNed.x, y: f.positionNed.y + t * f.velocityNed.y } });
  }
  assert.equal(heard.filter(c => c.clips!.includes("bolter")).length, 1, text(heard));
  const after = heard.slice(heard.findIndex(c => c.clips!.includes("bolter")) + 1).map(c => c.clips!.join(" "));
  assert.ok(after.includes("again") && after.some(c => /^turn/.test(c)), text(heard));
});

test("Ark Royal's own approach start is talked all the way to the wires and welcomed aboard", () => {
  const theatre = createMorayTheatre(lossie, () => 0), heard: SentRadio[] = [];
  let state = createCarrierFlight("approach", 0);
  for (let i = 0; i < 60 / SIMULATION_STEP_SECONDS && state.carrier!.phase !== "taxi"; i++) {
    state = stepFlight(state, neutralControls);
    theatre.observe(state, () => [], () => [], undefined, true, task);
    const call = theatre.next(state.simulationTime, { busy: false, routine: true });
    if (call) heard.push(call);
  }
  assert.equal(state.carrier!.phase, "stopped");
  assert.ok(caught(state) && !heard.some(c => c.priority === "urgent") && heard.at(-1)!.clips!.includes("aboard"), text(heard));
  assert.ok(heard.some(c => c.clips!.includes("decision")), text(heard));
  if (process.env.SHOW) console.log(text(heard));
});

test("the display gives a heading and height, then the way back to the line and slope", () => {
  const f = createCarrierFlight("approach", 0), steer = { stage: "in" as const, heading: Math.PI, heightFt: 1500, descending: false };
  assert.match(arkReadout(f, steer, headingText)!.text, /^ARK ROYAL · . 180°\n1,500 FT$/);
  const final = { ...steer, stage: "final" as const, heading: f.headingRadians, descending: true };
  assert.match(arkReadout(f, final, headingText)!.text, /NM · .*\nON LINE · ON SLOPE$/);
  assert.equal(arkReadout({ ...f, altitudeMeters: f.altitudeMeters + 15 }, final, headingText)!.cue, "HIGH");
  assert.match(arkReadout({ ...f, positionNed: { ...f.positionNed, y: f.positionNed.y + 40 } }, final, headingText)!.cue, /^LEFT/);
  assert.equal(arkReadout({ ...f, carrier: { ...f.carrier!, phase: "stopped" } }, final, headingText), undefined);
  assert.ok(DECK > 0 && landingOffset(carrierPose(0), f.positionNed).along < 0);
});
