/** Which aircraft stands on which apron stand. Babylon-free so it can be tested. */
export type VisitorType = "jaguar" | "hercules" | "nimrod" | "shackleton" | "sea-king";

export const VISITOR_MODELS: Record<VisitorType, { url: string; label: string }> = {
  jaguar: { url: "/models/jaguar-gr1a.glb", label: "Jaguar GR.1A" },
  hercules: { url: "/models/hercules-c3.glb", label: "Hercules C.3" },
  nimrod: { url: "/models/nimrod-mr2.glb", label: "Nimrod MR.2" },
  shackleton: { url: "/models/shackleton-mr3.glb", label: "Shackleton MR.3" },
  "sea-king": { url: "/models/sea-king-har3.glb", label: "Sea King HAR.3" },
};

/** Stand index to aircraft, by airfield id. Stands not listed keep the type in the airfield manifest (Buccaneer). */
const VISITORS: Record<string, Record<number, VisitorType>> = {
  lossiemouth: { 0: "hercules", 1: "jaguar", 2: "jaguar", 4: "shackleton", 6: "sea-king" },
  kinloss: { 0: "nimrod", 1: "nimrod", 2: "nimrod", 3: "nimrod", 4: "shackleton", 6: "sea-king" },
};

export function standType(fieldId: string, index: number, manifestType: string): string {
  return VISITORS[fieldId]?.[index] ?? manifestType;
}

/** How near the eye must be to the base before its aircraft models are fetched. */
export const VISITOR_LOAD_RADIUS_METRES = 7000;
