/** What the start menu offers. Two ways in: the lasting world, and training flights that leave it alone. */
import { contacts, type Contact } from "./fleet.ts";
import { defaultLoadout, defaultSea, defaultWeather, loadouts, seaStates, skies, type Loadout, type Plan, type SeaState, type Start, type Weather } from "./missions.ts";

export type Area = "moray" | "glens";
export type Page = "world" | "training";

/** What each printed chart covers, in kilometres from the mission origin. Must match `SHEETS` in scripts/build-briefing-charts.py. */
export const chartSheets: Record<Area, { west: number; east: number; south: number; north: number }> = {
  moray: { west: -46, east: 50, south: -22, north: 46 },
  glens: { west: -17, east: 17, south: -44.1, north: -20 },
};

/** Places to begin in the lasting world. What to do and where to land are chosen on the map in flight. */
export const worldStarts = {
  airborne: { label: "In the air", note: "Over the firth" },
  runway: { label: "Lossiemouth", note: "Runway 05" },
  deck: { label: "Ark Royal", note: "Catapult" },
} satisfies Partial<Record<Start, { label: string; note: string }>>;
export type WorldStart = keyof typeof worldStarts;

type Drill = { group: string; label: string; note: string; area: Area; plan: Pick<Plan, "start" | "objective" | "target"> };
const attack = (target: Contact): Drill => ({ group: "Bomb a practice ship", label: contacts[target].name, note: contacts[target].kind, area: "moray", plan: { start: "airborne", objective: "target", target } });
export const drills = {
  alpha: attack("alpha"),
  bravo: attack("bravo"),
  charlie: attack("charlie"),
  lossiemouth: { group: "Practise a landing", label: "Lossiemouth", note: "On final", area: "moray", plan: { start: "lossie-final", objective: "lossiemouth" } },
  ark: { group: "Practise a landing", label: "Ark Royal", note: "On final", area: "moray", plan: { start: "approach", objective: "ark" } },
  glens: { group: "Fly low", label: "The glens", note: "Perthshire", area: "glens", plan: { start: "airborne", objective: "free" } },
} satisfies Record<string, Drill>;
export type DrillId = keyof typeof drills;

export interface Briefing { page: Page; start: WorldStart; drill: DrillId; loadout: Loadout; weather: Weather; sea: SeaState }
export const newBriefing = (): Briefing =>
  ({ page: "world", start: "airborne", drill: "alpha", loadout: defaultLoadout, weather: defaultWeather, sea: defaultSea });

/** The last flight's choices, so that carrying on takes one tap. The menu always opens on the lasting world. */
export function readBriefing(text: string | null | undefined): Briefing {
  const briefing = newBriefing();
  let kept: Record<string, unknown>;
  try { kept = Object(JSON.parse(text ?? "")); } catch { return briefing; }
  const { start, drill, loadout, weather, sea } = kept;
  if (typeof start === "string" && Object.hasOwn(worldStarts, start)) briefing.start = start as WorldStart;
  if (typeof drill === "string" && Object.hasOwn(drills, drill)) briefing.drill = drill as DrillId;
  if (typeof weather === "string" && Object.hasOwn(skies, weather)) briefing.weather = weather as Weather;
  briefing.loadout = loadouts.find(n => n === loadout) ?? briefing.loadout;
  briefing.sea = seaStates.find(s => s === sea) ?? briefing.sea;
  return briefing;
}

/** Opens the menu on the flight in progress. Starts the menu no longer offers keep the last choice. */
export function briefingFrom(plan: Plan, area: Area, last: Briefing): Briefing {
  const briefing = { ...last, loadout: plan.loadout ?? last.loadout, weather: plan.weather ?? last.weather, sea: plan.sea ?? last.sea };
  if (plan.training || area === "glens") {
    const same = (Object.keys(drills) as DrillId[]).find(id => {
      const drill: Drill = drills[id];
      return drill.area === area && drill.plan.start === plan.start && (!drill.plan.target || drill.plan.target === plan.target);
    });
    return { ...briefing, page: "training", drill: same ?? (area === "glens" ? "glens" : last.drill) };
  }
  return { ...briefing, page: "world", start: Object.hasOwn(worldStarts, plan.start) ? plan.start as WorldStart : last.start };
}

export function flightFrom({ page, start, drill, loadout, weather, sea }: Briefing): { area: Area; plan: Plan } {
  const chosen: Pick<Drill, "area" | "plan"> = page === "training" ? drills[drill] : { area: "moray", plan: { start, objective: "free" } };
  // Every field is present, so that assigning this over an earlier plan leaves nothing of it behind.
  return { area: chosen.area, plan: { target: undefined, ...chosen.plan, training: page === "training", loadout, weather, sea } };
}
