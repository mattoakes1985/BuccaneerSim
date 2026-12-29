/** Everything is measured on the moving deck, in metres from the ship centre.
 * Headings are clockwise from the bow. Crew paths run parallel to the hull. */
import type { CarrierState } from "./carrier.ts";

export const parking = [
  { type: "sea-king", x: 21.8, z: 41.8, yaw: -2.94 },
  { type: "buccaneer", x: 22.5, z: -34, yaw: -0.14 },
  { type: "buccaneer", x: 22.3, z: -58, yaw: -0.16 },
  { type: "buccaneer", x: -28.3, z: -15.8, yaw: -0.05 },
  { type: "buccaneer", x: -18.2, z: -106, yaw: -0.1 },
  // Ark Royal's working Buccaneer has the next space aft. See arkBuccaneer.ts.
  { type: "buccaneer", x: -7.5, z: 118.6, yaw: 0.18 },
  { type: "buccaneer", x: -6, z: 137.85, yaw: 0.24 },
] as const;

export const tractors = [
  [24.7, 37],
  [26, -47],
  [-14.6, 108],
  [-12, 131.7],
];
export const carts = [
  [16.3, 20],
  [17.5, 40],
  [25, -65],
  [-19.8, -93],
  [-3.3, 94],
];

export type Job = "direct" | "signal" | "walk" | "run" | "talk" | "reply" | "inspect" | "watch" | "radio" | "service" | "marshal";
export type Jersey = "gold" | "green" | "blue" | "red" | "purple" | "white";
export type Station = [x: number, z: number, yaw: number, job: Job, jersey: Jersey, travel?: number];
export const stations: Station[] = [
  // Bow launch team. The director faces the pilot, just outside the wingtip.
  [15.8, 36.3, -2.67, "direct", "gold"],
  [16.35, 31.5, 3.04, "talk", "green"],
  [16.2, 29.9, -0.1, "reply", "blue"],
  [15.9, 24, -1.92, "inspect", "green"],
  [16.3, 17, -1.24, "watch", "white"],
  [15.8, 11, -1.01, "signal", "blue"],
  [16, 1, 0, "run", "blue", 5],
  [16.1, -11, 2.86, "talk", "red"],
  [16.5, -12.4, -0.28, "reply", "red"],
  // Helicopter detachment and starboard lookout.
  [18.1, 38, 1.1, "service", "blue"],
  [20.7, 36, 0.3, "watch", "gold"],
  [18.4, 42.5, 1.52, "inspect", "green"],
  [26, 43, -1.4, "watch", "blue"],
  [16.6, 52, 0, "run", "white", 6],
  [20, 57, -1.8, "radio", "purple"],
  [16.8, 64, 0.98, "talk", "gold"],
  [18.3, 65, -2.16, "reply", "blue"],
  [16.6, 80, 0, "run", "green", 8],
  [17.1, 96, -1.9, "watch", "white"],
  // Parked aircraft and tow parties aft.
  [15.4, -35, 0, "run", "blue", 8],
  [19.3, -29.5, 1.4, "service", "green"],
  [25.2, -31, -1.9, "radio", "purple"],
  [23, -48, 2.8, "watch", "gold"],
  [17.85, -57, 1.6, "inspect", "green"],
  [20, -54, 1.4, "service", "blue"],
  [24, -69.8, -2.66, "talk", "red"],
  [23, -71.7, 0.48, "reply", "white"],
  [-24.6, -22, -1.8, "watch", "blue"],
  [-25.3, -10, -1.9, "service", "green"],
  [-20, -68, 0, "walk", "blue", 7],
  [-21, -81, 0.83, "radio", "white"],
  [-19.5, -88, 1.5, "signal", "gold"],
  [-15, -101, -1.6, "service", "green"],
  [-13.5, -115, 0, "walk", "red", 5],
  [-14.8, -125, 1.9, "watch", "white"],
  // Forward aircraft line.
  [-4, 88, 0.46, "talk", "purple"],
  [-3.2, 89.6, -2.68, "reply", "purple"],
  [-3, 98, -1.5, "inspect", "green"],
  [-3.9, 116, -1.9, "service", "blue"],
  [-2.95, 122, 0, "run", "blue", 6],
  [-10.2, 113.4, 1.7, "service", "green"],
  [-2.1, 120, -1.6, "signal", "gold"],
  [-2.8, 132, -1.7, "watch", "red"],
  // Between the island and the launch team, clear of the trolley.
  [14.98, 25.4, 0, "run", "blue", 9.2],
  [15.2, 74.6, 0, "walk", "white", 8],
  [-1.25, 124, 0, "run", "white", 9],
  [15.1, 48, 0, "run", "red", 9],
  // Marshals for the taxi route in deckMarshal.ts, in the order they take over.
  [15.4, 86, -2.9, "marshal", "gold"],
  [-37, 66, 2, "marshal", "gold"],
  [-31, 16, 0.6, "marshal", "gold"],
  [14.8, -22.5, -1.2, "marshal", "gold"],
];
/** Their places in `stations`. The launch director takes the last part. */
export const marshalPosts = { bow: stations.length - 4, port: stations.length - 3, aft: stations.length - 2, island: stations.length - 1, shuttle: 0 };

