/** What the staff ashore make of the Soviets' doings afterwards, for the start menu. Kept apart so that the menu loads nothing else. */
import { lossSignals, readLosses } from "./losses.ts";
import type { Verdict } from "./measures.ts";
import type { Note } from "./sovietForces.ts";

const text: Record<Note, string> = {
  arkSeen: "A Bear found Ark Royal and had a good look at her.",
  arkStayed: "Nobody had come up to meet it, so the Bear stayed to circle Ark Royal.",
  arkTurned: "A Bear gave up and went home once it had company.",
  probeUnmet: "A Bear flew at the coast to see who would come. Nobody did.",
  probeDeeper: "A Bear flew at the coast, met nobody, and came in closer.",
  probeMet: "A Bear testing the coast was met, but pressed on.",
  probeTurned: "A Bear testing the coast was met, and turned for home.",
  deeperMet: "A Bear testing the coast came in closer when nobody met it, and pressed on when somebody did.",
  deeperTurned: "A Bear testing the coast came in closer when nobody met it, and turned for home when somebody did.",
  passed: "A Bear went by far out, on its way somewhere else.",
  cruiserVisit: "A Bear flew out to the Soviet cruiser.",
  bearCrowded: "One of our aircraft flew much too close to a Bear.",
  bearDowned: "A Phantom shot down a Soviet Bear. Nobody had given leave to fire.",
  shipWatch: "The Soviet cruiser is watching the approaches to the Firth.",
  shipTrail: "The Soviet cruiser is following Ark Royal.",
  shipCoast: "The Soviet cruiser has come inshore, probably to listen.",
  shipLeft: "The Soviet cruiser has left the area.",
  shipShadowed: "The Soviet cruiser left after being shadowed.",
  shipStubborn: "Low passes annoyed the Soviet cruiser. She looks set to stay.",
  shipBombed: "The Soviet cruiser withdrew after being bombed.",
  shipFired: "The Soviet cruiser opened fire on you.",
  shipFiredNimrod: "The Soviet cruiser opened fire on our Nimrod. It got away.",
  shipBrokeOff: "The Soviet cruiser broke off the fight and withdrew.",
  shipStopped: "The Soviet cruiser was put out of action.",
  shipDowned: "The Soviet cruiser shot down one of our Buccaneers.",
  nimrodDowned: "The Soviet cruiser shot down our Nimrod. Her crew were picked up.",
};
/** Why it may have gone that way: how the Bear before it fared. */
const because: Partial<Record<Verdict, string>> = { calm: "The one before was met too.", unanswered: "Nobody had gone up to the one before either." };
/** What Command makes of the player's last encounter. */
const view: Partial<Record<Verdict, string>> = {
  calm: "Command is pleased with how you handled the last one.",
  abandoned: "Command wants to know why you left a job you had agreed to.",
  aggressive: "Command thinks you pushed your luck with the last one.",
  warnedOff: "Command is glad you turned away when warned.",
  attacked: "Command wants to know who told you to drop bombs on her.",
  provoked: "Command blames you for the shooting. You had been warned.",
  defended: "Command backs you. She fired first, and you waited for the word.",
};
export const ago = (seconds: number) => seconds < 5400 ? `${Math.max(1, Math.round(seconds / 60))} min ago` : `${Math.round(seconds / 3600)} h ago`;

/** Longer than any gap between flights. */
const FRESH_SECONDS = 7 * 3600;
/** How a signal is headed. */
export type Precedence = "routine" | "priority" | "immediate";
export interface Signal { text: string; /** How long ago, where that is known. */ ago?: string; precedence: Precedence; /** Came in between the last flight and this one. */ fresh?: boolean }
const PRECEDENCE: Partial<Record<Note, Precedence>> = {
  shipFired: "immediate", shipFiredNimrod: "immediate", shipDowned: "immediate", bearDowned: "immediate", nimrodDowned: "immediate", shipStopped: "immediate",
  arkStayed: "priority", probeUnmet: "priority", probeDeeper: "priority", bearCrowded: "priority", shipTrail: "priority", shipCoast: "priority", shipStubborn: "priority", shipBombed: "priority", shipBrokeOff: "priority",
};
/** What Command thinks, who is missing, then what the Soviets have been doing, newest first. Takes the saved state as it was read, which may be damaged. */
export function readSignals(soviet: unknown, measures?: unknown, most = 3, losses?: unknown, cruiserGone = false): Signal[] {
  const { age, notes, leftAt } = (soviet ?? {}) as { age?: unknown; notes?: unknown; leftAt?: unknown };
  if (typeof age !== "number" || !Array.isArray(notes)) return [];
  const { encounters } = (measures ?? {}) as { encounters?: unknown }, last = Array.isArray(encounters) ? encounters.filter(e => e?.player === true).at(-1) : undefined;
  // Said once: it goes when the next flight has had its own gap.
  const command: Signal[] = last && Object.hasOwn(view, last.verdict) && age - last.at < FRESH_SECONDS ? [{ text: last.verdict === "attacked" && String(last.who).startsWith("aircraft:") ? "Command wants to know who told you to shoot." : view[last.verdict as Verdict]!, precedence: ["calm", "warnedOff", "defended"].includes(last.verdict) ? "routine" : "priority" }] : [];
  const down = lossSignals(readLosses(losses, age), age, cruiserGone).map((line): Signal => ({ text: line, precedence: "priority" })), room = Math.max(1, most - command.length - down.length);
  return [...command, ...down, ...notes.filter(n => n && Object.hasOwn(text, n.note) && Number.isFinite(n.at)).slice(-room).reverse().map((n): Signal => ({
    text: (n.by === "badger" ? text[n.note as Note].replaceAll("Bear", "Badger") : text[n.note as Note]) + (Object.hasOwn(because, n.after) ? " " + because[n.after as Verdict] : ""), ago: ago(age - n.at),
    precedence: PRECEDENCE[n.note as Note] ?? "routine", ...(typeof leftAt === "number" && n.at > leftAt ? { fresh: true } : {}) }))];
}
