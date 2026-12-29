import { buccaneerDefinition } from "./aircraftDefinitions/buccaneer.ts";
import type { AircraftDefinition } from "./aircraftDefinitions/types.ts";
import { createFlightModel } from "./simulation.ts";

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
]);