export function stationPose(station: Station, index: number, seconds: number) {
  const [x, z, yaw, job, , travel = 0] = station;
  const phase = index * 2.41;
  if (job !== "walk" && job !== "run") return { x, z, yaw, stride: 0, step: 0, pace: 0, phase };
  // Integrate a trapezoidal speed profile. Decelerate into a planted turn,
  // pause at the destination, then accelerate back at an individual pace.
  const running = job === "run";
  const speed = running ? 3.22 + 0.37 * Math.sin(phase) : 1.33;
  const ramp = running ? 0.56 : 0.36;
  const duration = (2 * travel) / speed + ramp;
  const stop = 1.22 + 0.6 * (1 + Math.sin(index * 4));
  const time = (seconds + phase) % (2 * (duration + stop));
  const returning = time >= duration + stop;
  const leg = time % (duration + stop);
  const turn = Math.min(1, Math.max(0, (leg - duration - stop + 0.94) / 0.94));
  const left = Math.max(0, duration - leg);
  const pace = Math.min(1, leg / ramp, left / ramp);
  const distance =
    leg < ramp
      ? (0.5 * speed * leg ** 2) / ramp
      : left < ramp
        ? 2 * travel - (0.5 * speed * left ** 2) / ramp
        : speed * (leg - ramp / 2);
  const cycle = (distance / (running ? 2.12 : 1.37)) * 2 * Math.PI;
  const stride = running ? Math.sin(cycle) * pace : ((Math.asin(Math.sin(cycle)) * 2) / Math.PI) * pace;
  return {
    x,
    z: z + (returning ? travel - distance : distance - travel),
    yaw: Math.PI * (Number(returning) + turn * turn * (3 - 2 * turn)),
    stride,
    step: Math.cos(cycle) * pace,
    pace,
    phase,
  };
}

// Partners share a clock. One gestures, the other nods, then roles reverse.
export function conversation(index: number, job: Job, t: number) {
  const reply = job === "reply";
  const pair = reply ? index - 1 : index;
  const local = (t + pair * 1.37) % (8.2 + 0.35 * (pair % 4));
  const pulse = (start: number, end: number) =>
    Math.sin(Math.PI * Math.max(0, Math.min(1, (local - start) / (end - start)))) ** 2;
  const talk = reply ? pulse(3.2, 6.75) : pulse(0, 3.4);
  const listen = reply ? pulse(1.4, 3.4) : pulse(4.8, 6.7);
  return { talk, nod: listen * Math.sin(local * 9) * 0.19, glance: pulse(6.8, 8.2) * (reply ? -0.82 : 0.78) };
}

/** Launch signal is latched to the simulation, including pause and resets. */
export function directorSignal(c: CarrierState, spool: number) {
  if (c.phase === "ready") return 0;
  if (c.phase === "power") return Math.min(1, spool * 1.1);
  if (c.phase === "launch") return 1 + Math.min(1, c.elapsed * 3.5);
  return 2;
}
