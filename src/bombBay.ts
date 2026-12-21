import { SIMULATION_STEP_SECONDS } from "./simulation.ts";

// The rig builder aligns the model with its longitudinal axis. The mount
// undoes that alignment in the simulator's forward/right/down frame.
export const AIRFRAME_YAW = (2 * Math.PI) / 180;
export const AIRFRAME_SHIFT = -0.13;
const sin = Math.sin(AIRFRAME_YAW),
  cos = Math.cos(AIRFRAME_YAW);
export const bayStations = [-1.28, 0.93].flatMap((forward) =>
  [0.3, -0.3].map((side) => {
    // At 180 degrees the turn and the glTF root's X reflection cancel.
    const right = AIRFRAME_SHIFT + 0.003 + side;
    return {
      internal: true as const,
      mount: { x: side, y: 0.32, z: forward + 0.175 },
      x: forward * cos - right * sin,
      y: right * cos + forward * sin,
      z: 0.905 + 0.32,
    };
  }),
);

// Simulation timings, not hydraulic specifications.
export const travelTicks = Math.round(1.5 / SIMULATION_STEP_SECONDS);
export const createBay = () => ({
  ticks: 0,
  opening: false,
  manual: null as boolean | null,
  queued: false,
  clearAt: 0,
  holdUntil: 0,
});
export type BombBay = ReturnType<typeof createBay>;
export function toggleBay(bay: BombBay) {
  bay.holdUntil = 0;
  bay.manual = bay.opening = !bay.opening;
}

export function stepBay(bay: BombBay, seconds: number, automatic: boolean, releasing: boolean) {
  bay.opening = releasing || seconds < bay.holdUntil || (bay.manual ?? automatic);
  bay.ticks = Math.max(0, Math.min(travelTicks, bay.ticks + (bay.opening ? 1 : -1)));
}
