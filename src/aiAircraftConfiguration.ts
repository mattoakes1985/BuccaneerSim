export type AIFlightPhase = "parked" | "taxi" | "takeoff" | "climb" | "patrol" | "approach" | "landing";
export interface AIConfiguration { gearDown: boolean; flapSetting: "clean" | "takeoff" | "landing"; }
/** Desired configuration, not actuator position. Phase transitions are owned by the simulation. */
export function configurationForPhase(phase: AIFlightPhase): AIConfiguration {
  return {
    gearDown: phase !== "climb" && phase !== "patrol",
    flapSetting: phase === "takeoff" ? "takeoff" : phase === "approach" || phase === "landing" ? "landing" : "clean",
  };
}
