import assert from "node:assert/strict";
import test from "node:test";
import { createVariety, lineText, speech, speechTakes, variants, type Call, type Line } from "./navSpeech.ts";
import lines from "./navigatorLines.json" with { type: "json" };
import clips from "./intercom.json" with { type: "json" };

const digits = (value: string) => [...value].map(c => (c === "." ? "point" : "digit" + c) as Call);
const words = (...keys: Call[]) => speech(keys).map(lineText).join(" ");

test("headings and ranges are spoken as phrases, with the exact heading and a rounded range", () => {
  assert.equal(words("toArk", ...digits("233"), ...digits("2.7"), "miles"), "For Ark Royal, steer two three three, about two and a half miles.");
  assert.equal(words("alpha", "bearing", ...digits("000"), ...digits("12.4"), "miles"), "Alpha. zero zero zero, about twelve miles.");
  assert.equal(words("left", "bearing", ...digits("045")), "Left a touch. zero four five.");
  assert.equal(words("comeRight", ...digits("350")), "Come right onto three five zero.");
  assert.equal(words("run", ...digits("0.1"), "miles"), "That's good, keep her there. less than half a mile.");
  assert.equal(words("targetLeft", "clock10", "bearing", ...digits("300")), "Target's off to the left. Ten o'clock. three zero zero.");
  assert.equal(words("closing", ...digits("7"), "minutes"), "About seven minutes at this speed.");
  assert.equal(words("closing", ...digits("45"), "seconds"), "About forty-five seconds.");
});

test("every heading and any range has a phrase", () => {
  for (let h = 0; h < 360; h++) assert.equal(speech(["bearing", ...digits(String(h).padStart(3, "0"))]).filter(k => k in lines).length, 2);
  for (let r = 0; r < 200; r += 0.1) assert.ok(speech([...digits(r.toFixed(1)), "miles"]).every(k => k in lines));
});

test("repeated lines work through their alternatives", () => {
  const vary = createVariety();
  assert.deepEqual([1, 2, 3, 4].map(() => vary("stable")), ["stable", "stableAlt", "stableAlt2", "stable"]);
  assert.deepEqual(variants("cat"), ["cat"]);
});

test("every line is recorded, and no take is left over", () => {
  assert.deepEqual(Object.keys(lines).filter(k => !speechTakes([k as Line]).length), []);
  assert.deepEqual(Object.keys(clips).filter(k => !(k in lines)), []);
});
