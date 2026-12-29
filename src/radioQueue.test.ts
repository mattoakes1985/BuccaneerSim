import { test } from "node:test";
import assert from "node:assert/strict";
import { createRadioQueue, type QueuedRadio } from "./radioQueue.ts";
const msg=(text:string,priority:QueuedRadio["priority"]="routine",expiresAt=20):QueuedRadio=>({stationId:"moray-radar",recipientId:"aircraft:player",text,simulationTime:0,priority,expiresAt});
test("urgent calls precede routine calls without reordering equal priorities",()=>{
 const q=createRadioQueue();q.enqueue(msg("a"),0);q.enqueue(msg("b","urgent"),0);q.enqueue(msg("c","urgent"),0);
 assert.deepEqual([q.next(1)?.text,q.next(1)?.text,q.next(1)?.text],["b","c","a"]);
});
test("expired calls are discarded and urgent calls can displace routine traffic",()=>{
 const q=createRadioQueue(1);q.enqueue(msg("a"),0);assert.equal(q.enqueue(msg("b"),0),false);assert.equal(q.enqueue(msg("c","urgent",2),0),true);assert.equal(q.next(2),undefined);
});
