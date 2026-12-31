/**
 * How a real job stands: going to find out what a contact is, and staying with it if asked. It says what is still wanted, the moment
 * it counts, and when it is over. Steering for something nobody has named is a job too, whether or not the controller asked for it.
 * Works from what the crew and the controller know, except the range that decides whether the player is near enough to shadow.
 */
import { BADGER_ID } from "./badgerPatrol.ts";
import { followCall, SHADOW_NM, SHADOW_SECONDS, type Order } from "./orders.ts";
import type { TaskStatus } from "./taskStatus.ts";
import { timeText, type ContactCall } from "./navigation.ts";

/** What the watch needs from the theatre. */
export interface CallSource {
  readonly order: Order | undefined;
  accepted(id: string): boolean;
  engaged(id: string): boolean;
  /** Everyone knows what this contact is. */
  recognised(id: string): boolean;
  /** Seconds it has been close enough to recognise, if it is now, and how close and how long that takes. */
  inSight(id: string): { seconds?: number; needed: number; rangeNm: number };
  /** It has turned for home, as anyone watching it can see. */
  leaving(id: string): boolean;
  /** Where it is from the player. */
  whereabouts(id: string): ContactCall | undefined;
  /** The call that lets the player leave an aircraft has yet to go out. */
  releasing(): boolean;
  /** The player is to stay with it until it goes home, and how that ended. */
  escorting?(id: string): boolean;
  ending?(id: string): "seenOff" | "left" | "shot" | undefined;
  /** The controller still has something to say about it. */
  closing(): boolean;
}
export interface CallWatch { call?: string; status?: TaskStatus; /** The contact the crew is staying with, for the navigator to keep plotted. */ watched?: ContactCall; /** Once: the crew can go back to what it was doing. */ over: boolean }
/** The closing call is heard before the crew turns to something else, unless it is a long time coming. */
const CLOSING_SECONDS = 15, LEAST_SECONDS = 1;
/** How far off the crew can still keep track of something it has found and is staying with. Generous, so the distance shown and "too far away" agree. Provisional. */
const WATCH_NM = 15;

