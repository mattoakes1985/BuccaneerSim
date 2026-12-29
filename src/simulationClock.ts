import { SIMULATION_STEP_SECONDS } from "./simulation.ts";

/** Advance once per completed simulation tick, never from wall or render time. */
export function createSimulationClock(startSeconds = 0) {
  const start = Math.round(startSeconds / SIMULATION_STEP_SECONDS);
  let ticks = start;
  return {
    get ticks() { return ticks; },
    get seconds() { return ticks * SIMULATION_STEP_SECONDS; },
    advance() { ticks += 1; },
    reset() { ticks = start; },
  };
}
