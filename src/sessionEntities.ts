import { createEntityRegistry } from "./entities.ts";
import type { FlightState } from "./simulation.ts";
import type { PatrolShip } from "./fleet.ts";

export const PLAYER_ENTITY_ID = "aircraft:player";

/** Legacy sortie lifetime for now. World ownership and persistence follow separately. */
export function createSessionEntities(initialFlight: FlightState, patrol: readonly PatrolShip[]) {
  const registry = createEntityRegistry();
  const player = registry.register({ id: PLAYER_ENTITY_ID, kind: "aircraft", state: { flight: initialFlight } });
  for (const ship of patrol) registry.register({ id: "ship:" + ship.id, kind: "ship", state: ship });
  return {
    registry,
    get flight(): FlightState { return player.state.flight; },
    set flight(value: FlightState) { player.state.flight = value; },
  };
}
