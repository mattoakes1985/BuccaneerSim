import assert from "node:assert/strict";
import test from "node:test";
import { damagedFrom, damageReport, soundAirframe, stepAirframeDamage, type AirframeDamage } from "./airframeDamage.ts";
import { createFlightState, neutralControls, stepFlight, type FlightControls, type FlightState } from "./simulation.ts";
import { createSimulationSession } from "./simulationSession.ts";
import { createStores, releaseStores } from "./stores.ts";

const level = (altitudeMetres = 600) => createFlightState("airborne", 0, { altitudeMetres });
const hurt = (damage: Partial<AirframeDamage>, altitude?: number): FlightState => ({ ...level(altitude), airframe: { ...soundAirframe(), ...damage } });
function fly(state: FlightState, seconds: number, controls: (s: FlightState) => Partial<FlightControls> = () => ({})) {
  for (let i = 0; i < seconds * 120; i++) state = stepFlight(state, { ...neutralControls, ...controls(state) });
  return state;
}

test("an aircraft with nothing wrong flies exactly as one that has never been damaged", () => {
  const { airframe, ...rest } = fly(hurt({}), 20);
  assert.ok(airframe);
  assert.deepEqual(rest, fly(level(), 20));
});

test("a damaged wing rolls her towards it, and opposite stick still holds her level, even at the worst", () => {
  assert.ok(fly(hurt({ wing: -0.5 }), 4).rollRadians < -0.15);
  assert.ok(fly(hurt({ wing: 0.5 }), 4).rollRadians > 0.15);
  const worst = fly(hurt({ wing: -1, controls: 0.5, drag: 1 }, 1500), 40, s => ({ roll: Math.max(-1, Math.min(1, -4 * s.rollRadians - 2 * s.angularVelocityBody.x)), throttle: 1 }));
  assert.ok(Math.abs(worst.rollRadians) < 0.2 && worst.airspeedKnots > 250, `${worst.rollRadians} rad, ${worst.airspeedKnots} kt`);
});

test("lost thrust and torn skin slow her, a leak empties the tanks, and stiff controls answer less", () => {
  const sound = fly(level(), 30);
  assert.ok(fly(hurt({ engine: 0.5 }), 30).airspeedKnots < sound.airspeedKnots - 10);
  assert.ok(fly(hurt({ drag: 1 }), 30).airspeedKnots < sound.airspeedKnots - 10);
  const leaking = fly(hurt({ leak: 5 }), 30);
  assert.ok(Math.abs(sound.fuelKg - leaking.fuelKg - 150) < 5 && Math.abs(leaking.massKg - sound.massKg + 150) < 5);
  const roll = (s: FlightState) => fly(s, 1, () => ({ roll: 1 })).rollRadians;
  assert.ok(roll(hurt({ controls: 0.5 })) < 0.65 * roll(level()));
});

/** Drops one bomb from level flight over the sea, in a real session. */
function drop(altitudeMetres: number) {
  const stores = createStores("free"), session = createSimulationSession(level(altitudeMetres), stores, true);
  releaseStores(stores, session.flight, () => 0);
  for (let i = 0; i < 100; i++) session.advance(neutralControls, 0.1, { groundHeightMetres: () => 0 }, () => 0);
  assert.equal(stores.rounds[0].phase, "miss");
  return session.flight;
}
test("her own bombs hurt her when dropped too low, and not from the height the strike starts at", () => {
  assert.equal(drop(304.8).airframe, undefined);
  assert.equal(damageReport(drop(304.8)), "");
  assert.ok(drop(60).airframe!.drag > 0.1);
  assert.match(damageReport(drop(60)), /^DAMAGE · /);
});

test("pulling well past the limits and landing very hard do damage; ordinary flying and landing do none", () => {
  const strain = (loadFactor: number, seconds: number) => {
    const s = { ...level(), loadFactor, rollRadians: -1 };
    for (let i = 0; i < seconds * 120; i++) stepAirframeDamage(s, s, []);
    return s.airframe;
  };
  assert.equal(strain(6.4, 10), undefined);
  assert.ok(strain(8, 2)!.wing < -0.3);
  assert.ok(strain(-5, 2)!.drag > 0.3);
  const land = (sink: number) => {
    const s = { ...level(), onGround: true };
    stepAirframeDamage(s, { ...level(), verticalSpeedMps: -sink }, []);
    return s.airframe;
  };
  assert.equal(land(5), undefined);
  assert.ok(land(12)!.leak > 1);
});

test("a link can start her damaged", () => {
  assert.equal(damagedFrom(""), undefined);
  assert.equal(damageReport({ ...level(), airframe: damagedFrom("port,fuel") }), "DAMAGE · PORT WING · FUEL LEAK · SKIN");
});
