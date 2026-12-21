import { contacts, type Contact } from "./fleet.ts";
export const starts = {
  airborne: "Over the firth · 1,000 ft",
  runway: "Lossiemouth · runway 05",
  "lossie-final": "Lossiemouth · final",
  deck: "Ark Royal · catapult",
  approach: "Ark Royal · final",
};
export const objectives = {
  target: "Strike a ship",
  ark: "Land on Ark Royal",
  lossiemouth: "Land at Lossiemouth",
  free: "Free flight",
};
export type Start = keyof typeof starts;
export type Objective = keyof typeof objectives;
export interface Plan {
  start: Start;
  objective: Objective;
  target?: Contact;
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
          : "target";
  const id = params.get("target");
  return id && Object.hasOwn(contacts, id) ? { start, objective, target: id as Contact } : { start, objective };
}

export function setPlan(url: URL, plan: Plan) {
  url.searchParams.delete("carrier");
  if (plan.target) url.searchParams.set("target", plan.target);
  else url.searchParams.delete("target");
  url.searchParams.set("start", plan.start);
  url.searchParams.set("objective", plan.objective);
}
