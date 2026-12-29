import type { RadioTransmission } from "./radioStations.ts";
export interface QueuedRadio extends RadioTransmission {
  readonly priority: "routine" | "urgent";
  readonly expiresAt: number;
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
      if(waiting.length>=capacity) {
        if(message.priority!=="urgent") return false;
        const index=waiting.findIndex(m=>m.priority==="routine");
        if(index<0) return false;
        waiting.splice(index,1);
      }
      waiting.push(message);
      return true;
    },
    next(now: number): QueuedRadio | undefined {
      prune(now);
      const urgent=waiting.findIndex(m=>m.priority==="urgent");
      return waiting.splice(urgent>=0?urgent:0,1)[0];
    },
    clear(){waiting.length=0;},
    get size(){return waiting.length;}
  };
}
