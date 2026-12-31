/**
 * What the player's pilot says back to a call. Acknowledgements and readbacks are spoken without asking.
 * Only calls that leave the player something to decide offer replies in the menu, most fitting first.
 */
import { cruiserRadioStation, playerRadioStation, type RadioTransmission } from "./radioStations.ts";

export interface RadioReply {
  /** What the menu shows. */
  label: string;
  /** The player's words, as a key into their voice's phrases. */
  clip: string;
  /** The caller has something to say back: an acknowledgement, or the same call again. */
  answer?: "roger" | "repeat";
}
const unable: RadioReply = { label: "Unable", clip: "unable", answer: "roger" };
const again: RadioReply = { label: "Say again", clip: "sayAgain", answer: "repeat" };
const decisions: readonly [phrase: RegExp, replies: readonly RadioReply[]][] = [
  [/^(playerAround|waveOff)$/, [{ label: "Going around", clip: "goingAround" }]],
  [/^ceaseAttack$/, [{ label: "Ceasing attack", clip: "ceasing", answer: "roger" }, unable]],
  [/^traffic$/, [{ label: "Traffic in sight", clip: "visual", answer: "roger" }, { label: "Looking", clip: "looking" }]],
  [/^(cleared|firedOnMariner)$/, [{ label: "Engaging", clip: "engaging", answer: "roger" }, { label: "Staying clear", clip: "breakingOff", answer: "roger" }]],
  [/^shadow$/, [{ label: "Shadowing", clip: "shadowing", answer: "roger" }, unable]],
  [/^scramble$/, [{ label: "Scrambling", clip: "scrambling", answer: "roger" }, unable]],
  [/^intercept$/, [{ label: "Intercepting", clip: "intercepting", answer: "roger" }, unable]],
  [/^(unknown|look)$/, [{ label: "Investigating", clip: "investigating", answer: "roger" }, unable]],
];
const readbacks: readonly [phrase: RegExp, clip: string][] = [
  [/^playerLand$/, "clearToLand"], [/^join\d\d$/, "joining"], [/^playerContinue$/, "continuing"], [/^(bearSeen|bearStay|escort|badgerSeen|badgerStay|escortBadger|reliefComing|cruiserReply|openOut|ceaseFire|coverArk|coverMariner|offStation)$/, "wilco"], [/^underFire$/, "breakingOff"],
];
const find = <T>(table: readonly (readonly [RegExp, T])[], clips: readonly string[]) => table.find(([phrase]) => clips.some(clip => phrase.test(clip)))?.[1];

/** Words that end a conversation: the station has heard the answer and said what happens next. */
const closing = new Set(["roger", "yours", "leaveIt", "goesUnwatched"]);
/** A call to the player that is part of a conversation. The talk-down controller asks for no answers, and a closing one ends it. */
const conversational = ({ stationId, recipientId, clips = [] }: RadioTransmission) =>
  recipientId === playerRadioStation.id && !["moray-talkdown", "ark-royal", cruiserRadioStation.id].includes(stationId) && clips.length > 0 && !closing.has(clips.at(-1)!) && !/^(alert|state)/.test(clips[0]);

/** The player has agreed to go after a contact, or to stay with it. */
export const agrees = (clip: string): boolean => ["investigating", "shadowing", "scrambling", "intercepting"].includes(clip);

/** The player has something to decide. */
export const needsDecision = (call: RadioTransmission): boolean => conversational(call) && !call.answered && !!find(decisions, call.clips!);

/** What the pilot says at once, when there is nothing to decide. */
export const acknowledgement = (call: RadioTransmission): string | undefined =>
  conversational(call) && !needsDecision(call) ? find(readbacks, call.clips!) ?? "roger" : undefined;

/** Replies for the menu. A call already acknowledged can still be heard again. */
export const radioReplies = (call: RadioTransmission): readonly RadioReply[] =>
  !conversational(call) ? [] : needsDecision(call) ? [...find(decisions, call.clips!)!, again] : [again];
