import test from "node:test";
import assert from "node:assert/strict";
import { showConfiguration, showHook, showWeapons, type PhoneFlight } from "./phoneControls.ts";

const cruise: PhoneFlight = { onGround: false, knots: 420, gearDown: false, flapSetting: 0, hookDown: false, carrierMetres: 60_000, landingOnCarrier: false };
test("a clean, fast aircraft far from the ship needs neither group", () => {
  assert.equal(showConfiguration(cruise, true), false);
  assert.equal(showHook(cruise, true), false);
});
test("nothing that is out can lose its button", () => {
  assert.ok(showConfiguration({ ...cruise, gearDown: true }, false));
  assert.ok(showConfiguration({ ...cruise, flapSetting: 1 }, false));
  assert.ok(showHook({ ...cruise, hookDown: true }, false));
});
test("gear and flaps come back when slowing, without flicker", () => {
  assert.equal(showConfiguration({ ...cruise, knots: 290 }, false), false);
  assert.ok(showConfiguration({ ...cruise, knots: 290 }, true));
  assert.ok(showConfiguration({ ...cruise, knots: 260 }, false));
});
test("the hook shows near the ship or when returning to her", () => {
  assert.ok(showHook({ ...cruise, landingOnCarrier: true }, false));
  assert.ok(showHook({ ...cruise, carrierMetres: 15_000 }, false));
  assert.equal(showHook({ ...cruise, carrierMetres: undefined }, true), false);
});

test("weapons show for a target or a contact, and while the bay is busy", () => {
  assert.equal(showWeapons("target", false), true);
  assert.equal(showWeapons("contact", false), true);
  assert.equal(showWeapons("free", false), false);
  assert.equal(showWeapons("free", true), true);
});
