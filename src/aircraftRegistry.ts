import { buccaneerDefinition } from "./aircraftDefinitions/buccaneer.ts";
import { phantomDefinition } from "./aircraftDefinitions/phantom.ts";
import type { AircraftDefinition } from "./aircraftDefinitions/types.ts";
import { createFlightModel, type FlightState } from "./simulation.ts";

export interface AircraftRegistration {
  readonly definition: AircraftDefinition;
  readonly displayName: string;
}

export function createAircraftRegistry(entries: readonly AircraftRegistration[]) {
  const catalogue = new Map<string, AircraftRegistration>();
  const models = new Map<string, ReturnType<typeof createFlightModel>>();
  for (const entry of entries) {
    const id = entry.definition.id;
    if (!id || id.trim() !== id || catalogue.has(id)) throw new Error("Invalid or duplicate aircraft ID: " + id);
    catalogue.set(id, Object.freeze({ ...entry }));
  }
  function get(id: string): AircraftRegistration {
    const entry = catalogue.get(id);
    if (!entry) throw new Error("Unknown aircraft ID: " + id);
    return entry;
  }
  return Object.freeze({
    list: (): readonly AircraftRegistration[] => Array.from(catalogue.values()),
    get,
    model(id: string): ReturnType<typeof createFlightModel> {
      const entry = get(id);
      let model = models.get(id);
      if (!model) {
        model = createFlightModel(entry.definition);
        models.set(id, model);
      }
      return model;
    },
  });
}

export const DEFAULT_AIRCRAFT_ID = buccaneerDefinition.id;
export const aircraftRegistry = createAircraftRegistry([
  { definition: buccaneerDefinition, displayName: "Blackburn Buccaneer S.2B" },
  { definition: phantomDefinition, displayName: "McDonnell Douglas Phantom FG.1" },
]);

type Flown = Pick<FlightState, "aircraft">;
/** The flight model an aircraft in flight belongs to. */
export const modelOf = (state: Flown) => aircraftRegistry.model(state.aircraft ?? DEFAULT_AIRCRAFT_ID);
export const definitionOf = (state: Flown) => aircraftRegistry.get(state.aircraft ?? DEFAULT_AIRCRAFT_ID).definition;
/** Speed to fly down final, in knots, and the landing flap: its position and what the crew calls it. */
export const approachKnots = (state: Flown) => definitionOf(state).approachKnots ?? 130;
export const landingFlap = (state: Flown) => {
  const { FLAP_SETTINGS: settings, automaticBlow } = definitionOf(state), setting = settings.length - 1;
  return { setting, text: automaticBlow ? `FLAP ${settings[setting].name}` : `FLAP ${setting}` };
};
/** The lever as the crew speaks of it: a share of full dry power, then reheat. */
export function powerText({ throttle, reheat, ...state }: Flown & Pick<FlightState, "throttle" | "reheat">): string {
  const { dryLever } = modelOf(state);
  return throttle > dryLever ? `REHEAT${reheat ? " " + Math.round(100 * (throttle - dryLever) / (1 - dryLever)) + "%" : "…"}` : `${Math.round(100 * throttle / dryLever)}%`;
}
