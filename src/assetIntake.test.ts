import assert from "node:assert/strict";
import test from "node:test";
import { assetReleaseIssues, phantomCandidate, type AssetIntake } from "./assetIntake.ts";

const fixture: AssetIntake = {
  id: "fixture-ship", category: "ship", source: "https://example.com/model",
  author: "Fixture", licence: "CC0-1.0", acquisitionCost: 0,
  approval: { evidence: "fixture approval", redistribution: true, modification: true },
  runtime: { path: "/models/fixture.glb", triangles: 100, bytes: 1000, dimensionsMetres: [1,2,3], inspected: true },
};
test("source candidate cannot pass release gate", () => {
  assert.ok(assetReleaseIssues(phantomCandidate).includes("Rights approval required"));
  assert.ok(assetReleaseIssues(phantomCandidate).includes("Inspected runtime GLB required"));
});
test("approved inspected fixture passes independent of asset category", () => {
  assert.deepEqual(assetReleaseIssues(fixture), []);
  assert.deepEqual(assetReleaseIssues({...fixture,category:"vegetation"}), []);
});
test("reject paid, unapproved and invalid geometry assets", () => {
  assert.ok(assetReleaseIssues({...fixture,acquisitionCost:1}).length);
  assert.ok(assetReleaseIssues({...fixture,approval:{...fixture.approval!,modification:false}}).length);
  assert.ok(assetReleaseIssues({...fixture,runtime:{...fixture.runtime!,path:"/models/../fixture.glb",triangles:NaN}}).length >= 2);
});
