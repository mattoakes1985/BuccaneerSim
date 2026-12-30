import type { RadioTransmission } from "./radioStations.ts";
export interface QueuedRadio extends RadioTransmission {
  /** A prompt call goes ahead of waiting routine ones without cutting anyone off. */
  readonly priority: "routine" | "prompt" | "urgent";
  readonly expiresAt: number;
  /** Goes ahead of others of its priority, as an answer to what was just said. */
  readonly next?: boolean;
  /** A newer call on the same topic replaces one still waiting. */
  readonly topic?: string;
  /** Answers that follow straight on, such as a clearance. */
  readonly replies?: readonly RadioTransmission[];
}
export function createRadioQueue(capacity = 12) {
  const waiting: QueuedRadio[] = [];
  const prune = (now: number) => {
    for(let i=waiting.length-1;i>=0;i--) if(waiting[i].expiresAt<=now) waiting.splice(i,1);
  };
  return {
    enqueue(message: QueuedRadio, now: number): boolean {
      prune(now);
      if(message.expiresAt<=now || capacity<=0) return false;
      const stale=message.topic ? waiting.findIndex(m=>m.topic===message.topic) : -1;
      if(stale>=0) waiting.splice(stale,1);
      if(waiting.length>=capacity) {
        if(message.priority==="routine") return false;
        const index=waiting.findIndex(m=>m.priority==="routine");
        if(index<0) return false;
        waiting.splice(index,1);
      }
      if(message.next) waiting.unshift(message); else waiting.push(message);
      return true;
    },
    next(now: number, urgentOnly = false): QueuedRadio | undefined {
      prune(now);
      const urgent=waiting.findIndex(m=>m.priority==="urgent");
      if(urgentOnly && urgent<0) return undefined;
      return waiting.splice(urgent>=0?urgent:Math.max(0,waiting.findIndex(m=>m.priority==="prompt")),1)[0];
    },
    hasPrompt(now: number){prune(now);return waiting.some(m=>m.priority==="prompt");},
    has(topic: string, now: number){prune(now);return waiting.some(m=>m.topic===topic);},
    /** Drops a call that no longer applies. True if one was waiting. */
    withdraw(topic: string): boolean {
      const at=waiting.findIndex(m=>m.topic===topic);
      if(at>=0) waiting.splice(at,1);
      return at>=0;
    },
    clear(){waiting.length=0;},
    get size(){return waiting.length;}
  };
}
