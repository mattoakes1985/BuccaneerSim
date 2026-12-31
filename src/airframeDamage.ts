/**
 * Damage to the player's aircraft: what causes it, and what it costs. The flight model reads the result and nothing else.
 * An undamaged aircraft has none of this, so it flies exactly as before. Every figure is a provisional game value.
 */
import { definitionOf } from "./aircraftRegistry.ts";
import { rotate, SIMULATION_STEP_SECONDS, type FlightState, type Vec3 } from "./simulation.ts";

export interface AirframeDamage {
  /** Lift lost from one wing: -1 port to 1 starboard. The aircraft rolls towards it. */
  wing: number;
  /** Torn skin, 0 to 1. */
  drag: number;
  /** Share of the thrust lost, 0 to 1. */
  engine: number;
  /** Share of the stick's effect lost, 0 to 1. */
  controls: number;
  /** Fuel leaking away, kg a second. */
  leak: number;
  /** Overload in hand, in G-seconds. She bends only once this passes STRAIN.limit; easing off clears it. */
  strain?: number;
}
export const soundAirframe = (): AirframeDamage => ({ wing: 0, drag: 0, engine: 0, controls: 0, leak: 0 });
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

/** `side` is -1 for port and 1 for starboard. Repeated knocks add up. */
export function knock(state: FlightState, amount: Partial<AirframeDamage>) {
  const was = state.airframe ?? soundAirframe(), { wing = 0, drag = 0, engine = 0, controls = 0, leak = 0 } = amount;
  // One engine always keeps running, and some control is always left, so a careful pilot can get home.
  state.airframe = { ...was, wing: clamp(was.wing + wing, -1, 1), drag: clamp(was.drag + drag, 0, 1), engine: clamp(was.engine + engine, 0, 0.6),
    controls: clamp(was.controls + controls, 0, 0.5), leak: clamp(was.leak + leak, 0, 6) };
}

/** Bomb blast reaches this far, so level release above about 150 ft is clear of it. Low attacks are the Buccaneer's job. */
const BLAST_METRES = 45;
/**
 * Displayed limits are +6 and -3.1 G. Full stick in trim reaches about 5 to 6 G. Trim left over
 * from take-off adds to it, for about 8 G at high speed, and holding nose-up trim as well gives nearly 9.
 * These are the Buccaneer's; another aircraft may give its own in `gLimits`.
 * Nothing is strained below `high`; beyond it she takes `limit` G-seconds, with a warning, before anything bends.
 */
const STRAIN = { high: 7.5, low: -5, limit: 2, easePerSecond: 1 };
const HARD_LANDING_MPS = 7;

/** Call after each flight step, with this step's bomb impacts. */
export function stepAirframeDamage(state: FlightState, before: FlightState, impacts: readonly Vec3[]) {
  for (const p of impacts) {
    const from = { x: p.x - state.positionNed.x, y: p.y - state.positionNed.y, z: p.z - state.positionNed.z }, range = Math.hypot(from.x, from.y, from.z);
    if (range >= BLAST_METRES) continue;
    const right = rotate(state.orientation, { x: 0, y: 1, z: 0 }), side = from.x * right.x + from.y * right.y + from.z * right.z < 0 ? -1 : 1;
    const force = 0.5 * (1 - range / BLAST_METRES), was = state.airframe ?? soundAirframe();
    // A stick of bombs counts as its nearest one: each only tops the damage up to its own level.
    const upTo = (level: number, now: number) => Math.max(0, level - now);
    knock(state, { wing: side * upTo(force, Math.abs(was.wing)), drag: upTo(force, was.drag), engine: force > 0.25 ? upTo(force, was.engine) : 0,
      controls: upTo(0.5 * force, was.controls), leak: upTo(4 * force, was.leak) });
  }
  if (!state.onGround) {
    const { bendHigh: high = STRAIN.high, bendLow: low = STRAIN.low } = definitionOf(state).gLimits ?? {};
    const excess = Math.max(state.loadFactor - high, low - state.loadFactor), held = state.airframe?.strain ?? 0;
    if (excess > 0 || held) {
      const strain = Math.max(0, Math.min(STRAIN.limit, held + (excess > 0 ? excess : -STRAIN.easePerSecond) * SIMULATION_STEP_SECONDS));
      state.airframe = { ...(state.airframe ?? soundAirframe()), strain };
      // The wing on the inside of the turn is taken to give first.
      if (excess > 0 && strain >= STRAIN.limit) knock(state, { wing: (state.rollRadians < 0 ? -1 : 1) * 0.08 * excess * SIMULATION_STEP_SECONDS, drag: 0.08 * excess * SIMULATION_STEP_SECONDS });
    }
  } else if (!before.onGround) {
    const excess = -before.verticalSpeedMps - HARD_LANDING_MPS;
    if (excess > 0) knock(state, { drag: 0.1 * excess, controls: 0.05 * excess, leak: 0.4 * excess });
  }
}

/** She is being pulled hard enough to bend if it goes on. */
export const overstrained = ({ airframe, onGround }: FlightState) => !onGround && !!airframe?.strain;

export type DamagedPart = "portWing" | "starboardWing" | "engine" | "fuel" | "controls" | "skin";
/** What the crew would notice, worst first. */
export function damagedParts({ airframe: d }: FlightState): DamagedPart[] {
  if (!d) return [];
  const parts: (DamagedPart | false)[] = [Math.abs(d.wing) > 0.05 && (d.wing < 0 ? "portWing" : "starboardWing"), d.engine > 0.05 && "engine", d.leak > 0.1 && "fuel",
    d.controls > 0.05 && "controls", d.drag > 0.05 && "skin"];
  return parts.filter(p => p !== false);
}
const partNames: Record<DamagedPart, string> = { portWing: "PORT WING", starboardWing: "STARBOARD WING", engine: "ENGINE", fuel: "FUEL LEAK", controls: "CONTROLS", skin: "SKIN" };

/** Empty when nothing is wrong. */
export function damageReport(state: FlightState): string {
  const parts = damagedParts(state);
  return parts.length ? "DAMAGE · " + parts.slice(0, 3).map(p => partNames[p]).join(" · ") : "";
}

/** `?damage=port,starboard,engine,fuel,controls` starts with that damage, to try it. */
export function damagedFrom(list: string): AirframeDamage | undefined {
  const names = list.split(",");
  if (!list) return undefined;
  return { wing: names.includes("port") ? -0.6 : names.includes("starboard") ? 0.6 : 0, drag: 0.3, engine: names.includes("engine") ? 0.5 : 0,
    controls: names.includes("controls") ? 0.4 : 0, leak: names.includes("fuel") ? 4 : 0 };
}
