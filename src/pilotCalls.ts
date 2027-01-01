/**
 * What the pilot says to a player in the navigator's seat. He answers every order, says when he has done it, and says so
 * when the ground stops him. Words are in navigatorLines.json under keys that begin `pilot`. Times are provisional game values.
 */
import type { Reply } from "./navRadio.ts";
import { lineText, type Call } from "./navSpeech.ts";
import type { PilotAim, PilotOrders } from "./orderedPilot.ts";
import type { FlightState } from "./simulation.ts";

const DEG = 180 / Math.PI;
/** Several presses in a row are one order, answered once it has settled. */
const SETTLE = 0.6;
/** The least time between saying that the ground is in the way and saying it again. */
const HIGH_GROUND_EVERY = 60;

const said = (...keys: string[]): Reply => ({ keys: keys as Call[], caption: "Pilot: " + keys.map(k => lineText(k as Call)).join(" ").replace(/ (zero|five)\.$/, " $1.") });
/** New 250 kt replies have captions until a matching pilot voice can be recorded. */
const withoutTake = (words: string): Reply => ({ keys: [], caption: "Pilot: " + words });
const course = (heading: number): string[] => {
  const degrees = ((Math.round(heading * DEG / 5) * 5) % 360 + 360) % 360, digits = String(degrees).padStart(3, "0");
  return [`pilotOnto${digits.slice(0, 2)}`, `pilotEnd${digits[2]}`];
};

export function createPilotCalls() {
  const waiting: Reply[] = [];
  let clock = 0, freeAt = 0;
  /** The orders last answered, and when they last changed. */
  let answered: PilotOrders | undefined, pending: PilotOrders | undefined, changedAt = 0;
  let climbing = false, changing = false, held = false, heldSaidAt = -Infinity;
  /** `now` puts it ahead of anything still waiting to be said. */
  const say = (key: string, now = false) => { if (now) waiting.length = 0; waiting.push(said(key)); };
  return {
    say,
    reset(orders: PilotOrders): void {
      waiting.length = 0;
      freeAt = clock;
      answered = { ...orders };
      pending = undefined;
      climbing = changing = held = false;
      heldSaidAt = -Infinity;
    },
    /** `steered` when the heading follows the chart or a target, so it is not an order to repeat back. */
    update(orders: PilotOrders, aim: PilotAim, state: Pick<FlightState, "altitudeMeters" | "airspeedKnots" | "headingRadians">, steered: boolean, seconds: number): Reply | undefined {
      clock += seconds;
      answered ??= { ...orders };
      if (steered) answered.heading = orders.heading;
      const last = pending ?? answered;
      if (orders.heading !== last.heading || orders.heightFt !== last.heightFt || orders.knots !== last.knots) { pending = { ...orders }; changedAt = clock; }
      if (pending && clock - changedAt >= SETTLE) {
        const { heading, heightFt, knots } = pending, keys: string[] = [];
        if (heading !== answered.heading) {
          const off = Math.atan2(Math.sin(heading - state.headingRadians), Math.cos(heading - state.headingRadians));
          keys.push(off < 0 ? "pilotLeft" : "pilotRight", ...course(heading));
        }
        if (heightFt !== answered.heightFt) { keys.push((heightFt > answered.heightFt ? "pilotUp" : "pilotDown") + heightFt); climbing = true; }
        let newSpeed: string | undefined;
        if (knots !== answered.knots) {
          const faster = knots > answered.knots;
          if (knots === 250) newSpeed = "Slowing down to two fifty knots.";
          else if (knots === 300 && faster) newSpeed = "Speeding up to three hundred knots.";
          else keys.push((faster ? "pilotFaster" : "pilotSlower") + knots);
          changing = true;
        }
        answered = pending;
        pending = undefined;
        // An answer matters more than old news.
        waiting.length = 0;
        if (keys.length || newSpeed) {
          const reply = keys.length ? said(...keys) : withoutTake(newSpeed!);
          if (keys.length && newSpeed) reply.caption += " " + newSpeed;
          waiting.push(reply);
          freeAt = clock;
        }
      }
      if (!pending) {
        if (aim.held !== held) {
          held = aim.held;
          if (held && clock - heldSaidAt > HIGH_GROUND_EVERY) { heldSaidAt = clock; climbing = false; say("pilotHighGround"); }
          else if (!held && heldSaidAt > -Infinity) say("pilotClearOfGround");
        }
        if (climbing && !held && Math.abs(state.altitudeMeters - aim.height) < 20) { climbing = false; say(`pilotLevel${orders.heightFt}`); }
        if (changing && Math.abs(state.airspeedKnots - orders.knots) < 6) {
          changing = false;
          if (orders.knots === 250) waiting.push(withoutTake("That's two fifty knots."));
          else say(`pilotSpeed${orders.knots}`);
        }
      }
      if (clock < freeAt || !waiting.length) return;
      const next = waiting.shift()!;
      freeAt = clock + Math.max(2.2, next.caption.length * 0.075);
      return next;
    },
  };
}
