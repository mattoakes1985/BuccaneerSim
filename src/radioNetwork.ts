import { createRadioQueue, type QueuedRadio } from "./radioQueue.ts";
import type { RadioTransmission } from "./radioStations.ts";
import phrases from "./radioPhrases.json" with { type: "json" };
import clips from "./radioClips.json" with { type: "json" };

export interface RadioClip { at: number; seconds: number }
const texts = phrases as Record<string, Record<string, string>>;
const bank = clips as Record<string, Record<string, RadioClip>>;
export const radioBankAvailable = Object.keys(bank).length > 0;

/** Caption for a spoken sequence. Digits run together, so "zero four five" reads 045, and a number can end a sentence. */
export function phraseText(voiceId: string, keys: readonly string[]): string {
  let text = "", digits = false;
  for (const key of keys) {
    const digit = /^digit(\d)$/.exec(key)?.[1];
    const word = digit ?? texts[voiceId][key];
    if (/^[A-Z]/.test(word)) text = text.replace(/,$/, ".");
    text += (digits && /^[A-Z]/.test(word) ? "." : "") + (text && !(digits && digit) ? " " : "") + word;
    digits = !!digit;
  }
  return digits ? text + "." : text.replace(/,$/, ".");
}
/** Every take needed, or undefined when this call is caption only. */
export function radioClips(voiceId: string, keys: readonly string[] = []): RadioClip[] | undefined {
  const found = keys.map(key => bank[voiceId]?.[key]);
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

/** One shared frequency: a single speaker at a time, urgent calls first, and a pause between routine calls. */
export function createRadioNetwork(seconds: (message: RadioTransmission) => number) {
  const queue = createRadioQueue();
  const sentAt = new Map<string, number>();
  let replies: RadioTransmission[] = [], answering: string | undefined, current: SentRadio | undefined, until = -Infinity;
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
        if (replies.length) return now >= until + REPLY_GAP ? send(replies.shift()!, "routine", now) : undefined;
        if (now < until + (queue.hasPrompt(now) ? REPLY_GAP : ROUTINE_GAP)) return undefined;
        message = queue.next(now);
      }
      if (!message) return undefined;
      if (message.topic) sentAt.set(message.topic, now);
      replies = [...message.replies ?? []];
      answering = message.topic;
      return send(message, message.priority, now);
    },
  };
}
