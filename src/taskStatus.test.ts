import assert from "node:assert/strict";
import test from "node:test";
import { createTaskHold, RESULT_SECONDS, taskText, type TaskStatus } from "./taskStatus.ts";

const open: TaskStatus = { state: "open", todo: "FIND HER" }, done: TaskStatus = { state: "done", todo: "JOB DONE", next: "GO HOME" };

test("a result is shown for its time, whether the next stage begins at once or the result stays", () => {
  for (const after of [open, done, undefined]) {
    const show = createTaskHold();
    assert.equal(show(open, 0), open);
    assert.equal(show(done, 1), done);
    assert.equal(show(after, RESULT_SECONDS), done);
    assert.equal(show(after, 1 + RESULT_SECONDS), after === open ? open : undefined);
  }
});

test("a new result replaces the last one, the same one can come round again, and a new flight starts clean", () => {
  const show = createTaskHold(), second = { ...done, todo: "ALSO DONE" };
  show(done, 1);
  assert.equal(show(second, 2), second);
  show(open, 30);
  assert.equal(show(second, 31), second);
  assert.equal(show(undefined, 5), undefined);
});

test("the task goes under the mission line, and a result takes its place", () => {
  assert.equal(taskText("SHIP · 045°", open), "SHIP · 045°\nFIND HER");
  assert.equal(taskText("SHIP · 045°", done), "✓ JOB DONE\nGO HOME");
  assert.equal(taskText("FREE FLIGHT"), "FREE FLIGHT");
});
