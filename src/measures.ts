/**
 * The three things nobody is ever shown a number for, and every amount that moves them. This is the only place to tune them.
 *   Soviet confidence: what do they think they can get away with? Sets how often, how deep and how long they probe.
 *   Tension: how close is everyone to shooting? Sets readiness, warnings and who fires first.
 *   Trust: what will Command let the player do? Sets the tasks offered.
 * Each encounter gets one verdict, when it is over, so nothing can be earned by repeating a pass. Bombs are the exception for tension:
 * everyone reacts to those as they fall. Exercises move only trust.
 * The model is agreed with Matt (2026-12-30). The amounts are first guesses.
 */
import type { Loss } from "./losses.ts";

export const VERDICTS = ["calm", "unanswered", "abandoned", "aggressive", "warnedOff", "attacked", "provoked", "defended"] as const;
/**
 * `calm`: met without fuss. `unanswered`: nobody British came. `abandoned`: the player agreed to a job and then left it. `aggressive`: crowded or buzzed. `warnedOff`: warned, and turned away. `attacked`: bombed without leave. `provoked`: warned, pressed on, and was fired at. `defended`: bombed her with leave, after she fired first.
 */
export type Verdict = (typeof VERDICTS)[number];
export interface Encounter {
  who: string;
  verdict: Verdict;
  /** The player had a part in it. */
  player: boolean;
  /** Seconds from when they came within reach until anyone British was with them, whoever that was. */
  waited?: number;
  /** Seconds on the Soviets' own clock (`age`), which also runs between flights. */
  at: number;
}
/** Tension is kept with the theatre, from 0 to 100, because the alert state follows it. */
export interface Heat {
  tension: number;
  /** After a fight tension does not fall below this. It fades over many flights, and restraint helps. */
  floor?: number;
  /** Aircraft lost in fights and not yet replaced. */
  losses?: Loss[];
}
export interface Measures {
  /** Both from 0 to 1. */
  confidence: number; trust: number;
  /** The latest encounters, newest last. */
  encounters: Encounter[];
}
export const MIDDLE = 0.5;
export const createMeasures = (): Measures => ({ confidence: MIDDLE, trust: MIDDLE, encounters: [] });

/** What each verdict adds. Trust moves only by the player's own conduct, so never because nobody came, or came late, or a call was turned down. */
const CHANGE: Record<Verdict, { confidence: number; tension: number; trust: number }> = {
  calm: { confidence: 0, tension: 0, trust: 0.06 },
  unanswered: { confidence: 0.12, tension: 0, trust: 0 },
  abandoned: { confidence: 0, tension: 0, trust: -0.05 },
  aggressive: { confidence: -0.03, tension: 0.15, trust: -0.08 },
  warnedOff: { confidence: 0.04, tension: -0.1, trust: 0.05 },
  attacked: { confidence: 0, tension: 0, trust: -0.3 },
  provoked: { confidence: 0.02, tension: 0, trust: -0.15 },
  defended: { confidence: -0.08, tension: 0, trust: 0.05 },
};
/**
 * How long the whole British force takes to respond, which is what a calm meeting says to them (Matt, 2026-12-30). A quick answer
 * takes confidence away, a slow one adds nearly as much as none. Seconds, for an aircraft and for a ship, which stays far longer.
 */
const RESPONSE = { aircraft: { quick: 300, slow: 780 }, ship: { quick: 1200, slow: 7200 } }, RESPONSE_SWING = 0.1;
export function fromResponse(seconds: number, ship: boolean): number {
  const { quick, slow } = RESPONSE[ship ? "ship" : "aircraft"];
  return RESPONSE_SWING * (2 * Math.max(0, Math.min(1, (seconds - quick) / (slow - quick))) - 1);
}
/** An attack may cow them or enrage them: up to this much either way. */
const ATTACK_SWING = 0.25;
/** Tension added by each bomb as it falls, out of 100. */
export const HIT_TENSION = 60, NEAR_MISS_TENSION = 25;
/** What happens while nobody is flying counts for this much of the usual, so that it never drowns out the player's own flights. */
const UNATTENDED_SHARE = 0.2;
/** How fast each fades. Tension in seconds of flying: a flight or two. The others by the Soviets' clock, on which one flight and the gap after it take about four hours. */
export const TENSION_HALF_LIFE = 900;
/** A fight: tension as it starts, the level it cannot fall below afterwards, how fast that level fades on the Soviets' clock, and what is left of it after an encounter handled well. */
export const FIGHT_TENSION = 85, FIGHT_FLOOR = 50;
const FLOOR_HALF_LIFE = 24 * 3600, RESTRAINT = 0.85;
/** Out of 100, each time a warning is ignored. */
export const PRESSED_TENSION = 8;
const CONFIDENCE_HALF_LIFE = 16 * 3600, TRUST_HALF_LIFE = 48 * 3600;
/** The most a finished exercise can win back, and what losing the aircraft on one costs. */
const EXERCISE_TRUST = 0.04, EXERCISE_LOSS = 0.05;
const KEPT = 20;

const within = (value: number, high = 1) => Math.max(0, Math.min(high, value));

/** Note a finished encounter and let it count. `luck`, from 0 to 1, matters only after an attack. */
export function judge(measures: Measures, heat: Heat, encounter: Encounter, luck = MIDDLE, unattended = false): void {
  const change = CHANGE[encounter.verdict], swing = encounter.verdict === "attacked" ? (2 * luck - 1) * ATTACK_SWING
    : encounter.verdict === "calm" ? fromResponse(encounter.waited ?? 0, encounter.who.startsWith("ship:")) : 0;
  measures.confidence = within(measures.confidence + (change.confidence + swing) * (unattended ? UNATTENDED_SHARE : 1));
  heat.tension = within(heat.tension + 100 * change.tension, 100);
  if (heat.floor && encounter.player && (encounter.verdict === "calm" || encounter.verdict === "warnedOff")) heat.floor *= RESTRAINT;
  if (encounter.player) measures.trust = within(measures.trust + change.trust);
  measures.encounters.push(encounter);
  if (measures.encounters.length > KEPT) measures.encounters.shift();
}
/** An exercise has ended. It moves only trust, and only a little, so that a player out of favour can earn it back. */
export function judgeExercise(measures: Measures, result: { met: number; judged: number; lost: boolean }): void {
  const won = result.judged ? EXERCISE_TRUST * (result.met / result.judged - 0.25) : 0;
  measures.trust = within(measures.trust + won - (result.lost ? EXERCISE_LOSS : 0));
}
/** Old news matters less and less. */
export function settle(measures: Measures, seconds: number, heat?: Heat): void {
  if (heat?.floor) heat.floor *= 0.5 ** (seconds / FLOOR_HALF_LIFE);
  measures.confidence = MIDDLE + (measures.confidence - MIDDLE) * 0.5 ** (seconds / CONFIDENCE_HALF_LIFE);
  measures.trust = MIDDLE + (measures.trust - MIDDLE) * 0.5 ** (seconds / TRUST_HALF_LIFE);
}

/** All three from 0 to 1. A new world, or one saved before there were any, has the middle for two of them and no tension. */
export const readMeasures = (saved?: { measures?: Measures; theatre?: Heat }) =>
  ({ confidence: saved?.measures?.confidence ?? MIDDLE, tension: (saved?.theatre?.tension ?? 0) / 100, trust: saved?.measures?.trust ?? MIDDLE });
/** From 0 to 1: unsure of themselves while everyone is on edge, which is when mistakes are made. */
export const nervousness = (confidence: number, tension: number) => (1 - confidence) * tension;
