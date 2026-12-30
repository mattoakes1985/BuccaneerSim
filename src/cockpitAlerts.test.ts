import assert from "node:assert/strict";
import test from "node:test";
import { knock } from "./airframeDamage.ts";
import { createCockpitAlerts, type Alerts } from "./cockpitAlerts.ts";
import { createNavRadio } from "./navRadio.ts";
import { createShipGuns, RETURN_FIRE } from "./shipGuns.ts";
import { createFlightState, type FlightState } from "./simulation.ts";
import { createCruiser } from "./sovietCruiser.ts";

/** Holds station 2 km off her bow quarter, heading north with her to starboard, and collects what the crew is told. */
function watch(seconds: number, { attackAt = 0, hitAt = 0, mode = "attacked" }: { attackAt?: number; hitAt?: number; mode?: typeof RETURN_FIRE } = {}) {
  const ship = createCruiser(), guns = createShipGuns(ship, 1, mode), base = createFlightState("airborne", 0, { altitudeMetres: 600 });
  const at = (t: number): FlightState => ({ ...base, simulationTime: t, headingRadians: 0, positionNed: { x: ship.motion.north, y: ship.motion.east - 2000, z: -600 }, velocityNed: { x: 0, y: 0, z: 0 } });
  const alerts = createCockpitAlerts(at(0)), told: (Alerts & { t: number })[] = [];
  let airframe: FlightState["airframe"];
  for (let i = 1; i <= seconds * 20; i++) {
    const t = i / 20, flight = at(t);
    if (i === attackAt * 20) ship.nearMisses++;
    guns.step(flight);
    // Her real hits are chance, so only the one asked for counts here.
    flight.airframe = airframe;
    if (i === hitAt * 20) { knock(flight, { wing: -0.3, drag: 0.1 }); airframe = flight.airframe; }
    told.push({ ...alerts([guns], flight), t });
  }
  return told;
}
const calls = (told: ReturnType<typeof watch>) => told.filter(a => a.call).map(a => ({ t: a.t, ...a.call! }));

test("nothing sounds, lights or is said while she is only being watched", () => {
  for (const a of watch(120)) assert.ok(!a.tone && !a.call && !a.banner && !a.attention);
});

test("her gun radar is heard before the first shell, with the side she is on, and the line stays while she fires", () => {
  const told = watch(60, { attackAt: 5 }), [lock, open, still] = calls(told);
  assert.ok(lock.t >= 7.4 && lock.t < 8 && open.t >= 10 && open.t < 10.3, `${lock.t} ${open.t}`);
  assert.deepEqual(lock.keys, ["gunRadar", "clock3"]);
  assert.match(lock.caption, /Gun radar on us! 3 o'clock/);
  assert.match(open.caption, /shooting at us! 3 o'clock/);
  assert.match(still.caption, /still on us/);
  assert.ok(told.filter(a => a.t > 10.3).every(a => a.banner === "UNDER FIRE · 3 O'CLOCK"));
  assert.ok(told.some(a => a.tone === "radar") && told.filter(a => a.tone === "chirp").length > 8);
  assert.match(calls(watch(400, { attackAt: 5 })).at(-1)!.caption, /clear/);
});

test("a hit flashes the lights, sounds the alarm and says what was hit, once", () => {
  const told = watch(40, { attackAt: 5, hitAt: 20 }), hits = calls(told).filter(c => /hit/.test(c.caption));
  assert.equal(hits.length, 1);
  assert.equal(hits[0].t, 20);
  assert.match(hits[0].caption, /We're hit! It's the port wing/);
  assert.equal(told.filter(a => a.tone === "hit").length, 1);
  assert.ok(told.find(a => a.t === 21)!.attention && !told.at(-1)!.attention);
  assert.deepEqual(told.at(-1)!.parts, ["portWing", "skin"]);
});

test("starting with damage raises no alarm, and bending her in a turn is told apart from a hit", () => {
  const flight = createFlightState("airborne", 0, { altitudeMetres: 600 });
  knock(flight, { drag: 0.3 });
  const alerts = createCockpitAlerts(flight);
  assert.ok(!alerts([], flight).tone);
  const captions: string[] = [];
  let state = flight;
  for (let i = 0; i < 200; i++) { state = { ...state, simulationTime: i / 60 }; knock(state, { wing: 0.001 }); const { call } = alerts([], state); if (call) captions.push(call.caption); }
  assert.deepEqual(captions, ["We've bent her. It's the starboard wing."]);
});

test("a warning gets through when the navigator was told to be quiet, and can be said again", () => {
  const radio = createNavRadio([], undefined, "quiet"), warning = { keys: ["clock3" as const], caption: "Gun radar on us! 3 o'clock." };
  assert.equal(radio.interrupt(warning, 1), warning);
  assert.equal(radio.mode, "quiet");
});

test("pulling too hard shows a warning before anything is bent, and it goes when she is eased", () => {
  const flight = createFlightState("airborne", 0, { altitudeMetres: 600 }), alerts = createCockpitAlerts(flight), sound = { wing: 0, drag: 0, engine: 0, controls: 0, leak: 0 };
  const warned = alerts([], { ...flight, airframe: { ...sound, strain: 0.5 } });
  assert.ok(warned.attention && warned.banner === "OVER-G · EASE OFF" && !warned.call);
  const eased = alerts([], { ...flight, airframe: { ...sound, strain: 0 } });
  assert.ok(!eased.attention && !eased.banner);
});
