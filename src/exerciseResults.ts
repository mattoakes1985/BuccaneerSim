/** How the player's exercises went, kept in the saved world. Plain data and pure functions. */
export const EXERCISE_KINDS = ["ship", "range", "red"] as const;
/** Find and bomb a hulk, bomb Tain range, or attack Ark Royal as the enemy. */
export type ExerciseKind = (typeof EXERCISE_KINDS)[number];
const names: Record<ExerciseKind, string> = { ship: "ship strike", range: "bombing range", red: "attack on Ark Royal" };

export interface ExerciseResult {
  kind: ExerciseKind;
  /** World time at the end of it. */
  time: number;
  met: number;
  of: number;
  /** The aircraft was lost. */
  lost?: boolean;
  /** Average miss on the range in metres, or warning given to Ark Royal in seconds. Less is better. */
  figure?: number;
}
const KEEP = 60;

export const addResult = (results: readonly ExerciseResult[], result: ExerciseResult): ExerciseResult[] => [...results, result].slice(-KEEP);

export const figureText = ({ kind, figure }: ExerciseResult) => figure === undefined ? "" : kind === "range" ? `, average miss ${Math.round(figure)} m` : `, ${Math.round(figure)} seconds of warning`;

/** What went before, for the debrief and the pause screen. Nothing on the first exercise. */
export function record(before: readonly ExerciseResult[], kind: ExerciseKind): string[] {
  if (!before.length) return [];
  const same = before.filter(r => r.kind === kind), last = same.at(-1), figures = same.flatMap(r => r.figure === undefined ? [] : [r]);
  const best = figures.length > 1 ? figures.reduce((a, b) => b.figure! < a.figure! ? b : a) : undefined, lost = before.filter(r => r.lost).length;
  return [
    last ? `Last ${names[kind]}: ${last.met} of ${last.of}${last.lost ? ", aircraft lost" : figureText(last)}.` : `This is your first ${names[kind]}.`,
    ...(best ? [`Best ${names[kind]}: ${figureText(best).slice(2)}.`] : []),
    `Exercises flown before this: ${before.length}.${lost ? ` Aircraft lost: ${lost}.` : ""}`,
  ];
}

/** Anything unusable is left off, because one result is not worth losing a world for. */
export function readResults(value: unknown, now: number): ExerciseResult[] {
  const ok = (n: unknown, high: number): n is number => typeof n === "number" && n >= 0 && n <= high;
  return (Array.isArray(value) ? value : []).flatMap((r): ExerciseResult[] => r && typeof r === "object" && EXERCISE_KINDS.includes(r.kind) && ok(r.time, now) && ok(r.of, 20) && ok(r.met, r.of)
    ? [{ kind: r.kind, time: r.time, met: r.met, of: r.of, ...(r.lost === true ? { lost: true } : {}), ...(ok(r.figure, 1e6) ? { figure: r.figure } : {}) }] : []).slice(-KEEP);
}
/** What the state of the world makes of the next exercise. */
export interface Terms {
  /** Command gives a harder one to a player it trusts, and a steadier one, with a fuller briefing, to one it does not. */
  standard: "steady" | "usual" | "hard";
  /** Things are tense, so everyone is kept close to home. */
  near: boolean;
  /** The squadron has lost an aircraft in a fight and is keeping the rest close. Then `near` is set too. */
  short?: boolean;
}
export const USUAL: Terms = { standard: "usual", near: false };
/** The three measures, each from 0 to 1. See measures.ts. */
export interface Mood { confidence: number; tension: number; trust: number }
const LOW_TRUST = 0.4, HIGH_TRUST = 0.62, TENSE = 0.4;
export const termsFor = ({ tension, trust }: Mood, short = false): Terms => ({ standard: trust < LOW_TRUST ? "steady" : trust > HIGH_TRUST ? "hard" : "usual", near: tension > TENSE || short, ...(short ? { short } : {}) });

/** How likely each kind is. Nothing is ever ruled out, so that no day can be read off the last one. Provisional. */
export function kindOdds({ confidence, tension, trust }: Mood): Record<ExerciseKind, number> {
  return {
    ship: 1 + trust,
    // Close to home, and a fair way to win trust back.
    range: 1 + 1.5 * tension + 1.5 * Math.max(0, 0.5 - trust),
    // Bold Soviets make Command test how well Ark Royal is guarded.
    red: 0.5 + 2 * confidence,
  };
}
/** Never the same kind as last time. `chance` from 0 to 1 picks from the odds. */
export function nextKind(chance: number, results: readonly ExerciseResult[], mood: Mood): ExerciseKind {
  const last = results.at(-1)?.kind, odds = kindOdds(mood), kinds = EXERCISE_KINDS.filter(k => k !== last);
  let left = chance * kinds.reduce((sum, k) => sum + odds[k], 0);
  return kinds.find(k => (left -= odds[k]) < 0) ?? kinds.at(-1)!;
}
/** Why the exercise is as it is, in words. A player on usual terms is told nothing. */
export const reason = ({ standard, near, short }: Terms): string => [
  standard === "hard" ? "Command trusts you with a harder one." : standard === "steady" ? "Command wants to see a steady one from you." : "",
  short ? "The squadron is an aircraft short, so you are staying close to home." : near ? "Things are tense, so you are staying close to home." : ""].filter(Boolean).join(" ");
