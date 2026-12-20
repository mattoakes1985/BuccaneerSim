import test from "node:test";
import assert from "node:assert/strict";
import { carrierAction } from "./carrier.ts";
import { createCarrierFlight } from "./simulation.ts";
import { carrierCue, deckApproach } from "./carrierUi.ts";

test("carrier sight follows catapult state and flags a missing hook or gear on final", () => {
  const deck = createCarrierFlight("deck");
  assert.equal(carrierCue(deck), "CAT READY");
  assert.equal(carrierCue(carrierAction(deck)), "POWER");
  const approach = createCarrierFlight("approach");
  assert.ok(deckApproach(approach).final);
  assert.match(carrierCue(approach), /^\d+ M$/);
  assert.equal(carrierCue(carrierAction(approach)), "HOOK UP");
  assert.equal(carrierCue({ ...approach, gearDown: false }), "GEAR UP");
});
