/** Theatre identity is independent of aircraft type, renderer and player ownership. */
export type EntityKind = "aircraft" | "ship" | "submarine" | "ground";
export interface EntityIdentity {
  readonly id: string;
  readonly kind: EntityKind;
}
export interface SimulationEntity<T = unknown> extends EntityIdentity {
  readonly state: T;
}

/** Active entities only. Removal does not imply destruction; historical state belongs to the theatre. */
export function createEntityRegistry() {
  const active = new Map<string, SimulationEntity>();
  const issued = new Set<string>();
  function register<T>(entity: SimulationEntity<T>): SimulationEntity<T> {
    if (!entity.id || entity.id.trim() !== entity.id || issued.has(entity.id)) {
      throw new Error("Invalid or previously issued entity ID: " + entity.id);
    }
    const record = Object.freeze({ id: entity.id, kind: entity.kind, state: entity.state });
    active.set(record.id, record);
    issued.add(record.id);
    return record;
  }
  return {
    register,
    get: (id: string): SimulationEntity | undefined => active.get(id),
    list: (kind?: EntityKind): readonly SimulationEntity[] =>
      Array.from(active.values()).filter(entity => kind === undefined || entity.kind === kind),
    remove: (id: string): boolean => active.delete(id),
    get size(): number { return active.size; },
  };
}
