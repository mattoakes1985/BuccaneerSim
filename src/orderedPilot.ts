/**
 * The pilot who flies while the player sits in the navigator's seat. He is told a course, a height and a speed, and flies them,
 * keeping clear of high ground without being asked. Pure functions, run on every simulation tick.
 * All rates, margins and choices of height and speed are provisional game values.
 */
import { modelOf } from "./aircraftRegistry.ts";
import type { FlightControls, FlightState } from "./simulation.ts";
import type { StrikeGuide } from "./stores.ts";

const FT = 0.3048, KNOT = 1852 / 3600, G = 9.80665;
export const HEIGHTS_FT = [300, 500, 1000, 2000, 5000, 10_000] as const;
export const SPEEDS_KT = [250, 300, 360, 420, 480] as const;

export interface PilotOrders {
  /** Radians from north. */
  heading: number;
  /** Up to `LOW_FT` it is above the ground or sea below him, as on a radio altimeter. Higher than that it is above the sea. */
  heightFt: number;
  knots: number;
}

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
export const turnTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
export const nearestOf = <T extends number>(values: readonly T[], to: number): T => values.reduce((best, v) => Math.abs(v - to) < Math.abs(best - to) ? v : best);
/** The next choice up or down, staying at the end of the list. */
export const stepOf = <T extends number>(values: readonly T[], from: number, by: 1 | -1): T => values[clamp(values.indexOf(nearestOf(values, from)) + by, 0, values.length - 1)];

/** What the pilot does when he is first given the aircraft: carries on as she is, at the nearest height and speed on the list. */
export const ordersFrom = (state: FlightState): PilotOrders =>
  ({ heading: state.headingRadians, heightFt: nearestOf(HEIGHTS_FT, (state.heightAboveGroundMeters < LOW_FT * FT * 1.3 ? state.heightAboveGroundMeters : state.altitudeMeters) / FT), knots: nearestOf(SPEEDS_KT, state.airspeedKnots) });

const MAX_BANK = 45 * Math.PI / 180, LOOK_SECONDS = 45, LOOK_STEP = 200, THINK_SECONDS = 0.25;
/** Orders up to this are flown over the shape of the ground. */
export const LOW_FT = 1000;
/** Clear of the ground when flying at a height above the sea, metres. */
const CLEARANCE = 150;
/** How steeply he pulls up for ground ahead, metres a metre, and the seconds he keeps in hand before he must start. */
const PULL_UP = 0.09, IN_HAND = 4;
/** How fast he comes round in a full turn, radians a second, and how far to each side he looks. */
const TURNING = 0.042, BESIDE = 200;
type Ground = (north: number, east: number) => number;

export const isLow = (heightFt: number): boolean => heightFt <= LOW_FT;

/**
 * The height he must be at, metres above the sea: what was ordered, or more where the ground needs it.
 * He looks along the way he will really go, round the turn and then straight, and starts up for a hill only when he has to.
 */
export function heightNeeded(orders: PilotOrders, state: Pick<FlightState, "positionNed" | "headingRadians" | "airspeedKnots">, ground: Ground): number {
  const speed = Math.max(80, state.airspeedKnots * KNOT), low = isLow(orders.heightFt), above = low ? orders.heightFt * FT : CLEARANCE, base = low ? above : orders.heightFt * FT;
  let { x: north, y: east } = state.positionNed, heading = state.headingRadians, needed = base;
  for (let s = 0; s <= speed * LOOK_SECONDS; s += LOOK_STEP) {
    const n = Math.cos(heading), e = Math.sin(heading), peak = Math.max(ground(north, east), ground(north - e * BESIDE, east + n * BESIDE), ground(north + e * BESIDE, east - n * BESIDE));
    if (peak > 0) needed = Math.max(needed, peak + above - Math.max(0, s - speed * IN_HAND) * PULL_UP);
    north += n * LOOK_STEP; east += e * LOOK_STEP;
    heading += clamp(turnTo(heading, orders.heading), -TURNING * LOOK_STEP / speed, TURNING * LOOK_STEP / speed);
  }
  return needed;
}

/** What he is flying to. `held` while the ground keeps him well above the height ordered. */
export interface PilotAim { height: number; held: boolean; /** He wants the airbrakes out to slow down. */ brake: boolean }
export interface OrderedPilot { (state: FlightState): FlightControls; readonly aim: PilotAim }
/** Kept this far above a height ordered above the sea before he calls it high ground, metres. */
const HELD = 60;

