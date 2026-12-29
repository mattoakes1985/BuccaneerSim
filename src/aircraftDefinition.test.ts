import assert from "node:assert/strict";
import test from "node:test";
import * as aircraft from "./aircraftDefinitions/buccaneer.ts";
import { FLAP_SETTINGS, TAKEOFF_MASS_KG, CRUISE_MASS_KG, createFlightState } from "./simulation.ts";
test("existing public aircraft constants remain compatible", () => {
  assert.equal(FLAP_SETTINGS, aircraft.FLAP_SETTINGS);
  assert.equal(TAKEOFF_MASS_KG, 20865);
  assert.equal(CRUISE_MASS_KG, 18000);
  assert.equal(createFlightState("runway").massKg, TAKEOFF_MASS_KG);
  assert.equal(createFlightState("airborne").massKg, CRUISE_MASS_KG);
});
test("characterisation: extracted geometry and thrust retain baseline", () => {
  assert.equal(aircraft.wingAreaSquareMetres, 47.83);
  assert.equal(aircraft.wingSpanMetres, 13.41);
  assert.equal(aircraft.maxThrustNewtons, 100100);
  assert.equal(aircraft.gearContacts.length, 3);
  assert.ok(Math.abs(aircraft.gearContacts.reduce((sum, c) => sum + c.share, 0) - 1) < 1e-12);
  assert.equal(aircraft.FLAP_SETTINGS.length, 5);
});
