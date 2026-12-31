/**
 * The Phantom's missiles: four Sidewinders, which follow a hot jet pipe or exhaust from behind, and four Sparrows, which
 * need the aircraft's radar locked on until they hit. Simplified flight: thrust, drag, a turning limit and proportional navigation.
 * All figures are provisional game values. Positions in metres, north, east and up.
 */
import { fromNose, velocityOf, type AirTarget, type Lock } from "./interceptRadar.ts";
import { rotate, type FlightState } from "./simulation.ts";

export type MissileKind = "sidewinder" | "sparrow";
export const EACH = 4;
interface P { north: number; east: number; up: number }
export interface Missile {
  kind: MissileKind; /** Which of its kind it was, so that the right one leaves the aircraft. */ index: number;
  target?: string; at: P; velocity: P; age: number;
  /** Seconds since a Sparrow last had the radar's help. */
  blind: number; range: number;
}
/** `hit` is the aircraft it brought down. */
export interface Burst { at: P; time: number; hit?: string }

const NM = 1852, DEG = Math.PI / 180;
const MODEL = {
  sidewinder: { thrust: 210, burn: 2.6, drag: 5.5e-5, turn: 20 * 9.81, life: 22 },
  sparrow: { thrust: 190, burn: 3.4, drag: 4.5e-5, turn: 24 * 9.81, life: 34 },
};
const NAVIGATION = 4, FUSE = 12, ARM_SECONDS = 0.6, FULL_TURN_SPEED = 600;
/** A Sparrow coasts on for this long without the radar before it stops steering. */
export const BLIND_SECONDS = 1.5;
/** What the Sidewinder's seeker can see: near the nose, and only from behind the target. */
const SEEKER = 20 * DEG, REAR = 50 * DEG, SPARROW_CONE = 45 * DEG;

/** Between the target's tail and the line back to us: 0 dead astern, pi head on. */
export function aspect(flight: Pick<FlightState, "positionNed">, t: AirTarget): number {
  const n = flight.positionNed.x - t.north, e = flight.positionNed.y - t.east;
  return Math.acos(Math.max(-1, Math.min(1, -(n * Math.cos(t.heading) + e * Math.sin(t.heading)) / Math.max(1, Math.hypot(n, e)))));
}
/** Nearest and farthest worth firing at, in NM. Thin air and a target coming towards us carry a missile farther. */
export function reachNm(kind: MissileKind, altitude: number, angle: number): { least: number; most: number } {
  const thin = Math.min(1, Math.max(0, altitude / 10_000));
  if (kind === "sidewinder") return { least: 0.4, most: 1.2 + 1.3 * thin };
  return { least: 0.8, most: (3 + 5 * angle / Math.PI) * (0.8 + 0.7 * thin) };
}