/** `orders` may change at any time; the pilot reads it as he flies. */
export function createOrderedPilot(orders: PilotOrders, ground: Ground): OrderedPilot {
  const aim: PilotAim = { height: 0, held: false, brake: false };
  let rising = 0;
  let thoughtAt = -Infinity, incidence = 0, perLoad = 0, power = 0, hold = 0, last: number | undefined;
  const fly = (state: FlightState): FlightControls => {
    const { levelTrim, dryLever } = modelOf(state), now = state.simulationTime, seconds = last === undefined ? 0 : clamp(now - last, 0, 0.05);
    last = now;
    if (now - thoughtAt >= THINK_SECONDS || now < thoughtAt) {
      const height = heightNeeded(orders, state, ground), since = now - thoughtAt;
      // How fast the height he needs is changing, so that he climbs with a slope and does not trail behind it.
      rising += ((since > 0 && since < 1 ? clamp((height - aim.height) / since, -20, 30) : 0) - rising) * 0.4;
      thoughtAt = now;
      aim.height = height;
      aim.held = !isLow(orders.heightFt) && height > orders.heightFt * FT + HELD;
      incidence = levelTrim(state.airspeedKnots * KNOT, state.altitudeMeters, state.massKg, state).angleOfAttackRadians;
      // The wing is set at an angle to the body, so lift is not in proportion to the body's incidence.
      perLoad = levelTrim(state.airspeedKnots * KNOT, state.altitudeMeters, state.massKg * 1.5, state).angleOfAttackRadians / 0.5 - incidence / 0.5;
      power = levelTrim(orders.knots * KNOT, state.altitudeMeters, state.massKg, state).throttle;
    }
    const fast = state.airspeedKnots - orders.knots;
    aim.brake = fast > (aim.brake ? 6 : 25);
    const bank = clamp(turnTo(state.headingRadians, orders.heading) * 2, -MAX_BANK, MAX_BANK);
    const climb = clamp((aim.height - state.altitudeMeters) * 0.15 + rising, -30, 40), slow = climb - state.verticalSpeedMps;
    // The lift that holds her level in this bank, and a little more or less to climb or descend.
    const load = clamp((1 + clamp(slow * 0.6, -6, 10) / G) / Math.max(0.6, Math.cos(state.rollRadians)), 0.2, 2.6);
    // Any stick still needed to get that lift, for speed, trim or damage, is learnt as he flies.
    hold = clamp(hold + (load - state.loadFactor) * 0.35 * seconds, -0.5, 0.5);
    const turning = G * Math.sin(state.rollRadians) ** 2 / Math.max(0.6, Math.cos(state.rollRadians)) / Math.max(60, state.airspeedKnots * KNOT);
    const lever = clamp(power + (orders.knots - state.airspeedKnots) * 0.01 + Math.max(0, climb) * 0.012, 0, dryLever);
    return {
      pitch: clamp(3.4 * (incidence + perLoad * (load - 1) - state.angleOfAttackRadians) - 0.85 * (state.angularVelocityBody.y - turning) + hold, -0.75, 0.75),
      roll: clamp(2.1 * (bank - state.rollRadians) - 0.63 * state.angularVelocityBody.x, -0.5, 0.5),
      yaw: 0,
      throttle: clamp((lever - state.throttle) * 2.1, -0.55, 0.55),
    };
  };
  return Object.defineProperty(fly, "aim", { value: aim }) as OrderedPilot;
}

/** Flies past before turning back, so that the ship is well outside the turning circle, metres. */
const PAST = 3000, RUN_IN = 9000;
/**
 * Attacks in level passes: run in with the bombs' fall on the ship, carry on past her, turn back. `extending` is what it last returned.
 */
export function attackCourse(guide: Pick<StrikeGuide, "across" | "along" | "impact" | "range" | "bearing">, state: Pick<FlightState, "headingRadians" | "positionNed">, held: number, extending: boolean): { heading: number; extending: boolean } {
  const { across, along, impact, range } = guide, h = state.headingRadians;
  if (extending ? range < RUN_IN : along < 0 && range < PAST) return { heading: extending ? held : h, extending: true };
  const fall = impact ? Math.hypot(impact.x - state.positionNed.x, impact.y - state.positionNed.y) : 0;
  return { heading: h + Math.atan2(across, along + fall), extending: false };
}
