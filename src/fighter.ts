/** The Phantom as a fighter: its radar, its missiles, and the rule that nobody fires on a real aircraft without leave. */
import { createInterceptRadar, type AirTarget } from "./interceptRadar.ts";
import { createMissiles, EACH, type Aim, type MissileKind } from "./missiles.ts";
import type { FlightState } from "./simulation.ts";

/** Where each round hangs, forward, right and down of the centre of gravity, in the order they are fired. */
export type Rails = Readonly<Record<MissileKind, readonly { x: number; y: number; z: number }[]>>;
export type Trigger = "fired" | "warned" | "refused";
/** After the navigator's warning, pressing again this soon is no accident. */
const INSIST_SECONDS = 5;
const ADVICE: Record<Aim, string> = { none: "", friendly: "FRIENDLY", far: "OUT OF RANGE", close: "TOO CLOSE", angle: "", ready: "IN RANGE" };

export function createFighter(ground: (north: number, east: number) => number, rails: Rails, friendly: (id: string) => boolean, large: (id: string) => boolean) {
  const radar = createInterceptRadar(ground, friendly, large), missiles = createMissiles(ground, friendly);
  let warnedAt = -Infinity, targets: readonly AirTarget[] = [];
  const aim = (flight: FlightState) => missiles.aim(flight, targets, radar.lock);
  return {
    radar, missiles,
    /** Call every simulation tick, and act on the aircraft it says were brought down. */
    step(flight: FlightState, seconds: number, aircraft: readonly AirTarget[], wanted?: string): string[] {
      targets = aircraft;
      radar.step(flight, aircraft, wanted);
      return missiles.step(flight.simulationTime, seconds, aircraft, radar.lock);
    },
    /** `cleared` says whether Command has given leave to shoot at this aircraft. */
    fire(flight: FlightState, cleared: (id: string) => boolean): Trigger {
      if (!missiles.canFire(flight)) return "refused";
      const { id, state } = aim(flight);
      // A missile is not wasted on nothing, and never sent after one of ours.
      if (!id || state === "friendly" || state === "angle") return "refused";
      if (!cleared(id) && flight.simulationTime - warnedAt > INSIST_SECONDS) { warnedAt = flight.simulationTime; return "warned"; }
      missiles.launch(flight, id, rails[missiles.selected][EACH - missiles.left[missiles.selected]]);
      return "fired";
    },
    /** One short word for the sight, about the locked target and the chosen missile. */
    cue(flight: FlightState): string {
      const { lock } = radar, { state } = aim(flight);
      if (!missiles.left[missiles.selected]) return lock ? `NO ${missiles.selected.toUpperCase()}` : "";
      if (state === "angle") return missiles.selected === "sidewinder" ? "GET BEHIND IT" : "TURN TOWARDS IT";
      if (state === "none") return lock ? "" : missiles.selected === "sparrow" && radar.view().echoes.length ? "NO LOCK" : "";
      return ADVICE[state];
    },
    label: () => `${missiles.selected === "sparrow" ? "SPARROW" : "SIDEWINDER"} · ${missiles.left[missiles.selected]}`,
  };
}
export type Fighter = ReturnType<typeof createFighter>;
