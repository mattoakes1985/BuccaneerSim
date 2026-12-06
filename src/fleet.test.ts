import assert from "node:assert/strict";
import test from "node:test";
import { FLEET, shipMotion } from "./fleet.ts";

test("every ship starts where it is placed and steams at its own speed", () => {
  for (const ship of FLEET) {
    const start = shipMotion(ship, 0);
    assert.ok(Math.hypot(start.north - ship.north0, start.east - ship.east0) < 1e-6);
    for (const t of [0, 37, 900, 5_000]) {
      const m = shipMotion(ship, t);
      assert.ok(Math.abs(Math.hypot(m.northMps, m.eastMps) - ship.speedMps) < 1e-9);
    }
  }
});

test("a ship's motion follows its velocity and keeps to its circle", () => {
  for (const ship of FLEET) {
    const a = shipMotion(ship, 1_000), b = shipMotion(ship, 1_001);
    assert.ok(Math.abs((b.east - a.east) - a.eastMps) < 0.05 * ship.speedMps);
    assert.ok(Math.abs((b.north - a.north) - a.northMps) < 0.05 * ship.speedMps);
    const centreEast = ship.east0 + ship.radiusMetres * Math.cos(ship.heading0);
    const centreNorth = ship.north0 - ship.radiusMetres * Math.sin(ship.heading0);
    assert.ok(Math.abs(Math.hypot(a.east - centreEast, a.north - centreNorth) - ship.radiusMetres) < 1e-6);
  }
});
