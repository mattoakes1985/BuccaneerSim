import type { Weather } from "./missions.ts";

// Bound multisampled 3D work before flight. Changing the canvas size in
// response to late frames can itself stall while GPU targets are recreated.
// The sight, HUD and touch controls use CSS coordinates independently.
export function renderDensity(width: number, height: number, deviceRatio: number,
  touch: boolean, webGPU: boolean, weather: Weather): number {
  const native = touch ? Math.min(deviceRatio, 1.5) : webGPU ? deviceRatio : 1;
  if (weather === "clear") return native;
  const pixels = Math.max(1, width * height);
  const budget = weather === "mist" ? 2880 * 1620 : 3200 * 1800;
  return Math.min(native, touch ? 1.25 : Infinity, Math.sqrt(budget / pixels));
}
