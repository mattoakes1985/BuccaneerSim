import assert from "node:assert/strict";
import test from "node:test";
import { damagedFrom, damageReport, overstrained, soundAirframe, stepAirframeDamage, type AirframeDamage } from "./airframeDamage.ts";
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
test("a low attack is clear of her own bombs; only dropping them almost underneath hurts, and never cripples", () => {
  for (const height of [304.8, 150, 60]) assert.equal(drop(height).airframe, undefined, `${height} m`);
  const near = drop(25);
  assert.match(damageReport(near), /^DAMAGE · /);
  assert.ok(near.airframe!.drag > 0.1 && near.airframe!.drag < 0.5);
});

test("a stick of bombs does no more harm than its nearest one", () => {
  const s = level(30), below = { ...s.positionNed, z: 0 };
  stepAirframeDamage(s, s, [below]);
  const one = s.airframe;
  for (let i = 0; i < 8; i++) stepAirframeDamage(s, s, [below]);
  assert.deepEqual(s.airframe, one);
});

test("full stick in a hard turn never bends her, even with take-off trim left on; holding nose-up trim as well does, after a warning", () => {
  const turn = (state: FlightState, trim: number) => {
    let warnedAt = Infinity, bentAt = Infinity, most = 0;
    for (let i = 0; i < 120 * 15; i++) {
      const roll = Math.max(-1, Math.min(1, 4 * (1.3 - state.rollRadians) - 2 * state.angularVelocityBody.x)), before = state;
      state = stepFlight(state, { ...neutralControls, throttle: 1, pitch: 1, roll, pitchTrim: trim });
      stepAirframeDamage(state, before, []);
      most = Math.max(most, state.loadFactor);
      if (overstrained(state)) warnedAt = Math.min(warnedAt, i / 120);
      if (damageReport(state)) bentAt = Math.min(bentAt, i / 120);
    }
    return { warnedAt, bentAt, most };
  };
  const fast = fly(level(), 90, s => ({ throttle: 1, pitch: Math.max(-1, Math.min(1, (600 - s.altitudeMeters) / 1000 - 4 * s.pitchRadians - s.angularVelocityBody.y)) }));
  assert.ok(fast.airspeedKnots > 530, `${fast.airspeedKnots} kt`);
  // Trim left over from take-off adds to the stick.
  for (const start of [level(), fast, { ...fast, pitchTrim: 0.2, trimReferenceMps: 87 }]) {
    const { bentAt, most } = turn(start, 0);
    assert.equal(bentAt, Infinity, `${most} G`);
  }
  const forced = turn(fast, 1);
  assert.ok(forced.most > 8 && forced.bentAt > forced.warnedAt + 1, JSON.stringify(forced));
});

test("pulling well past the limits and landing very hard do damage; ordinary flying and landing do none", () => {
  const strain = (loadFactor: number, seconds: number) => {
    const s = { ...level(), loadFactor, rollRadians: -1 };
    for (let i = 0; i < seconds * 120; i++) stepAirframeDamage(s, s, []);
    return s.airframe;
  };
  assert.equal(strain(7.4, 60), undefined);
  assert.equal(strain(9, 1)!.wing, 0, "a brief snatch is forgiven");
  assert.ok(strain(9, 5)!.wing < -0.2);
  assert.ok(strain(-7, 5)!.drag > 0.2);
  const land = (sink: number) => {
    const s = { ...level(), onGround: true };
    stepAirframeDamage(s, { ...level(), verticalSpeedMps: -sink }, []);
    return s.airframe;
  };
  assert.equal(land(5), undefined);
  assert.ok(land(12)!.leak > 1);
});

test("easing off clears the strain", () => {
  const s = { ...level(), loadFactor: 9 };
  for (let i = 0; i < 120; i++) stepAirframeDamage(s, s, []);
  assert.ok(overstrained(s));
  s.loadFactor = 4;
  for (let i = 0; i < 240; i++) stepAirframeDamage(s, s, []);
  assert.ok(!overstrained(s) && !damageReport(s));
});

test("a link can start her damaged", () => {
  assert.equal(damagedFrom(""), undefined);
  assert.equal(damageReport({ ...level(), airframe: damagedFrom("port,fuel") }), "DAMAGE · PORT WING · FUEL LEAK · SKIN");
});
