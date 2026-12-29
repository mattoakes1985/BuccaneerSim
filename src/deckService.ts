/** Refuelling and rearming the player's aircraft on the carrier deck (E25.2).
 * Rates and ship stocks are game tuning. morayWorld.ts carries stocks from flight to flight. */
import { SERVICE_BAY, carrierPose, deckTaxiStatus, localPoint } from "./carrier.ts";
import type { Loadout } from "./missions.ts";
import { FUEL_CAPACITY_KG, type FlightState } from "./simulation.ts";
import { mountStore, type Stores } from "./stores.ts";

export const FUEL_RATE_KG_PER_SECOND = 100;
export const SECONDS_PER_STORE = 3;

export const createDeckService = (fuelStockKg = 20_000, storeStock = 24) => ({
  fuelStockKg,
  storeStock,
  /** Fuel weight being pumped to, or null when idle. */
  fuelTargetKg: null as number | null,
  /** Load being built up to, or null when idle. */
  loadout: null as Loadout | null,
  loadingSeconds: 0,
});
export type DeckService = ReturnType<typeof createDeckService>;

export type ServiceBlock = "deck" | "position" | "moving" | "power" | "hook";

/** Why the aircraft can't be serviced here, or null when it can. */
export function serviceBlock(state: FlightState): ServiceBlock | null {
  if (state.carrier?.phase !== "taxi" || !state.onGround || state.gearPosition < 0.95) return "deck";
  const { x, z } = localPoint(carrierPose(state.simulationTime), state.positionNed);
  const taxi = deckTaxiStatus(state);
  if (Math.abs(x - SERVICE_BAY.x) > SERVICE_BAY.halfWidth || Math.abs(z - SERVICE_BAY.z) > SERVICE_BAY.halfLength || !taxi.clear)
    return "position";
  if (taxi.speed > 0.5) return "moving";
  if (state.throttle > 0.05) return "power";
  if (state.carrier.hook || state.carrier.hookPosition > 0.05) return "hook";
  return null;
}

export const servicing = (service: DeckService) => service.fuelTargetKg !== null || service.loadout !== null;

export function stopService(service: DeckService) {
  service.fuelTargetKg = service.loadout = null;
  service.loadingSeconds = 0;
}

export const canFuel = (service: DeckService, state: FlightState, fraction: number) =>
  !serviceBlock(state) && service.fuelStockKg > 0 && fraction <= 1 && state.fuelKg < FUEL_CAPACITY_KG * fraction - 1;

export function requestFuel(service: DeckService, state: FlightState, fraction: number) {
  if (canFuel(service, state, fraction)) service.fuelTargetKg = FUEL_CAPACITY_KG * fraction;
}

export const canRearm = (service: DeckService, state: FlightState, stores: Stores, loadout: Loadout) =>
  !serviceBlock(state) && service.storeStock > 0 && loadout > stores.remaining && !stores.rounds.some(round => round.bomb);

export function requestStores(service: DeckService, state: FlightState, stores: Stores, loadout: Loadout) {
  if (!canRearm(service, state, stores, loadout)) return;
  service.loadout = loadout;
  service.loadingSeconds = 0;
}

/** Advance on the simulation clock. Moving off, adding power or leaving the bay stops the work and keeps what was loaded. */
export function stepDeckService(service: DeckService, state: FlightState, stores: Stores, seconds: number): FlightState {
  if (!servicing(service) || seconds <= 0) return state;
  if (serviceBlock(state)) {
    stopService(service);
    return state;
  }
  if (service.loadout !== null) {
    service.loadingSeconds += seconds;
    while (service.loadingSeconds >= SECONDS_PER_STORE && stores.remaining < service.loadout && service.storeStock > 0) {
      service.loadingSeconds -= SECONDS_PER_STORE;
      service.storeStock--;
      mountStore(stores, service.loadout);
    }
    if (stores.remaining >= service.loadout || !service.storeStock) {
      service.loadout = null;
      service.loadingSeconds = 0;
    }
  }
  if (service.fuelTargetKg !== null) {
    const wanted = Math.max(0, Math.min(service.fuelTargetKg, FUEL_CAPACITY_KG) - state.fuelKg);
    const added = Math.min(wanted, FUEL_RATE_KG_PER_SECOND * seconds, service.fuelStockKg);
    service.fuelStockKg -= added;
    if (added === wanted || !service.fuelStockKg) service.fuelTargetKg = null;
    state = { ...state, fuelKg: state.fuelKg + added, massKg: state.massKg + added };
  }
  return state;
}

/** Second guidance line while taxiing. Empty in every other phase and once lined up on the catapult. */
export function serviceGuidance(state: FlightState): string {
  if (state.carrier?.phase !== "taxi") return "";
  const block = serviceBlock(state);
  if (!block) return "SERVICE BAY · REFUEL OR REARM (R)";
  if (block === "moving") return "SERVICE BAY · BRAKE TO A STOP";
  if (block === "power") return "SERVICE BAY · POWER TO IDLE";
  if (block === "hook") return "SERVICE BAY · WAIT FOR HOOK";
  if (block === "deck" || deckTaxiStatus(state).atCat) return "";
  const ship = carrierPose(state.simulationTime);
  const { x, z } = localPoint(ship, state.positionNed);
  const dx = SERVICE_BAY.x - x, dz = SERVICE_BAY.z - z;
  const turn = Math.atan2(dx, dz) - (state.headingRadians - ship.heading);
  const degrees = Math.round(Math.atan2(Math.sin(turn), Math.cos(turn)) * 180 / Math.PI);
  return `SERVICE BAY ${Math.round(Math.hypot(dx, dz))} M ` + (Math.abs(degrees) < 5 ? "AHEAD" : `${Math.abs(degrees)}° ${degrees < 0 ? "LEFT" : "RIGHT"}`);
}
