/** What the start menu offers: one lasting world, and a place to begin in it. */
import { defaultLoadout, defaultSea, defaultWeather, loadouts, seaStates, skies, type Loadout, type Plan, type SeaState, type Start, type Weather } from "./missions.ts";

/** What the printed chart covers, in kilometres from the mission origin. Must match `SHEET` in scripts/build-briefing-charts.py. */
export const chartSheet = { west: -46, east: 50, south: -22, north: 46 };

/** Places to begin. What to do and where to land are chosen on the map in flight. */
export const worldStarts = {
  airborne: { label: "In the air", note: "Over the firth" },
  runway: { label: "Lossiemouth", note: "Runway 05" },
  deck: { label: "Ark Royal", note: "Catapult" },
} satisfies Partial<Record<Start, { label: string; note: string }>>;
export type WorldStart = keyof typeof worldStarts;

export interface Briefing { start: WorldStart; loadout: Loadout; weather: Weather; sea: SeaState }
export const newBriefing = (): Briefing => ({ start: "airborne", loadout: defaultLoadout, weather: defaultWeather, sea: defaultSea });

/** The last flight's choices, so that carrying on takes one tap. */
export function readBriefing(text: string | null | undefined): Briefing {
  const briefing = newBriefing();
  let kept: Record<string, unknown>;
  try { kept = Object(JSON.parse(text ?? "")); } catch { return briefing; }
  const { start, loadout, weather, sea } = kept;
  if (typeof start === "string" && Object.hasOwn(worldStarts, start)) briefing.start = start as WorldStart;
  if (typeof weather === "string" && Object.hasOwn(skies, weather)) briefing.weather = weather as Weather;
  briefing.loadout = loadouts.find(n => n === loadout) ?? briefing.loadout;
  briefing.sea = seaStates.find(s => s === sea) ?? briefing.sea;
  return briefing;
}

/** Opens the menu on the flight in progress. Starts the menu does not offer keep the last choice. */
export const briefingFrom = (plan: Plan, last: Briefing): Briefing => ({
  start: Object.hasOwn(worldStarts, plan.start) ? plan.start as WorldStart : last.start,
  loadout: plan.loadout ?? last.loadout, weather: plan.weather ?? last.weather, sea: plan.sea ?? last.sea,
});

/** `target` is present so that assigning this over an earlier plan leaves nothing of it behind. */
export const flightFrom = (briefing: Briefing): Plan => ({ ...briefing, objective: "free", target: undefined });
