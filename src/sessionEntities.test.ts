import assert from "node:assert/strict";
import test from "node:test";
import { createSessionEntities, PLAYER_ENTITY_ID } from "./sessionEntities.ts";
import { createFlightState, stepFlight, neutralControls, SIMULATION_STEP_SECONDS } from "./simulation.ts";
import { createPatrol, advancePatrol } from "./fleet.ts";

test("session registry tracks replaced flight state and live patrol objects", () => {
  const flight = createFlightState();
  const patrol = createPatrol();
  const session = createSessionEntities(flight, patrol);
  const next = stepFlight(flight, neutralControls);
  session.flight = next;
  assert.equal(session.flight, next);
  assert.deepEqual(session.registry.get(PLAYER_ENTITY_ID)?.state, {flight: next});
  advancePatrol(patrol, SIMULATION_STEP_SECONDS);
  for (const ship of patrol) assert.equal(session.registry.get("ship:" + ship.id)?.state, ship);
  assert.equal(session.registry.list("ship").length, patrol.length);
});
test("legacy sortie reset creates independent registry and patrol state", () => {
  const first = createSessionEntities(createFlightState(), createPatrol());
  const second = createSessionEntities(createFlightState("runway"), createPatrol());
  assert.notEqual(first.registry, second.registry);
  assert.notEqual(first.registry.get("ship:alpha")?.state, second.registry.get("ship:alpha")?.state);
  assert.equal(second.flight.onGround, true);
});