export function createCallWatch() {
  let call: string | undefined, agreed = false, mine = false, order: Order | undefined, finished: { at: number; status: TaskStatus } | undefined;
  /** `heading` is the contact the crew is making for, and `next` what they do afterwards. */
  return (theatre: CallSource, ship: string, heading: string | undefined, next: string, time: number): CallWatch => {
    const named = (id: string) => theatre.recognised(id);
    if (heading !== call) { agreed = mine = false; order = finished = undefined; }
    if (heading && theatre.accepted(heading)) agreed = true;
    const step = followCall(call, heading, { accepted: id => agreed || !named(id), engaged: id => theatre.engaged(id) || (!agreed && !named(id)) });
    if (!step.over && !step.call) { call = undefined; return { over: false }; }
    const id = call = (step.call ?? heading)!, surface = id === ship, { seconds, needed, rangeNm } = theatre.inSight(id);
    if (theatre.order?.target === id) order = theatre.order;
    if (seconds !== undefined && seconds >= needed) mine = true;
    // The job ends as the release is heard, not when the controller thinks of it.
    const releasing = step.over && !finished && !surface && named(id) && theatre.releasing();
    if (!step.over || releasing) {
      finished = undefined;
      const seen = named(id) ? theatre.whereabouts(id) : undefined;
      return { call, over: false, status: progress(), ...(seen && seen.position!.rangeNm <= WATCH_NM ? { watched: seen } : {}) };
    }
    finished ??= { at: time, status: result() };
    const waited = time - finished.at, over = waited >= LEAST_SECONDS && (waited >= CLOSING_SECONDS || !theatre.closing());
    const { status } = finished;
    if (over) call = finished = undefined;
    return { call, over, status };

    function progress(): TaskStatus {
      const mark = (label: string, nm?: number) => ({ mark: { id, label, ...(nm ? { rangeNm: nm } : {}) } });
      if (!named(id)) {
        if (seconds === undefined) return { state: "open", todo: `IDENTIFY THE ${surface ? "SHIP" : "AIRCRAFT"} · FLY WITHIN ${rangeNm} NM`, ...mark("IDENTIFY", rangeNm) };
        return { state: "counting", todo: seconds < needed ? `IN SIGHT · STAY CLOSE · ${Math.ceil(needed - seconds)}` : "IDENTIFIED · REPORTING IT", ...mark("IDENTIFY", rangeNm) };
      }
      const now = theatre.order;
      if (surface && now?.target === id && now.kind === "shadow") {
        if (!now.accepted) return { state: "open", todo: "NEW ORDER · SHADOW THE SHIP · ANSWER IN COMMS", ...mark("SHADOW", SHADOW_NM) };
        const left = `${timeText(Math.max(0, Math.ceil(SHADOW_SECONDS - now.held)))} LEFT`;
        return now.idle === 0 && now.held > 0 ? { state: "counting", todo: `SHADOWING · STAY WITHIN ${SHADOW_NM} NM · ${left}`, ...mark("SHADOW · " + left, SHADOW_NM) }
          : { state: "open", todo: `TOO FAR AWAY · CLOSE TO ${SHADOW_NM} NM · ${left}`, ...mark("SHADOW · " + left, SHADOW_NM) };
      }
      if (surface) return { state: "counting", todo: "IDENTIFIED · WAIT FOR ORDERS", ...mark("IDENTIFIED") };
      if (releasing) return { state: "counting", todo: "IDENTIFIED · WAIT TO BE RELEASED", ...mark("IDENTIFIED") };
      return (theatre.whereabouts(id)?.position?.rangeNm ?? 0) > SHADOW_NM ? { state: "open", todo: `TOO FAR AWAY · CLOSE TO ${SHADOW_NM} NM`, ...mark("STAY CLOSE", SHADOW_NM) }
        : { state: "counting", todo: theatre.escorting?.(id) ? "STAY WITH IT UNTIL IT TURNS FOR HOME" : "IDENTIFIED · STAY UNTIL SABRE ARRIVES", ...mark("STAY CLOSE", SHADOW_NM) };
    }
    function result(): TaskStatus {
      const end = (state: "done" | "ended", todo: string, label: string): TaskStatus => ({ state, todo, next, mark: { id, label } });
      const type = id === BADGER_ID ? "BADGER" : "BEAR", what = surface ? "SOVIET CRUISER" : `SOVIET ${type}`;
      if (order?.kind === "shadow" && order.accepted && order.held > 0 && order.held < SHADOW_SECONDS && theatre.leaving(id)) return end("done", "JOB DONE · THE CRUISER IS LEAVING", "LEAVING");
      if (order?.kind === "shadow" && order.accepted)
        return order.held >= SHADOW_SECONDS ? end("done", `JOB DONE · ${what} SHADOWED`, "SHADOWED") : order.idle > 0 ? end("ended", "JOB OVER · YOU LEFT THE SHIP", "LEFT") : end("ended", "JOB OVER · NO LONGER NEEDED", "CALLED OFF");
      const ending = surface ? undefined : theatre.ending?.(id);
      if (ending === "shot") return end("ended", `JOB OVER · YOU SHOT DOWN THE ${type}`, "SHOT DOWN");
      if (ending === "left") return end("ended", `JOB OVER · YOU LEFT THE ${type}`, "LEFT");
      if (named(id) && mine && ending) return end("done", `JOB DONE · THE ${type} HAS GONE HOME`, "SEEN OFF");
      if (named(id)) return mine ? end("done", `JOB DONE · ${what} IDENTIFIED`, "IDENTIFIED") : end("done", `JOB DONE · SABRE HAS THE ${surface ? "SHIP" : type}`, "IDENTIFIED");
      if (ending === "seenOff") return end("ended", "JOB OVER · IT HAS GONE · DO NOT FOLLOW", "GONE");
      return order?.accepted && order.idle > 0 ? end("ended", "JOB OVER · YOU DID NOT REACH THE SHIP", "NOT FOUND") : end("ended", "JOB OVER · NO LONGER NEEDED", "CALLED OFF");
    }
  };
}
