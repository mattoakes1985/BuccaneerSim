import assert from "node:assert/strict";
import { test } from "node:test";
import { NEXT_FRAME, runSlice, runWhole, type FrameJob } from "./frameSlices.ts";

test("a job pauses when its share of the frame is used, and resumes where it stopped", () => {
  let clock = 0;
  const done: number[] = [];
  const job = (function* (): FrameJob { for (let n = 0; n < 10; n += 1) { done.push(n); clock += 1; yield; } })();
  assert.equal(runSlice(job, 4, () => clock), false);
  assert.deepEqual(done, [0, 1, 2, 3]);
  let frames = 1;
  while (!runSlice(job, 4, () => clock)) frames += 1;
  assert.equal(frames, 2);
  assert.deepEqual(done, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
});

test("a costly step waits for the next frame even with time left, but loading does not wait", () => {
  const steps = function* (log: string[]): FrameJob { log.push("paint"); yield NEXT_FRAME; log.push("upload"); };
  const sliced: string[] = [], whole: string[] = [];
  const job = steps(sliced);
  assert.equal(runSlice(job, 1_000, () => 0), false);
  assert.deepEqual(sliced, ["paint"]);
  assert.equal(runSlice(job, 1_000, () => 0), true);
  runWhole(steps(whole));
  assert.deepEqual(whole, ["paint", "upload"]);
});

test("a job dropped half way releases what it was holding", () => {
  let released = false;
  const job = (function* (): FrameJob { try { yield NEXT_FRAME; } finally { released = true; } })();
  runSlice(job, 1);
  job.return();
  assert.equal(released, true);
});
