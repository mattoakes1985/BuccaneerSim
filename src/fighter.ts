/** The Phantom as a fighter: its radar, its missiles, and the rule that nobody fires on a real aircraft without leave. */
import { createInterceptRadar, type AirTarget } from "./interceptRadar.ts";
import { BLIND_SECONDS, createMissiles, EACH, type Aim, type Missile, type MissileKind, type Missiles } from "./missiles.ts";
import type { FlightState } from "./simulation.ts";

/** Where each round hangs, forward, right and down of the centre of gravity, in the order they are fired. */
export type Rails = Readonly<Record<MissileKind, readonly { x: number; y: number; z: number }[]>>;
export type Trigger = "fired" | "warned" | "refused";
/** A practice shot. Nothing left the aircraft: a missile that nobody sees is flown to find out what would have happened. */
export interface PracticeShot {
  kind: MissileKind; target: string; rangeNm: number;
  /** Whether the range was right when it was fired, and whether the aircraft was well placed. */
  range: "good" | "far" | "close"; placed: boolean;
  /** The radar let go of the target before a Sparrow got there. */
  lockLost: boolean;
  result?: "hit" | "miss";
}
/** A missile without the radar for this long, or this far past its nearest, is not going to hit. */
const GIVE_UP_SECONDS = 4, PASSED_METRES = 300;
/** After the navigator's warning, pressing again this soon is no accident. */
const INSIST_SECONDS = 5;
const ADVICE: Record<Aim, string> = { none: "", friendly: "FRIENDLY", far: "OUT OF RANGE", close: "TOO CLOSE", angle: "", ready: "IN RANGE" };

export function createFighter(ground: (north: number, east: number) => number, rails: Rails, friendly: (id: string) => boolean, large: (id: string) => boolean,
  /** While this is true the trigger is a practice one and no missile can leave the aircraft, whatever it is pointed at. */
  simulated: () => boolean = () => false) {
  const radar = createInterceptRadar(ground, friendly, large), missiles = createMissiles(ground, friendly);
  /** Missiles that are only imagined, with a count of their own. */
  let practice = createMissiles(ground, friendly);
  const shots: PracticeShot[] = [];
  let inFlight: { shot: PracticeShot; missile: Missile; nearest: number }[] = [];
  const rounds = () => simulated() ? practice : missiles;
  let warnedAt = -Infinity, targets: readonly AirTarget[] = [];
  const aim = (flight: FlightState) => rounds().aim(flight, targets, radar.lock);
  function practise(flight: FlightState): Trigger {
    const { id, state, rangeNm = 0, placed = false } = aim(flight);
    if (!practice.canFire(flight) || !id || state === "friendly") return "refused";
    const shot: PracticeShot = { kind: practice.selected, target: id, rangeNm, range: state === "far" || state === "close" ? state : "good", placed, lockLost: false };
    shots.push(shot);
    // From a bad position it would never have seen the target, so it is flown without one.
    practice.launch(flight, placed ? id : undefined, { x: 0, y: 0, z: 1 });
    if (placed) inFlight.push({ shot, missile: practice.flying.at(-1)!, nearest: Infinity });
    else shot.result = "miss";
    return "fired";
  }
  function stepPractice(time: number, seconds: number) {
    if (!practice.flying.length) return;
    // Copies, so that an imagined hit brings nobody down.
    practice.step(time, seconds, targets.map(t => ({ ...t })), radar.lock);
    for (const flown of inFlight) {
      const { shot, missile: m } = flown;
      if (m.blind > BLIND_SECONDS) shot.lockLost = true;
      if (!practice.flying.includes(m)) shot.result = practice.bursts.some(b => b.time === time && b.hit === shot.target) ? "hit" : "miss";
      else if (m.blind > GIVE_UP_SECONDS || m.range > flown.nearest + PASSED_METRES) shot.result = "miss";
      flown.nearest = Math.min(flown.nearest, m.range);
    }
    inFlight = inFlight.filter(({ shot }) => !shot.result);
  }
  return {
    radar, missiles,
    /** Every practice shot so far, oldest first. The result comes when the missile would have arrived. */
    shots: shots as readonly Readonly<PracticeShot>[],
    /** What the trigger would use now: the real missiles, or the practice ones. */
    get rounds(): Pick<Missiles, "left" | "selected" | "canFire"> { return rounds(); },
    /** An exercise may be for Sidewinders alone. Then there are no Sparrows to practise with. */
    practiseWith(sparrows: boolean): void {
      practice = createMissiles(ground, friendly, { sidewinder: EACH, sparrow: sparrows ? EACH : 0 });
      if (!sparrows && missiles.selected === "sparrow") missiles.select();
      if (practice.selected !== missiles.selected) practice.select();
    },
    select(): void { missiles.select(); practice.select(); },
    /** Call every simulation tick, and act on the aircraft it says were brought down. */
    step(flight: FlightState, seconds: number, aircraft: readonly AirTarget[], wanted?: string): string[] {
      targets = aircraft;
      radar.step(flight, aircraft, wanted);
      stepPractice(flight.simulationTime, seconds);
      return missiles.step(flight.simulationTime, seconds, aircraft, radar.lock);
    },
    /** `cleared` says whether Command has given leave to shoot at this aircraft. */
    fire(flight: FlightState, cleared: (id: string) => boolean): Trigger {
      if (simulated()) return practise(flight);
      if (!missiles.canFire(flight)) return "refused";
      const { id, state } = aim(flight);
      // A missile is not wasted on nothing, and never sent after one of ours.
      if (!id || state === "friendly" || state === "angle") return "refused";
      if (!cleared(id) && flight.simulationTime - warnedAt > INSIST_SECONDS) { warnedAt = flight.simulationTime; return "warned"; }
      missiles.launch(flight, id, rails[missiles.selected][EACH - missiles.left[missiles.selected]]);
      return "fired";
    },
    /** A few letters for the radar screen, about the locked target and the chosen missile. */
    cue(flight: FlightState): string {
      const { lock } = radar, { state } = aim(flight), missiles = rounds();
      if (!missiles.left[missiles.selected]) return lock ? `NO ${missiles.selected.toUpperCase()}` : "";
      if (state === "angle") return missiles.selected === "sidewinder" ? "GET BEHIND" : "TURN TO IT";
      if (state === "none") return lock ? "" : missiles.selected === "sparrow" && radar.view().echoes.length ? "NO LOCK" : "";
      return ADVICE[state];
    },
    label: () => { const { selected, left } = rounds(); return `${simulated() ? "SIM " : ""}${selected === "sparrow" ? "SPARROW" : "SIDEWINDER"} · ${left[selected]}`; },
  };
}
export type Fighter = ReturnType<typeof createFighter>;
