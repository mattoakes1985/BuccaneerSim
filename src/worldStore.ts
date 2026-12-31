import { sovietSignals } from "./sovietSignals.ts";
/** Where the saved world lives in the browser. Kept small: the flight briefing loads it before the simulator. */
export const WORLD_VERSION = 1;
/** A practice ship is repaired or replaced between flights once this long has passed since the last change for the worse. Provisional. */
export const REPAIR_SECONDS = 1800;
const KEY = "buccaneer-world";

/** These links set up a scene of their own, so they neither read nor change the saved world. */
const SCENE_LINKS = ["bear", "ark", "sortie", "seed", "cruiser", "inspect", "phantom", "traffic", "bench", "tension", "skirmish", "lost"];
export const isSceneLink = (params: URLSearchParams) => SCENE_LINKS.some(name => params.has(name));

// Browsers can refuse storage. The world then lasts until the page closes.
let latest: string | undefined, forgotten = false;

export function readWorld(): string | undefined {
  if (latest !== undefined) return latest;
  try { return localStorage.getItem(KEY) ?? undefined; } catch { return undefined; }
}
export function writeWorld(text: string): void {
  latest = text;
  try { localStorage.setItem(KEY, text); } catch {}
}
/** Start afresh. The flight in progress must not save itself over the new start, so it asks `takeForgotten` first. */
export function forgetWorld(): void {
  latest = undefined;
  forgotten = true;
  try { localStorage.removeItem(KEY); } catch {}
}
export function takeForgotten(): boolean {
  const was = forgotten;
  forgotten = false;
  return was;
}

export interface WorldSummary { time: number; ships: Record<string, number>; /** Ships lying stopped after an attack. */ stopped: string[]; alert: "normal" | "raised" | "high"; /** What the Soviets have been doing, newest first. */ signals: string[] }
/** Enough for the briefing to offer the saved world and draw its ships. */
export function worldSummary(text: string | undefined): WorldSummary | undefined {
  try {
    const { version, time, ships, damage = {}, theatre, soviet, measures } = JSON.parse(text ?? "");
    if (version !== WORLD_VERSION || !Number.isFinite(time) || time < 0) return undefined;
    return Object.values(ships as object).every(Number.isFinite)
      ? { time, ships, signals: sovietSignals(soviet, measures, 3, theatre?.losses, Number.isFinite(damage["sverdlov-1"]?.disabledAt)), alert: ["raised", "high"].includes(theatre?.alert) ? theatre.alert : "normal", stopped: Object.keys(damage).filter(id => Number.isFinite(damage[id]?.disabledAt) && !(id in ships && time - (damage[id].sunkAt ?? damage[id].disabledAt) >= REPAIR_SECONDS)) } : undefined;
  } catch { return undefined; }
}
export function worldAge(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  if (minutes < 1) return "just begun";
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}
