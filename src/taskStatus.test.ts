import assert from "node:assert/strict";
import test from "node:test";
import { createNews, createTaskHold, NEWS_SECONDS, RESULT_SECONDS, taskText, type TaskStatus } from "./taskStatus.ts";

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

test("the job is one line, with what comes next only while it is fresh", () => {
  const line = "EXERCISE · FRIGATE · 045° · 12.3 NM · SEEN 3 MIN AGO", job = { ...open, next: "THEN LAND" };
  assert.equal(taskText(line, job), "EXERCISE · FIND HER · 045° · 12.3 NM\nTHEN LAND");
  assert.equal(taskText(line, job, { fresh: false }), "EXERCISE · FIND HER · 045° · 12.3 NM");
  assert.equal(taskText("NO RECENT REPORT", job, { fresh: false }), "NO RECENT REPORT\nFIND HER");
  assert.equal(taskText("FREE FLIGHT", undefined), "FREE FLIGHT");
});

test("guidance keeps the line, and a result always takes it", () => {
  const line = "REAL · SHIP 900 M · LEFT";
  assert.equal(taskText(line, open, { fresh: false, guiding: true }), line);
  assert.equal(taskText(line, open, { guiding: true }), line + "\nFIND HER");
  assert.equal(taskText(line, { ...open, state: "counting" }, { fresh: false, guiding: true }), line + "\nFIND HER");
  assert.equal(taskText(line, done, { fresh: false, guiding: true }), "✓ JOB DONE\nGO HOME");
});

test("words are news for a while after they change, but a countdown is not", () => {
  const news = createNews();
  assert.equal(news("STAY CLOSE · 12", 0), true);
  assert.equal(news("STAY CLOSE · 3", NEWS_SECONDS), false);
  assert.equal(news("GO HOME", NEWS_SECONDS), true);
});
