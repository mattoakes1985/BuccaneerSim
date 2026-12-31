import { contacts, CRUISER_TARGET, type StrikeId } from "./fleet.ts";
export const starts = {
  airborne: "Airborne",
  runway: "Lossiemouth · runway 05",
  kinloss: "Kinloss · runway 08",
  inverness: "Inverness · runway 06",
  "lossie-final": "Lossiemouth · final",
  deck: "Ark Royal · catapult",
  approach: "Ark Royal · final",
};
export const objectives = {
  exercise: "Exercise",
  free: "Free flight",
  /** Phantom only. */
  patrol: "Combat air patrol",
  ark: "Land on Ark Royal",
  /** The first one was Lossiemouth, and links still say so. `Stores.landing` says which airfield and runway. */
  lossiemouth: "Land at an airfield",
  target: "Training · practice ships",
};
export type Start = keyof typeof starts;
/** `contact` is chosen in flight, from what has been reported, so the briefing does not offer it. */
export type Objective = keyof typeof objectives | "contact";
export const loadouts = [4, 6, 8] as const;
export type Loadout = (typeof loadouts)[number];
export const defaultLoadout: Loadout = 8;

export const seaStates = ["calm", "breeze", "rough"] as const;
export type SeaState = (typeof seaStates)[number];
export const defaultSea: SeaState = "breeze";

export const skies = { clear: "Clear", broken: "Broken", mist: "Low mist" };
export type Weather = keyof typeof skies;
export const defaultWeather: Weather = "broken";

export interface Plan {
  /** Left out for the Buccaneer, so links and notes from before there was a choice still hold. */
  aircraft?: "phantom";
  weather?: Weather;
  sea?: SeaState;
  loadout?: Loadout;
  start: Start;
  objective: Objective;
  target?: StrikeId;
}

export function readPlan(params: URLSearchParams): Plan {
  const legacy = params.get("carrier");
  const requested = legacy === null ? params.get("start") : legacy === "approach" ? "approach" : "deck";
  const start = requested && Object.hasOwn(starts, requested) ? (requested as Start) : "airborne";
  const task = params.get("objective");
  const objective =
    task && Object.hasOwn(objectives, task)
      ? (task as Objective)
      : start === "approach" || start === "deck"
        ? "ark"
        : start === "lossie-final"
          ? "lossiemouth"
          : params.has("target") ? "target" : "free";
  const id = params.get("target");
  const plan: Plan = { start, objective };
  if (id && Object.hasOwn(contacts, id)) plan.target = id as StrikeId;
  else if (id === "cruiser") plan.target = CRUISER_TARGET;
  const loadout = loadouts.find((n) => String(n) === params.get("loadout"));
  if (loadout) plan.loadout = loadout;
  const sea = seaStates.find(s => s === params.get("sea"));
  if (sea) plan.sea = sea;
  const weather = params.get("weather");
  if (weather && Object.hasOwn(skies, weather)) plan.weather = weather as Weather;
  if (params.get("aircraft") === "phantom") return phantomPlan(plan);
  return plan.objective === "patrol" ? { ...plan, objective: "free" } : plan;
}

/** The Phantom flies from airfields, and has work of its own. */
export function phantomPlan<T extends Pick<Plan, "start" | "objective">>(plan: T): T & { aircraft: "phantom" } {
  const start = plan.start === "deck" || plan.start === "approach" ? "runway" : plan.start;
  return { ...plan, aircraft: "phantom", start, objective: plan.objective === "lossiemouth" || plan.objective === "patrol" || plan.objective === "exercise" ? plan.objective : "free" };
}

export function setWeather(url: URL, plan: Plan) {
  if (plan.weather) url.searchParams.set("weather", plan.weather);
  else url.searchParams.delete("weather");
}

export function setPlan(url: URL, plan: Plan) {
  setWeather(url, plan);
  url.searchParams.delete("carrier");
  if (plan.aircraft) url.searchParams.set("aircraft", plan.aircraft);
  else url.searchParams.delete("aircraft");
  if (plan.sea) url.searchParams.set("sea", plan.sea);
  else url.searchParams.delete("sea");
  if (plan.loadout) url.searchParams.set("loadout", String(plan.loadout));
  else url.searchParams.delete("loadout");
  if (plan.target) url.searchParams.set("target", plan.target === CRUISER_TARGET ? "cruiser" : plan.target);
  else url.searchParams.delete("target");
  url.searchParams.set("start", plan.start);
  url.searchParams.set("objective", plan.objective);
}
