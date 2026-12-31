/**
 * What the operations room knows, read from the saved world: the state board, the signals and the flying log.
 * It repeats only what staff ashore could have been told. Soviet confidence, tension and trust are never shown as figures.
 */
import { figureText, readResults, type ExerciseKind } from "./exerciseResults.ts";
import { isLost, madeGood, readLosses } from "./losses.ts";
import type { Verdict } from "./measures.ts";
import { ago, readSignals, type Signal } from "./sovietSignals.ts";

export type Alert = "normal" | "raised" | "high";
/** The words that can be written on the board. Each is a picture in ./briefing, made by scripts/build-briefing-props.py. */
export const boardWords = {
  normal: "Normal", raised: "Raised", high: "High", ready: "Ready", airborne: "Airborne", turning: "Refuelling", patrol: "On patrol", short: "One short", shorter: "Short",
  lost: "Lost", low: "Few bombs", unseen: "Not seen", near: "In area", gone: "Gone", sunk: "Sunk",
} as const;
export type BoardWord = keyof typeof boardWords;
export interface BoardRow { name: string; word: BoardWord }
export interface LogLine { when: string; duty: string; result: string; remark: string; lost?: boolean }
export interface OpsRoom { alert: Alert; board: BoardRow[]; signals: Signal[]; /** Both newest first. */ exercises: LogLine[]; calls: LogLine[]; totals: string[] }

const CRUISER = "sverdlov-1", FEW_BOMBS = 6, SIGNALS = 8;
const exerciseNames: Record<ExerciseKind, string> = { ship: "Ship strike", range: "Bombing range", red: "Attack on Ark Royal", raid: "Practice interception" };
const handled: Record<Verdict, string> = {
  calm: "Handled calmly", unanswered: "Nobody went", abandoned: "Left before the job was done", aggressive: "Flew too close", warnedOff: "Turned away when warned",
  attacked: "Bombed without leave", provoked: "Pressed on after a warning, and was fired at", defended: "Returned fire, with leave",
};
const left = new Set(["shipLeft", "shipShadowed", "shipBombed", "shipBrokeOff"]);

function cruiserWord(damage: any, notes: unknown): BoardWord {
  if (Number.isFinite(damage?.sunkAt)) return "sunk";
  if (Number.isFinite(damage?.disabledAt)) return "gone";
  const last = Array.isArray(notes) ? notes.filter(n => typeof n?.note === "string" && n.note.startsWith("ship")).at(-1)?.note : undefined;
  return !last ? "unseen" : left.has(last) ? "gone" : "near";
}
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** Takes the save as it was read, which may be damaged: whatever cannot be used is left out. `clock` words a world time. */
export function opsRoom(save: any, clock: (seconds: number) => string): OpsRoom {
  const { theatre, soviet, measures, damage, stocks } = save ?? {}, age = typeof soviet?.age === "number" ? soviet.age : 0;
  const alert: Alert = theatre?.alert === "raised" || theatre?.alert === "high" ? theatre.alert : "normal";
  const losses = madeGood(readLosses(theatre?.losses, age), age), short = losses.filter(l => l.who === "buccaneer").length;
  const phantoms: BoardWord = theatre?.readiness === "out" || theatre?.readiness === "scrambling" ? "airborne" : theatre?.readiness === "turnround" ? "turning" : "ready";
  const results = readResults(save?.exercises, Infinity), down = results.filter(r => r.lost).length;
  const best = results.flatMap(r => r.kind === "range" && r.figure !== undefined ? [r.figure] : []);
  const met = (Array.isArray(measures?.encounters) ? measures.encounters : []).filter((e: any) => e?.player === true && Object.hasOwn(handled, e.verdict) && Number.isFinite(e.at));
  return {
    alert,
    board: [
      { name: "Alert state", word: alert },
      { name: "Buccaneers", word: short > 1 ? "shorter" : short ? "short" : "ready" },
      { name: "Phantoms", word: phantoms },
      { name: "Nimrod", word: isLost(losses, "nimrod") ? "lost" : "patrol" },
      { name: "Ark Royal", word: stocks?.stores < FEW_BOMBS ? "low" : "ready" },
      { name: "Soviet cruiser", word: cruiserWord(damage?.[CRUISER], soviet?.notes) },
    ],
    signals: readSignals(soviet, measures, SIGNALS, theatre?.losses, Number.isFinite(damage?.[CRUISER]?.disabledAt)),
    exercises: results.map((r): LogLine => ({ when: clock(r.time), duty: exerciseNames[r.kind], result: `${r.met} of ${r.of}`, remark: r.lost ? "Aircraft lost" : figureText(r).slice(2).replace(/^a/, "A"), ...(r.lost ? { lost: true } : {}) })).reverse(),
    calls: met.map((e: any): LogLine => ({ when: ago(Math.max(0, age - e.at)), duty: e.who === "cruiser" || /sverdlov/.test(e.who) ? "Soviet cruiser" : /badger/.test(e.who) ? "Badger" : "Bear", result: "", remark: e.verdict === "attacked" && !/cruiser|sverdlov/.test(e.who) ? "Shot down without leave" : handled[e.verdict as Verdict] })).reverse(),
    totals: results.length ? [plural(results.length, "exercise"), ...(best.length ? [`best bombing ${Math.round(Math.min(...best))} m`] : []), ...(down ? [`${plural(down, "aircraft").replace(/s$/, "")} lost`] : [])] : [],
  };
}
