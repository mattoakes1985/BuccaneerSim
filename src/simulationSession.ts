import { createSessionEntities } from "./sessionEntities.ts";
import { createSimulationClock } from "./simulationClock.ts";
import { aircraftRegistry, DEFAULT_AIRCRAFT_ID } from "./aircraftRegistry.ts";
import { stepStores, type Stores } from "./stores.ts";
import type { FlightState, FlightControls, FlightEnvironment } from "./simulation.ts";

export function createSimulationSession(initialFlight: FlightState, stores: Stores, missionsEnabled: boolean) {
  const entities = createSessionEntities(initialFlight, missionsEnabled ? stores.ships : []);
  const clock = createSimulationClock();
  const model = aircraftRegistry.model(DEFAULT_AIRCRAFT_ID);
  let remainder = 0;
  return {
    registry: entities.registry,
    clock,
    get flight() { return entities.flight; },
    set flight(value: FlightState) { entities.flight = value; },
    advance(controls: FlightControls | ((state: FlightState) => FlightControls),
      frameSeconds: number, environment: FlightEnvironment,
      ground: (north: number, east: number) => number,
      observeTick?: (state: FlightState, seconds: number) => void) {
      const result = model.advanceFixedStep(entities.flight, controls, remainder, frameSeconds, environment, state => {
        entities.flight = state;
        clock.advance();
        if (missionsEnabled) stepStores(stores, state, ground);
        observeTick?.(state, clock.seconds);
      });
      entities.flight = result.state;
      remainder = result.remainingSeconds;
      return result.steps;
    },
  };
}
