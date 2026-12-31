/** What the start menu offers: one lasting world, and a place to begin in it. */
import { defaultLoadout, defaultSea, defaultWeather, loadouts, phantomPlan, seaStates, skies, type Loadout, type Objective, type Plan, type SeaState, type Start, type Weather } from "./missions.ts";

/** The day's work. Says nothing of what an exercise holds: the crew hears that on the radio. */
export const duties = {
  exercise: { label: "Fly an exercise", note: "Orders by radio" },
  patrol: { label: "Combat air patrol", note: "Cover Ark Royal" },
  free: { label: "Free flight", note: "Go where you like" },
} satisfies Partial<Record<Objective, { label: string; note: string }>>;
export type Duty = keyof typeof duties;

/** What to fly. The Phantom has no exercises or deck landings yet, and the Buccaneer no patrols, so those boxes cannot be ticked with them. */
export const aircraft = {
  buccaneer: { label: "Buccaneer", note: "Low-level strike" },
  phantom: { label: "Phantom", note: "Fighter, radar and missiles" },
};
export type AircraftChoice = keyof typeof aircraft;
export const offered = ({ aircraft }: Pick<Briefing, "aircraft">, choice: string) => !aircraft ? choice !== "patrol" : (choice !== "exercise" && choice !== "deck");

/** What the printed chart covers, in kilometres from the mission origin. Must match `SHEET` in scripts/build-briefing-charts.py. */
export const chartSheet = { west: -46, east: 50, south: -22, north: 46 };

/** Places to begin. Other tasks, and where to land, are chosen on the map in flight. */
export const worldStarts = {
  airborne: { label: "In the air", note: "Over the firth" },
  runway: { label: "Lossiemouth", note: "Runway 05" },
  kinloss: { label: "Kinloss", note: "Runway 08" },
  inverness: { label: "Inverness", note: "Runway 06" },
  deck: { label: "Ark Royal", note: "Catapult" },
} satisfies Partial<Record<Start, { label: string; note: string }>>;
export type WorldStart = keyof typeof worldStarts;

/** `aircraft` is left out for the Buccaneer. */
export interface Briefing { aircraft?: "phantom"; objective: Duty; start: WorldStart; loadout: Loadout; weather: Weather; sea: SeaState }
export const newBriefing = (): Briefing => ({ objective: "exercise", start: "airborne", loadout: defaultLoadout, weather: defaultWeather, sea: defaultSea });

/** The last flight's choices, so that carrying on takes one tap. */
export function readBriefing(text: string | null | undefined): Briefing {
  const briefing = newBriefing();
  let kept: Record<string, unknown>;
  try { kept = Object(JSON.parse(text ?? "")); } catch { return briefing; }
  const { objective, start, loadout, weather, sea } = kept;
  if (typeof objective === "string" && Object.hasOwn(duties, objective)) briefing.objective = objective as Duty;
  if (typeof start === "string" && Object.hasOwn(worldStarts, start)) briefing.start = start as WorldStart;
  if (typeof weather === "string" && Object.hasOwn(skies, weather)) briefing.weather = weather as Weather;
  briefing.loadout = loadouts.find(n => n === loadout) ?? briefing.loadout;
  briefing.sea = seaStates.find(s => s === sea) ?? briefing.sea;
  return chooseAircraft(briefing, kept.aircraft === "phantom" ? "phantom" : "buccaneer");
}

const choosePhantom = (briefing: Briefing) => phantomPlan(briefing) as Briefing;
/** Changes the aircraft, and with it any choice that the new one cannot fly. */
export function chooseAircraft({ aircraft: _, ...briefing }: Briefing, choice: AircraftChoice): Briefing {
  return choice === "phantom" ? choosePhantom(briefing) : briefing.objective === "patrol" ? { ...briefing, objective: "exercise" } : briefing;
}

/** Opens the menu on the flight in progress. Tasks and starts the menu does not offer keep the last choice. */
export const briefingFrom = (plan: Plan, last: Briefing): Briefing => chooseAircraft({
  objective: Object.hasOwn(duties, plan.objective) ? plan.objective as Duty : last.objective,
  start: Object.hasOwn(worldStarts, plan.start) ? plan.start as WorldStart : last.start,
  loadout: plan.loadout ?? last.loadout, weather: plan.weather ?? last.weather, sea: plan.sea ?? last.sea,
}, plan.aircraft ?? "buccaneer");

/** `target` is present so that assigning this over an earlier plan leaves nothing of it behind. */
export const flightFrom = (briefing: Briefing): Plan => ({ ...briefing, target: undefined });
