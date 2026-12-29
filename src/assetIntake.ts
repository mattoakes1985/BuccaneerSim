export type AssetCategory = "aircraft" | "ship" | "vehicle" | "building" | "vegetation" | "character" | "wildlife" | "prop";
export interface AssetIntake {
  id: string;
  category: AssetCategory;
  source: string;
  author: string;
  licence: string;
  acquisitionCost: number;
  approval?: { evidence: string; redistribution: boolean; modification: boolean };
  runtime?: { path: string; triangles: number; bytes: number; dimensionsMetres: readonly [number, number, number]; inspected: boolean };
}

/** Release gate, not a legal opinion or a substitute for visual inspection. */
export function assetReleaseIssues(asset: AssetIntake): string[] {
  const issues: string[] = [];
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(asset.id)) issues.push("Invalid asset ID");
  if (!/^https:\/\//.test(asset.source) || !asset.author.trim() || !asset.licence.trim()) issues.push("Missing provenance");
  if (asset.acquisitionCost !== 0) issues.push("Acquisition must be free");
  if (!asset.approval?.redistribution || !asset.approval.modification || !asset.approval.evidence.trim()) issues.push("Rights approval required");
  const runtime = asset.runtime;
  if (!runtime || !runtime.inspected || !/^\/models\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.glb$/.test(runtime.path)) issues.push("Inspected runtime GLB required");
  if (runtime && (![runtime.triangles, runtime.bytes].every(n => Number.isSafeInteger(n) && n > 0) ||
    runtime.dimensionsMetres.length !== 3 || !runtime.dimensionsMetres.every(n => Number.isFinite(n) && n > 0))) issues.push("Invalid measured geometry");
  return issues;
}

export const phantomCandidate: AssetIntake = {
  id: "phantom-f4-andertan",
  category: "aircraft",
  source: "https://sketchfab.com/3d-models/mcdonnell-douglas-f-4-phantom-ii-1ea38a6a59048529d27b24a570c5e07",
  author: "Andertan",
  licence: "CC BY (listing; version to record)",
  acquisitionCost: 0,
};
