import assert from "node:assert/strict";
import test from "node:test";
import { headingText } from "./navigator.ts";
import { DECK, carrierPose, deckPoint, deckVelocity } from "./carrier.ts";
import { parked, taxiReadout } from "./parking.ts";
import { region } from "./scenario.ts";
import { createCarrierFlight, createFlightState, type FlightState } from "./simulation.ts";

const fields = region.airfields, [lossie] = fields, r = lossie.runways[0], base = createFlightState("runway", lossie.elevation);
const at = (east: number, north: number, change: Partial<FlightState> = {}): FlightState => ({ ...base, onGround: true, throttle: 0, velocityNed: { x: 0, y: 0, z: 0 }, positionNed: { x: north, y: east, z: 0 }, ...change });

test("ashore an aircraft is parked once it stands still at idle, off every runway", () => {
  assert.ok(!parked(at(...r.centre), fields));
  for (const field of fields) for (const { position } of field.stands) {
    assert.ok(parked(at(...position), fields), field.id);
    assert.equal(taxiReadout(at(...position), field, headingText).cue, "PARK");
  }
  const [e, n] = lossie.stands[0].position;
  assert.ok(!parked(at(e, n, { velocityNed: { x: 3, y: 0, z: 0 } }), fields) && !parked(at(e, n, { throttle: 0.4 }), fields) && !parked(at(e, n, { onGround: false }), fields));
});

test("the way to the apron points at it", () => {
  const f = at(...r.centre), { text } = taxiReadout(f, lossie, headingText);
  const [, course, metres] = /APRON (\d+)° · (\d+) M/.exec(text)!, angle = Number(course) * Math.PI / 180;
  const there = at(r.centre[0] + Math.sin(angle) * (Number(metres) + 15), r.centre[1] + Math.cos(angle) * (Number(metres) + 15));
  assert.match(taxiReadout(there, lossie, headingText).text, /ON THE APRON|· [0-3]0 M/);
});

test("on Ark Royal it is parked when still on the moving deck and clear of the landing area", () => {
  const ship = carrierPose(0), f = createCarrierFlight("deck", 0);
  const on = (x: number, z: number, phase: "taxi" | "stopped"): FlightState => { const p = deckPoint(ship, x, z), v = deckVelocity(ship, p);
    return { ...f, throttle: 0, onGround: true, altitudeMeters: DECK + 2.5, positionNed: { x: p.x, y: p.y, z: 0 }, velocityNed: { ...v, z: 0 }, carrier: { ...f.carrier!, phase } }; };
  assert.ok(parked(on(9, 68, "taxi"), fields));
  assert.ok(!parked(on(0, 0, "taxi"), fields) && !parked(on(0, 0, "stopped"), fields));
});
