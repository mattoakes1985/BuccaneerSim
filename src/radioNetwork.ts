import { createRadioQueue, type QueuedRadio } from "./radioQueue.ts";
import { fighterRadioStation, playerCallsign, playerRadioStation, type RadioTransmission } from "./radioStations.ts";
import phrases from "./radioPhrases.json" with { type: "json" };
import clips from "./radioClips.json" with { type: "json" };

export interface RadioClip { at: number; seconds: number }
const texts = phrases as Record<string, Record<string, string>>;
const bank = clips as Record<string, Record<string, RadioClip>>;
export const radioBankAvailable = Object.keys(bank).length > 0;

/**
 * The phrases are written for the Buccaneer's callsign. The Phantom's pilot says the same with their own, and has some lines that no
 * Buccaneer needs; a station's line that names the player has a second take under "falcon:". scripts/build-radio.py follows the same rules.
 */
const JACKAL = playerRadioStation.callsign, FALCON = fighterRadioStation.voiceId, OTHER_TAKE = "falcon:";
const written = (voiceId: string, key: string): string => texts[voiceId][key] ?? (voiceId === FALCON ? texts[playerRadioStation.voiceId][key].replaceAll(JACKAL, fighterRadioStation.callsign) : undefined!);
const wording = (voiceId: string, key: string) => written(voiceId, key).replaceAll(JACKAL, playerCallsign());
const take = (voiceId: string, key: string): string => voiceId !== FALCON && playerCallsign() !== JACKAL && texts[voiceId]?.[key]?.includes(JACKAL) ? OTHER_TAKE + key : key;

/** Caption for a spoken sequence. Digits run together, so "zero four five" reads 045, and a number can end a sentence. */
export function phraseText(voiceId: string, keys: readonly string[]): string {
  let text = "", digits = false;
  for (const key of keys) {
    const digit = /^digit(\d)$/.exec(key)?.[1];
    const word = digit ?? wording(voiceId, key);
    if (/^[A-Z]/.test(word)) text = text.replace(/,$/, ".");
    text += (digits && /^[A-Z]/.test(word) ? "." : "") + (text && !(digits && digit) ? " " : "") + word;
    digits = !!digit;
  }
  return digits ? text + "." : text.replace(/,$/, ".");
}
/** Every take needed, or undefined when this call is caption only. */
export function radioClips(voiceId: string, keys: readonly string[] = []): RadioClip[] | undefined {
  const found = keys.map(key => bank[voiceId]?.[take(voiceId, key)]);
  return found.length && found.every(Boolean) ? found : undefined;
}
export function transmissionSeconds(message: RadioTransmission, voiceId: string): number {
  const spoken = radioClips(voiceId, message.clips)?.reduce((sum, clip) => sum + clip.seconds, 0) ?? 0;
  return Math.max(spoken + 0.5, 1.4 + message.text.length * 0.055);
}

export interface Channel {
  /** Someone else is talking, such as the navigator. Urgent calls go ahead regardless. */
  busy: boolean;
  /** False when the player asked for quiet: only urgent calls are sent. */
  routine: boolean;
}
export interface SentRadio extends RadioTransmission { readonly priority: QueuedRadio["priority"]; readonly seconds: number }
const ROUTINE_GAP = 4, REPLY_GAP = 0.6;
/** Extra life for a call that was cut off, for the urgent one to be said and answered. */
const REPEAT_SECONDS = 20;

/** One shared frequency: a single speaker at a time, urgent calls first, and a pause between routine calls. */
export function createRadioNetwork(seconds: (message: RadioTransmission) => number) {
  const queue = createRadioQueue();
  const sentAt = new Map<string, number>();
  let replies: RadioTransmission[] = [], answering: string | undefined, current: SentRadio | undefined, until = -Infinity;
  /** The call being said, until it is answered or over. */
  let saying: QueuedRadio | undefined;
  const send = (message: RadioTransmission, priority: QueuedRadio["priority"], now: number): SentRadio => {
    current = { stationId: message.stationId, recipientId: message.recipientId, text: message.text, clips: message.clips,
      ...(message.contact ? { contact: message.contact } : {}),
      ...(message.answered ? { answered: true } : {}),
      simulationTime: now, priority, seconds: seconds(message) };
    until = now + current.seconds;
    return current;
  };
  return {
    submit: (message: QueuedRadio, now: number) => queue.enqueue(message, now),
    /** Drops what is waiting on this topic, answers included. True if it had not gone out at all. */
    withdraw(topic: string): boolean {
      if (answering === topic) replies = [];
      return queue.withdraw(topic);
    },
    /** Something on this topic has yet to go out. */
    waiting: (topic: string, now: number) => queue.has(topic, now),
    /** Something on this topic is waiting, being said or being answered. */
    pending: (topic: string, now: number) => queue.has(topic, now) || (answering === topic && (now < until || replies.length > 0)),
    /** Nothing on this topic is waiting, or was sent within the cooldown. */
    ready: (topic: string, cooldown: number, now: number) => !queue.has(topic, now) && now - (sentAt.get(topic) ?? -Infinity) >= cooldown,
    next(now: number, channel: Channel): SentRadio | undefined {
      const talking = now < until;
      let message = !talking || current?.priority !== "urgent" ? queue.next(now, true) : undefined;
      if (!message) {
        if (!channel.routine) { replies = []; return undefined; }
        if (channel.busy || talking) return undefined;
        if (replies.length) saying = undefined;
        if (replies.length) return now >= until + REPLY_GAP ? send(replies.shift()!, "routine", now) : undefined;
        if (now < until + (queue.hasPrompt(now) ? REPLY_GAP : ROUTINE_GAP)) return undefined;
        message = queue.next(now);
      }
      if (!message) return undefined;
      // A call cut off by an urgent one is said again, unless it has gone out of date.
      if (talking && saying && saying.priority === "prompt" && saying.expiresAt > now && !(saying.topic && queue.has(saying.topic, now))) queue.enqueue({ ...saying, next: true, expiresAt: saying.expiresAt + REPEAT_SECONDS }, now);
      saying = message;
      if (message.topic) sentAt.set(message.topic, now);
      replies = [...message.replies ?? []];
      answering = message.topic;
      return send(message, message.priority, now);
    },
  };
}
