import assert from "node:assert/strict";
import test from "node:test";
import { createFighter, type Rails } from "./fighter.ts";
import { createInterceptRadar, type AirTarget } from "./interceptRadar.ts";
import { createFlightState, type FlightState } from "./simulation.ts";

const NM = 1852, DT = 1 / 120, rail = Array.from({ length: 4 }, () => ({ x: 0, y: 0, z: 1 })), rails: Rails = { sidewinder: rail, sparrow: rail };
const base = createFlightState("runway", 0), BEAR = "bear", SABRE = "sabre";
/** Level, heading north. */
const at = (time: number, north: number, speed = 250, altitude = 8000): FlightState => ({ ...base, onGround: false, simulationTime: time, altitudeMeters: altitude, orientation: { x: 0, y: 0, z: 0, w: 1 },
  positionNed: { x: north, y: 0, z: -altitude }, velocityNed: { x: speed, y: 0, z: 0 } });
const target = (north: number, more: Partial<AirTarget> = {}): AirTarget => ({ id: BEAR, north, east: 0, altitude: 8000, heading: 0, speed: 197, ...more });
const rig = () => createFighter(() => 0, rails, id => id === SABRE, id => id === BEAR);
function engage({ range, kind, more = {}, release = Infinity, seconds = 45, cleared = true }: { range: number; kind: "sidewinder" | "sparrow"; more?: Partial<AirTarget>; release?: number; seconds?: number; cleared?: boolean }) {
  const f = rig(), t = target(range * NM, more), hits: string[] = [];
  if (kind === "sidewinder") f.missiles.select();
  let north = 0, shot: string | undefined, cue = "", away = 0;
  for (let i = 0; i < seconds / DT; i++) {
    const time = i * DT, flight = at(time, north);
    north += 250 * DT;
    t.north += Math.cos(t.heading) * t.speed * DT; t.east += Math.sin(t.heading) * t.speed * DT;
    if (time > away + release && f.radar.lock) f.radar.next();
    hits.push(...f.step(flight, DT, [t], BEAR));
    if (!shot && time > 8) { cue = f.cue(flight); shot = f.fire(flight, () => cleared); away = time; }
  }
  return { hits, shot, cue, f, t };
}

test("the radar finds a Bear far out and a fighter closer in, ahead of the nose only, and locks the one it was sent to", () => {
  const run = (t: AirTarget, wanted?: string) => { const r = createInterceptRadar(() => 0, id => id === SABRE, id => id === BEAR); for (let i = 0; i < 1200; i++) r.step(at(i * DT, 0, 0), [t], wanted); return r; };
  const far = run(target(50 * NM), BEAR);
  assert.equal(far.lock?.id, BEAR);
  assert.ok(Math.abs(far.lock!.rangeNm - 50) < 0.1);
  assert.equal(run(target(50 * NM)).lock, undefined, "nothing is locked unasked");
  assert.equal(run(target(50 * NM, { id: SABRE })).view().echoes.length, 0);
  assert.equal(run(target(20 * NM, { id: SABRE })).view().echoes[0].friendly, true);
  assert.equal(run(target(-20 * NM), BEAR).view().echoes.length, 0, "nothing behind");
  assert.ok(run(target(20 * NM, { east: 20 * NM })).view().echoes[0].azimuth > 0.7, "right is positive");
});
test("hills hide a target, and the crew can let a lock go", () => {
  const wall = createInterceptRadar(n => Math.abs(n - 10 * NM) < 500 ? 9000 : 0, () => false, () => true);
  for (let i = 0; i < 1200; i++) wall.step(at(i * DT, 0, 0), [target(20 * NM)], BEAR);
  assert.equal(wall.lock, undefined);
  const r = createInterceptRadar(() => 0, () => false, () => true), step = (i: number) => r.step(at(i * DT, 0, 0), [target(20 * NM)], BEAR);
  for (let i = 0; i < 1200; i++) step(i);
  r.next();
  for (let i = 1200; i < 1500; i++) step(i);
  assert.equal(r.lock, undefined, "it is not taken again behind the crew's back");
  r.next();
  assert.equal(r.lock?.id, BEAR);
});
test("missiles fired when the sight says in range bring the target down", () => {
  for (const shot of [{ range: 2, kind: "sidewinder" }, { range: 4, kind: "sparrow" }, { range: 12, kind: "sparrow", more: { heading: Math.PI } }, { range: 8, kind: "sparrow", more: { heading: 2.4 } }] as const) {
    const { hits, cue, t } = engage(shot);
    assert.deepEqual([cue, hits, t.down], ["IN RANGE", [BEAR], true], JSON.stringify(shot));
  }
});
test("a Sparrow misses when the radar lets go, and a Sidewinder will not go from in front", () => {
  assert.deepEqual(engage({ range: 6, kind: "sparrow", release: 1 }).hits, []);
  const front = engage({ range: 3.7, kind: "sidewinder", more: { heading: Math.PI }, seconds: 9 });
  assert.deepEqual([front.shot, front.f.missiles.left.sidewinder], ["refused", 4]);
});
test("too far is said, and a wasted shot does not reach", () => {
  const { cue, hits } = engage({ range: 13, kind: "sparrow" });
  assert.deepEqual([cue, hits], ["OUT OF RANGE", []]);
});
test("nobody fires on one of ours, and firing without leave takes a second press", () => {
  const f = rig(), sabre = target(3 * NM, { id: SABRE });
  for (let i = 0; i < 1200; i++) f.step(at(i * DT, 0, 197), DT, [sabre], SABRE);
  assert.equal(f.cue(at(10, 0)), "FRIENDLY");
  assert.equal(f.fire(at(10, 0), () => true), "refused");
  const g = rig(), bear = target(5 * NM);
  for (let i = 0; i < 1200; i++) g.step(at(i * DT, 0, 0), DT, [bear], BEAR);
  const no = () => false;
  assert.deepEqual([10, 17, 19].map(t => g.fire(at(t, 0), no)), ["warned", "warned", "fired"]);
  assert.equal(g.missiles.left.sparrow, 3);
});
