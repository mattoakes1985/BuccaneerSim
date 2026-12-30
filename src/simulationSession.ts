import { stepAutonomousAircraft, type AutonomousAircraft } from "./autonomousAircraft.ts";
import { stepSurfaceShip, type SurfaceShip } from "./sovietCruiser.ts";
import { stepSortie } from "./aiSortie.ts";
import { SIMULATION_STEP_SECONDS } from "./simulation.ts";
import { createSessionEntities } from "./sessionEntities.ts";
import { createSimulationClock } from "./simulationClock.ts";
import { aircraftRegistry, DEFAULT_AIRCRAFT_ID } from "./aircraftRegistry.ts";
import { crashed } from "./crash.ts";
import { stepAirframeDamage } from "./airframeDamage.ts";
import { createShipGuns, type ShipGuns } from "./shipGuns.ts";
import { stepStores, type Stores } from "./stores.ts";
import { stepDeckService, type DeckService } from "./deckService.ts";
import { landingRun } from "./sortie.ts";
import type { FlightState, FlightControls, FlightEnvironment } from "./simulation.ts";

export function createSimulationSession(initialFlight: FlightState, stores: Stores, missionsEnabled: boolean, service?: DeckService) {
  const entities = createSessionEntities(initialFlight, missionsEnabled ? stores.ships : []);
  const clock = createSimulationClock(initialFlight.simulationTime);
  const model = aircraftRegistry.model(DEFAULT_AIRCRAFT_ID);
  let remainder = 0;
  const autonomous = new Map<string, AutonomousAircraft>();
  const surface: SurfaceShip[] = [], guns: ShipGuns[] = [];
  return {
    registry: entities.registry,
    addAircraft(id: string, state: AutonomousAircraft) {
      const owned = { ...state, route: state.route.map(w => ({ ...w })),
        ...(state.sortie ? { sortie: { ...state.sortie } } : {}) };
      entities.registry.register({ id, kind: "aircraft", state: owned });
      autonomous.set(id, owned);
    },
    addShip(id: string, state: SurfaceShip) {
      const owned = { ...state };
      entities.registry.register({ id, kind: "ship", state: owned });
      surface.push(owned);
      stores.others.push(owned);
      guns.push(createShipGuns(owned, 1 + Math.floor(initialFlight.simulationTime * 120)));
    },
    removeAircraft(id: string) {
      if (!autonomous.delete(id)) return false;
      return entities.registry.remove(id);
    },
    clock,
    guns: guns as readonly ShipGuns[],
    get flight() { return entities.flight; },
    set flight(value: FlightState) { entities.flight = value; },
    advance(controls: FlightControls | ((state: FlightState) => FlightControls),
      frameSeconds: number, environment: FlightEnvironment,
      ground: (north: number, east: number) => number,
      observeTick?: (state: FlightState, seconds: number) => void) {
      const result = model.advanceFixedStep(entities.flight, controls, remainder, frameSeconds, environment, state => {
        const before = entities.flight;
        entities.flight = state;
        clock.advance();
        const { landing } = stores;
        const player = { north: state.positionNed.x, east: state.positionNed.y, altitude: -state.positionNed.z,
          speed: Math.hypot(state.velocityNed.x, state.velocityNed.y),
          northMps: state.velocityNed.x, eastMps: state.velocityNed.y, climbMps: -state.velocityNed.z,
          landing: landing && stores.objective === "lossiemouth" ? landingRun(state, landing.field, landing.runway) : undefined };
        for (const aircraft of autonomous.values()) {
          if (aircraft.sortie) stepSortie(aircraft, SIMULATION_STEP_SECONDS, player, id => autonomous.get(id), state.simulationTime);
          else stepAutonomousAircraft(aircraft, SIMULATION_STEP_SECONDS);
        }
        for (const ship of surface) stepSurfaceShip(ship, SIMULATION_STEP_SECONDS, state.simulationTime);
        if (missionsEnabled) {
          stepStores(stores, state, ground);
          stepAirframeDamage(state, before, stores.impacts);
          for (const battery of guns) battery.step(state);
        }
        if (!state.lost) {
          const lost = crashed(state, before, environment);
          if (lost) state.lost = lost;
        }
        observeTick?.(state, clock.seconds);
      });
      entities.flight = service ? stepDeckService(service, result.state, stores, result.steps * SIMULATION_STEP_SECONDS) : result.state;
      remainder = result.remainingSeconds;
      return result.steps;
    },
  };
}
