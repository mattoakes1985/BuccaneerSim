import assert from "node:assert/strict";
import test from "node:test";
import { crashed } from "./crash.ts";
import { createFlightState, neutralControls, type FlightState } from "./simulation.ts";
import { createSimulationSession } from "./simulationSession.ts";
import { createStores } from "./stores.ts";

const sea = { groundHeightMetres: () => 0, isSea: () => true }, land = { groundHeightMetres: () => 0 };
const bank = (degrees: number) => ({ w: Math.cos(degrees * Math.PI / 360), x: Math.sin(degrees * Math.PI / 360), y: 0, z: 0 });

/** Lets her fall from `metres` up with the given bank, sink rate and wheels, for up to ten seconds. */
function fall({ degrees = 0, sink = 5, wheels = false, over = sea, metres = 20 }: { degrees?: number; sink?: number; wheels?: boolean; over?: typeof sea | typeof land; metres?: number }) {
  const base = createFlightState("airborne", 0, { altitudeMetres: metres });
  const start: FlightState = { ...base, orientation: bank(degrees), velocityNed: { x: 100, y: 0, z: sink }, gearDown: wheels, gearPosition: wheels ? 1 : 0 };
  const session = createSimulationSession(start, createStores("free"), true);
  for (let i = 0; i < 100 && !session.flight.lost; i++) session.advance(neutralControls, 0.1, over, () => 0);
  return session;
}

test("touching the sea ends the flight, whichever way up, and the aircraft stays where it hit", () => {
  for (const degrees of [0, 90, 180]) {
    const session = fall({ degrees });
    assert.equal(session.flight.lost, "sea", `${degrees} degrees`);
    const { positionNed, simulationTime } = session.flight;
    for (let i = 0; i < 20; i++) session.advance({ ...neutralControls, pitch: 1, throttle: 1 }, 0.1, sea, () => 0);
    assert.deepEqual(session.flight.positionNed, positionNed);
    assert.equal(session.flight.simulationTime, simulationTime);
  }
});

test("on land a level arrival is survivable, wheels up or down, but not upside down or straight in", () => {
  assert.equal(fall({ over: land, wheels: true, sink: 3, metres: 5 }).flight.lost, undefined);
  assert.equal(fall({ over: land, sink: 3, metres: 5 }).flight.lost, undefined);
  assert.equal(fall({ over: land, degrees: 180 }).flight.lost, "ground");
  assert.equal(fall({ over: land, sink: 40 }).flight.lost, "ground");
});

test("flying low over the sea is safe, and a missed deck also ends the flight", () => {
  const low = createFlightState("airborne", 0, { altitudeMetres: 8 });
  assert.equal(crashed(low, low, sea), undefined);
  const miss = { ...low, carrier: { phase: "miss" } } as FlightState;
  assert.equal(crashed(miss, low, sea), "ship");
});
