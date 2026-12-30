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

const figureText = ({ kind, figure }: ExerciseResult) => figure === undefined ? "" : kind === "range" ? `, average miss ${Math.round(figure)} m` : `, ${Math.round(figure)} seconds of warning`;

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
/** A different kind from last time. The same seed and record always give the same one. */
export function nextKind(seed: number, results: readonly ExerciseResult[]): ExerciseKind {
  const last = results.at(-1)?.kind, kinds = EXERCISE_KINDS.filter(k => k !== last);
  return kinds[Math.abs(Math.trunc(seed)) % kinds.length];
}
