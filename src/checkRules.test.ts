import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { field, problems, type PullRequest } from "../scripts/check-rules.ts";

const body = (lines: Record<string, string> = {}) => Object.entries({
  Agent: "Claude", Kind: "fix", Notice: "the horizon stays level", Attempt: "1", Flown: "not yet", "Shares files with": "none", ...lines,
}).map(([name, value]) => `${name}: ${value}`).join("\n");
const pr = (number: number, lines = {}, files: string[] = []): PullRequest => ({ number, title: "A change [render preview]", body: body(lines), files });

test("a plain fix passes, and an untouched template does not", () => {
  assert.deepEqual(problems(pr(9), [], {}), []);
  const template = readFileSync(new URL("../.github/pull_request_template.md", import.meta.url), "utf8");
  assert.equal(problems({ number: 9, title: "x", body: template, files: [] }, [], {}).length, 2);
});

test("a feature waits for Matt's words", () => {
  assert.match(problems(pr(9, { Kind: "feature" }), [], {}).join(), /waiting for Matt to fly/);
  assert.deepEqual(problems(pr(9, { Kind: "feature", Flown: '"Great", 2 January' }), [], {}), []);
});

test("\"not flown\" is not a verdict, and a feature needs a preview", () => {
  assert.match(problems(pr(9, { Kind: "feature", Flown: "not flown" }), [], {}).join(), /waiting for Matt/);
  const plain = { ...pr(9, { Kind: "feature", Flown: '"Great"' }), title: "A change" };
  assert.match(problems(plain, [], {}).join(), /render preview/);
});

test("a third waiting feature is stopped, but not the first two", () => {
  const all = [7, 8, 9].map(number => pr(number, { Kind: "feature", Flown: '"Great", 2 January' }));
  assert.deepEqual(problems(all[1], all, {}), []);
  assert.match(problems(all[2], all, {}).join(), /#7 and #8 are already waiting/);
});

test("shared files must be named by the newer pull request", () => {
  const older = pr(7, {}, ["src/cockpit.ts", ".ai-game/CURRENT.md"]);
  assert.match(problems(pr(9, {}, ["src/cockpit.ts"]), [older], {}).join(), /#7 also changes src\/cockpit.ts/);
  assert.deepEqual(problems(pr(9, { "Shares files with": "#7, Codex joins them" }, ["src/cockpit.ts"]), [older], {}), []);
  assert.deepEqual(problems(pr(9, {}, [".ai-game/CURRENT.md"]), [older], {}), []);
});

test("a third try needs Matt's yes", () => {
  assert.match(problems(pr(9, { Attempt: "3" }), [], {}).join(), /third try/);
  assert.deepEqual(problems(pr(9, { Attempt: "3", "Matt’s yes": '"Go on", 2 January' }), [], {}), []);
});

test("the closed logs and the size limits hold", () => {
  assert.match(problems(pr(9, {}, [".ai-game/STATE.md"]), [], {}).join(), /closed/);
  assert.match(problems(pr(9), [], { ".ai-game/CURRENT.md": 5_121 }).join(), /limit is 5120/);
});

test("fields are read through bold, bullets and comments", () => {
  assert.equal(field("<!-- Kind: fix -->\n- **Kind:** feature", "Kind"), "feature");
});
