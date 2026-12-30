import assert from "node:assert/strict";
import test from "node:test";
import { createRadioNetwork } from "./radioNetwork.ts";
import type { QueuedRadio } from "./radioQueue.ts";

const call = (text: string, more: Partial<QueuedRadio> = {}): QueuedRadio => ({ stationId: "moray-radar", recipientId: "player", simulationTime: 0, text, topic: text, priority: "prompt", expiresAt: 40, ...more });
const cutIn = call("traffic", { priority: "urgent", expiresAt: 100 });
/** What is heard, a tenth of a second at a time. `at` is when the urgent call comes in, and each call lasts five seconds. */
function heard(first: QueuedRadio, at: number, newer?: QueuedRadio) {
  const network = createRadioNetwork(() => 5), said: string[] = [];
  network.submit(first, 0);
  for (let i = 0; i < 600; i++) {
    const now = i / 10;
    if (now === at) { network.submit(cutIn, now); if (newer) network.submit(newer, now); }
    const sent = network.next(now, { busy: false, routine: true });
    if (sent) said.push(sent.text);
  }
  return said;
}

test("a call cut off by an urgent one is said again with its answer", () => {
  const released = call("released", { replies: [call("roger")] });
  assert.deepEqual(heard(released, 2), ["released", "traffic", "released", "roger"]);
  assert.deepEqual(heard(released, 20), ["released", "roger", "traffic"], "not when it had been heard");
});

test("a call that has gone out of date, has been replaced or was only routine is not said again", () => {
  assert.deepEqual(heard(call("turn left", { expiresAt: 0.6 }), 2), ["turn left", "traffic"]);
  assert.deepEqual(heard(call("old", { topic: "order" }), 2, call("new", { topic: "order" })), ["old", "traffic", "new"]);
  assert.deepEqual(heard(call("normal", { priority: "routine" }), 2), ["normal", "traffic"]);
});