export type Aim = "none" | "friendly" | "far" | "close" | "angle" | "ready";
/** `placed` is a good position to fire from, whatever the range. */
export interface Sighting { state: Aim; id?: string; rangeNm?: number; placed?: boolean }
export function createMissiles(ground: (north: number, east: number) => number, friendly: (id: string) => boolean, load: Readonly<Record<MissileKind, number>> = { sidewinder: EACH, sparrow: EACH }) {
  const left: Record<MissileKind, number> = { ...load };
  let selected: MissileKind = "sparrow", flying: Missile[] = [], bursts: Burst[] = [], firedAt = -Infinity;
  /** What the chosen missile would go for now. */
  function aim(flight: FlightState, targets: readonly AirTarget[], lock?: Lock): Sighting {
    if (selected === "sparrow") {
      const t = targets.find(other => other.id === lock?.id);
      if (!lock || !t) return { state: "none" };
      if (friendly(t.id)) return { state: "friendly", id: t.id };
      return within("sparrow", flight, t, SPARROW_CONE);
    }
    // The seeker takes the locked aircraft, or else whatever is nearest the nose. One of ours blocks it.
    const seen = targets.filter(t => !t.down).map(t => ({ t, ...fromNose(flight, t) })).filter(s => s.offNose < SEEKER && s.range < 4 * NM).sort((a, b) => a.offNose - b.offNose);
    const { t } = seen.find(s => s.t.id === lock?.id) ?? seen[0] ?? { t: targets.find(other => other.id === lock?.id) };
    if (!t) return { state: "none" };
    return friendly(t.id) ? { state: "friendly", id: t.id } : within("sidewinder", flight, t, SEEKER);
  }
  function within(kind: MissileKind, flight: FlightState, t: AirTarget, cone: number): Sighting {
    const { range, offNose } = fromNose(flight, t), angle = aspect(flight, t), { least, most } = reachNm(kind, flight.altitudeMeters, angle);
    const placed = offNose <= cone && (kind !== "sidewinder" || angle <= REAR);
    return { id: t.id, rangeNm: range / NM, placed, state: range > most * NM ? "far" : range < least * NM ? "close" : placed ? "ready" : "angle" };
  }
  function launch(flight: FlightState, target: string | undefined, offset: { x: number; y: number; z: number }) {
    const index = EACH - left[selected]--, d = rotate(flight.orientation, offset), nose = rotate(flight.orientation, { x: 1, y: 0, z: 0 }), v = flight.velocityNed;
    firedAt = flight.simulationTime;
    flying.push({ kind: selected, index, target, age: 0, blind: 0, range: Infinity,
      at: { north: flight.positionNed.x + d.x, east: flight.positionNed.y + d.y, up: flight.altitudeMeters - d.z },
      velocity: { north: v.x + nose.x * 15, east: v.y + nose.y * 15, up: -v.z - nose.z * 15 } });
  }
  function fly(m: Missile, dt: number, time: number, targets: readonly AirTarget[], lock?: Lock): boolean {
    const spec = MODEL[m.kind], v = m.velocity, speed = Math.hypot(v.north, v.east, v.up), along = { north: v.north / speed, east: v.east / speed, up: v.up / speed };
    m.age += dt;
    const t = targets.find(other => other.id === m.target && !other.down);
    if (m.kind === "sparrow") m.blind = lock && lock.id === m.target ? 0 : m.blind + dt;
    let push = (m.age < spec.burn ? spec.thrust : 0) - spec.drag * speed * speed * Math.exp(-m.at.up / 9000);
    // Without a target it only holds its course, and falls.
    let turn = { north: 0, east: 0, up: t ? 0 : -9.81 };
    if (t && m.blind < BLIND_SECONDS) {
      const tv = velocityOf(t), r = { north: t.north - m.at.north, east: t.east - m.at.east, up: t.altitude - m.at.up }, u = { north: tv.north - v.north, east: tv.east - v.east, up: tv.up - v.up };
      const rr = r.north ** 2 + r.east ** 2 + r.up ** 2, range = Math.sqrt(rr), ru = r.north * u.north + r.east * u.east + r.up * u.up;
      // The nearest it comes within this step.
      const s = Math.max(0, Math.min(dt, -ru / Math.max(1, u.north ** 2 + u.east ** 2 + u.up ** 2)));
      const miss = Math.hypot(r.north + u.north * s, r.east + u.east * s, r.up + u.up * s);
      if (m.age > ARM_SECONDS && miss < FUSE && (s < dt || miss < FUSE / 3)) { bursts.push({ at: { ...m.at }, time, hit: t.id }); t.down = true; return false; }
      m.range = range;
      if (m.age > 0.4) {
        // Turns in proportion to how fast the line to the target swings.
        const spin = { north: (r.east * u.up - r.up * u.east) / rr, east: (r.up * u.north - r.north * u.up) / rr, up: (r.north * u.east - r.east * u.north) / rr }, closing = Math.max(100, -ru / range);
        turn = { north: spin.east * along.up - spin.up * along.east, east: spin.up * along.north - spin.north * along.up, up: spin.north * along.east - spin.east * along.north };
        const wanted = Math.hypot(turn.north, turn.east, turn.up) * NAVIGATION * closing, most = spec.turn * Math.min(1, (speed / FULL_TURN_SPEED) ** 2) * Math.exp(-m.at.up / 20_000);
        const k = wanted > 0 ? Math.min(wanted, most) / (wanted / (NAVIGATION * closing)) : 0;
        turn = { north: turn.north * k, east: turn.east * k, up: turn.up * k };
      }
    }
    for (const axis of ["north", "east", "up"] as const) { v[axis] += (along[axis] * push + turn[axis]) * dt; m.at[axis] += v[axis] * dt; }
    if (m.at.up <= Math.max(0, ground(m.at.north, m.at.east))) { bursts.push({ at: { ...m.at }, time }); return false; }
    return m.age < spec.life;
  }
  return {
    left: left as Readonly<Record<MissileKind, number>>,
    get selected() { return selected; },
    select(): void { selected = selected === "sparrow" ? "sidewinder" : "sparrow"; },
    get flying(): readonly Missile[] { return flying; },
    get bursts(): readonly Burst[] { return bursts; },
    aim,
    canFire: (flight: FlightState) => !flight.onGround && !flight.lost && left[selected] > 0 && flight.simulationTime - firedAt > 0.8,
    launch,
    /** Moves everything in the air, and gives the aircraft brought down in this step. */
    step(time: number, dt: number, targets: readonly AirTarget[], lock?: Lock): string[] {
      const from = bursts.length;
      flying = flying.filter(m => fly(m, dt, time, targets, lock));
      const hits = bursts.slice(from).flatMap(b => b.hit ? [b.hit] : []);
      bursts = bursts.filter(b => time - b.time < 20);
      return hits;
    },
  };
}
export type Missiles = ReturnType<typeof createMissiles>;
