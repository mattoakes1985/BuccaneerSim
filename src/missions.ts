import { contacts, CRUISER_TARGET, type StrikeId } from "./fleet.ts";
export const starts = {
  airborne: "Airborne",
  runway: "Lossiemouth · runway 05",
  "lossie-final": "Lossiemouth · final",
  deck: "Ark Royal · catapult",
  approach: "Ark Royal · final",
};
export const objectives = {
  free: "Free flight",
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
  weather?: Weather;
  sea?: SeaState;
  loadout?: Loadout;
  start: Start;
  objective: Objective;
  target?: StrikeId;
  /** A training flight has a world of its own and leaves the saved one alone. */
  training?: boolean;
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
  if (params.has("training")) plan.training = true;
  const sea = seaStates.find(s => s === params.get("sea"));
  if (sea) plan.sea = sea;
  const weather = params.get("weather");
  if (weather && Object.hasOwn(skies, weather)) plan.weather = weather as Weather;
  return plan;
}

export function setWeather(url: URL, plan: Plan) {
  if (plan.weather) url.searchParams.set("weather", plan.weather);
  else url.searchParams.delete("weather");
}

export function setPlan(url: URL, plan: Plan) {
  setWeather(url, plan);
  url.searchParams.delete("carrier");
  if (plan.sea) url.searchParams.set("sea", plan.sea);
  else url.searchParams.delete("sea");
  if (plan.loadout) url.searchParams.set("loadout", String(plan.loadout));
  else url.searchParams.delete("loadout");
  if (plan.target) url.searchParams.set("target", plan.target === CRUISER_TARGET ? "cruiser" : plan.target);
  else url.searchParams.delete("target");
  if (plan.training) url.searchParams.set("training", "1");
  else url.searchParams.delete("training");
  url.searchParams.set("start", plan.start);
  url.searchParams.set("objective", plan.objective);
}
