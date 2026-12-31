/**
 * The Phantom's combat air patrol: hold a station between a friendly ship or aircraft and where strangers come from, so that whatever
 * turns up is met early. It sets nothing up. What the player meets there is whatever the world is doing, and an interception is the
 * same job as from the ground (playerIntercept.ts); the patrol waits for it. Nobody is given leave to fire by it.
 * Leaving early costs nothing. Distances and times are provisional game values. Not saved.
 */
import type { Place } from "./navigation.ts";
import { timeText } from "./navigation.ts";
import type { TaskStatus } from "./taskStatus.ts";

/** Whom the player covers. */
export const CHARGES = { ark: "Ark Royal", nimrod: "Mariner One" } as const;
export type Charge = keyof typeof CHARGES;
/** The mark on the chart. */
export const PATROL_POINT = "patrol-station";
/** The player's task is the patrol itself, and not something met on it. */
export const onPatrol = ({ objective, contact }: { objective: string; contact?: string }) => objective === "contact" && contact === PATROL_POINT;

const NM = 1852;
/** How far from the charge the station is, and how near to its middle counts. */
const AHEAD_NM = 8;
export const STATION_NM = 8, PATROL_SECONDS = 900;
/** Strangers come from the north-east. */
const THREAT = Math.PI / 4;
/** Off station for this long the controller says so, and for this long it is over. */
const REMIND_SECONDS = 45, LEFT_SECONDS = 240;

/** The station keeps up with the ship. For the Nimrod it is fixed, ahead of the middle of its patrol. Undefined when the Nimrod is lost. */
export function patrolStation(charge: Charge, ark: Place, nimrod?: Place & { route: readonly Place[]; down?: unknown }): Place | undefined {
  if (charge === "nimrod" && (!nimrod || nimrod.down)) return undefined;
  const route = nimrod?.route.length ? nimrod.route : nimrod ? [nimrod] : [], middle = (of: (p: Place) => number) => route.reduce((sum, p) => sum + of(p), 0) / route.length;
  const { north, east } = charge === "ark" ? ark : { north: middle(p => p.north), east: middle(p => p.east) };
  return { north: north + Math.cos(THREAT) * AHEAD_NM * NM, east: east + Math.sin(THREAT) * AHEAD_NM * NM };
}

export type PatrolEnd = "relieved" | "fuel" | "left" | "lost";
export interface PatrolEvent { type: "patrol"; say: "onStation" | "offStation" | "relieved" | "left"; charge: Charge }
export interface PatrolInput {
  seconds: number;
  /** Whom the player has said they will cover, if anyone. */
  charge?: Charge;
  /** The patrol is what the player is doing. */
  flying: boolean;
  /** The player is on another job for the controller, which counts as time on patrol. */
  called: boolean;
  /** The player has only turned to something else for a while, and has not given the patrol up. */
  aside: boolean;
  onGround: boolean;
  rangeNm: number;
  /** The charge is still there to be covered. */
  there: boolean;
  lowFuel: boolean;
}

export function createAirPatrol() {
  let charge: Charge | undefined, held = 0, away = 0, arrived = false, near = false, reminded = false, end: PatrolEnd | undefined;
  return {
    /** The patrol has ended, and how. Stays until the player is no longer said to be on one, or covers someone else. */
    get end(): PatrolEnd | undefined { return end; },
    step(input: PatrolInput): PatrolEvent[] {
      if (input.charge !== charge) { charge = input.charge; held = away = 0; arrived = near = reminded = false; end = undefined; }
      if (!charge || end) return [];
      const say = (what: PatrolEvent["say"]): PatrolEvent[] => [{ type: "patrol", say: what, charge: charge! }];
      if (!input.there) { end = "lost"; return []; }
      if (input.called) { if (arrived) held += input.seconds; away = 0; return []; }
      near = input.flying && !input.onGround && input.rangeNm <= STATION_NM;
      if (!input.flying && !input.aside) { end = "left"; return arrived ? say("left") : []; }
      if (input.lowFuel) { end = "fuel"; return arrived ? say("relieved") : []; }
      if (!arrived) {
        if (!near) return [];
        arrived = true;
        return say("onStation");
      }
      if (near) {
        held += input.seconds;
        away = 0;
        reminded = false;
        if (held < PATROL_SECONDS) return [];
        end = "relieved";
        return say("relieved");
      }
      away += input.seconds;
      if (away >= LEFT_SECONDS) { end = "left"; return say("left"); }
      if (reminded || away < REMIND_SECONDS) return [];
      reminded = true;
      return say("offStation");
    },
    /** How it stands, for the mission line and the map. */
    status(): TaskStatus | undefined {
      if (!charge) return undefined;
      const name = CHARGES[charge].toUpperCase(), mark = (label: string, rangeNm?: number) => ({ mark: { id: PATROL_POINT, label, ...(rangeNm ? { rangeNm } : {}) } });
      const next = "NOTHING ELSE FOR NOW · FREE FLIGHT";
      if (end === "relieved") return { state: "done", todo: `PATROL DONE · ${name} COVERED`, next, ...mark("DONE") };
      if (end === "fuel") return { state: "ended", todo: "PATROL OVER · FUEL LOW", next: "GO HOME AND LAND", ...mark("OVER") };
      if (end) return { state: "ended", todo: end === "left" ? arrived ? "PATROL OVER · YOU LEFT THE STATION" : "PATROL CALLED OFF" : `PATROL OVER · ${name} IS LOST`, next, ...mark("OVER") };
      if (!arrived) return { state: "open", todo: `FLY TO YOUR STATION · COVER ${name}`, next: `HOLD IT FOR ${PATROL_SECONDS / 60} MINUTES`, ...mark("STATION", STATION_NM) };
      const left = `${timeText(Math.max(0, Math.ceil(PATROL_SECONDS - held)))} LEFT`;
      return near ? { state: "counting", todo: `ON STATION · STAY WITHIN ${STATION_NM} NM · ${left}`, next: "INTERCEPT ANYTHING RADAR SENDS YOU TO", ...mark(left, STATION_NM) }
        : { state: "open", todo: `OFF STATION · GO BACK · ${left}`, ...mark(left, STATION_NM) };
    },
  };
}
export type AirPatrol = ReturnType<typeof createAirPatrol>;
