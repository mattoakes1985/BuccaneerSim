import { SIMULATION_STEP_SECONDS } from "./simulation.ts";

/** Advance once per completed simulation tick, never from wall or render time. */
export function createSimulationClock() {
  let ticks = 0;
  return {
    get ticks() { return ticks; },
    get seconds() { return ticks * SIMULATION_STEP_SECONDS; },
    advance() { ticks += 1; },
    reset() { ticks = 0; },
  };
}
