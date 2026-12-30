import test from "node:test";
import assert from "node:assert/strict";
import { captionPages, pageAt, PAGE_LETTERS } from "./captionPages.ts";

const call = "Moray Radar: Jackal One, contact bearing 045, range 22 miles, angels 12, heading 180, unidentified. Steer 060.";

test("a long call becomes short pages with every word kept in order", () => {
  const pages = captionPages(call);
  assert.ok(pages.length > 1);
  assert.ok(pages.every(page => page.length <= PAGE_LETTERS));
  assert.equal(pages.join(" "), call);
  assert.match(pages[0], /[,.:]$/);
});
test("a short call is one page, and a report breaks at its lines", () => {
  assert.deepEqual(captionPages("Lossie Tower: Cleared to land."), ["Lossie Tower: Cleared to land."]);
  assert.deepEqual(captionPages("One\nTwo"), ["One", "Two"]);
});
test("text without spaces still ends", () => assert.equal(captionPages("x".repeat(150)).join(""), "x".repeat(150)));
test("pages follow the call and the last one stays until the end", () => {
  const pages = captionPages(call);
  assert.equal(pageAt(pages, 0, 10), pages[0]);
  assert.equal(pageAt(pages, 9.9, 10), pages.at(-1));
  assert.equal(pageAt(pages, 12, 10), pages.at(-1));
});
