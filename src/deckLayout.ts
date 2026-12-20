/** Everything is measured on the moving deck, in metres from the ship centre.
 * Headings are clockwise from the bow. Crew paths run parallel to the hull. */
import type { CarrierState } from "./carrier.ts";

export const parking = [
  { type: "sea-king", x: 21.8, z: 41.8, yaw: -2.94 },
  { type: "buccaneer", x: 22.5, z: -34, yaw: -0.14 },
  { type: "buccaneer", x: 22.3, z: -58, yaw: -0.16 },
  { type: "buccaneer", x: -28.3, z: -15.8, yaw: -0.05 },
  { type: "buccaneer", x: -18.2, z: -106, yaw: -0.1 },
  { type: "buccaneer", x: -8, z: 98.8, yaw: 0.2 },
  { type: "buccaneer", x: -7.5, z: 118.6, yaw: 0.18 },
  { type: "buccaneer", x: -6, z: 137.85, yaw: 0.24 },
] as const;

export type Job = "direct" | "signal" | "walk" | "inspect" | "watch" | "radio" | "service";
export type Jersey = "gold" | "green" | "blue" | "red" | "purple" | "white";
export type Station = [x: number, z: number, yaw: number, job: Job, jersey: Jersey, travel?: number];
export const stations: Station[] = [
  // Bow launch team. The director faces the pilot, just outside the wingtip.
  [15.8, 36.3, -2.67, "direct", "gold"],
  [16.35, 31.5, -2.45, "radio", "green"],
  [15.9, 24, -1.92, "inspect", "green"],
  [16.3, 17, -1.24, "watch", "white"],
  [15.8, 11, -1.01, "signal", "blue"],
  [16, 1, 0, "walk", "blue", 5],
  [16.1, -11, -2.5, "watch", "red"],
  [16.5, -12.4, -0.4, "radio", "red"],
  [16.3, 27, -1.96, "watch", "blue"],
  // Helicopter detachment and starboard lookout.
  [18.1, 38, 1.1, "service", "blue"],
  [20.7, 36, 0.3, "watch", "gold"],
  [18.4, 42.5, 1.52, "inspect", "green"],
  [26, 43, -1.4, "watch", "blue"],
  [16.6, 52, 0, "walk", "white", 6],
  [20, 57, -1.8, "radio", "purple"],
  [16.8, 64, -2.9, "signal", "gold"],
  [18.3, 65, -2.7, "watch", "blue"],
  [16.6, 80, 0, "walk", "green", 8],
  [17.1, 96, -1.9, "watch", "white"],
  // Parked aircraft and tow parties aft.
  [15.4, -35, 0, "walk", "blue", 8],
  [19.3, -29.5, 1.4, "service", "green"],
  [25.2, -31, -1.9, "radio", "purple"],
  [23, -48, 2.8, "watch", "gold"],
  [17.85, -57, 1.6, "inspect", "green"],
  [20, -54, 1.4, "service", "blue"],
  [24, -69.8, -2.2, "signal", "red"],
  [23, -71.7, 0.45, "radio", "white"],
  [-24.6, -22, -1.8, "watch", "blue"],
  [-25.3, -10, -1.9, "service", "green"],
  [-20, -68, 0, "walk", "blue", 7],
  [-21, -81, 0.83, "radio", "white"],
  [-19.5, -88, 1.5, "signal", "gold"],
  [-15, -101, -1.6, "service", "green"],
  [-13.5, -115, 0, "walk", "red", 5],
  [-14.8, -125, 1.9, "watch", "white"],
  // Forward aircraft line.
  [-4, 88, -1.6, "watch", "purple"],
  [-3.2, 89.6, -2.7, "radio", "purple"],
  [-3, 98, -1.5, "inspect", "green"],
  [-5.1, 101, -1.9, "service", "blue"],
  [-2.8, 110, 0, "walk", "blue", 6],
  [-10.2, 113.4, 1.7, "service", "green"],
  [-2.1, 120, -1.6, "signal", "gold"],
  [-2.8, 132, -1.7, "watch", "red"],
];

export function stationPose(station: Station, index: number, seconds: number) {
  const [x, z, yaw, job, , travel = 0] = station;
  const phase = index * 2.41;
  if (job !== "walk") return { x, z, yaw, stride: 0, step: 0, phase };
  // Walk each way at 1.22 m/s. Plant the feet and turn at the ends.
  const duration = (2 * travel) / 1.22;
  const time = (seconds + phase) % (2 * (duration + 1));
  const returning = time >= duration + 1;
  const leg = time % (duration + 1);
  const turn = Math.max(0, leg - duration);
  const distance = Math.min(duration, leg) * 1.22;
  const weight = Math.min(1, leg * 4, Math.max(0, duration - leg) * 4);
  // The planted boot moves back at walking speed. The swing boot travels
  // forward and clears the ground over the other half of the cycle.
  const cycle = (distance / 1.37) * 2 * Math.PI;
  const stride = ((Math.asin(Math.sin(cycle)) * 2) / Math.PI) * weight;
  const step = Math.cos(cycle) * weight;
  return {
    x,
    z: z + (returning ? travel - distance : distance - travel),
    yaw: Math.PI * (Number(returning) + turn * turn * (3 - 2 * turn)),
    stride,
    step,
    phase,
  };
}

/** Launch signal is latched to the simulation, including pause and resets. */
export function directorSignal(c: CarrierState, spool: number) {
  if (c.phase === "ready") return 0;
  if (c.phase === "power") return Math.min(1, spool * 1.1);
  if (c.phase === "launch") return 1 + Math.min(1, c.elapsed * 3.5);
  return 2;
}
