/**
 * The approach to Ark Royal, as her controller sees it (E07.3). She keeps moving and turning, so the controller works with the
 * place and direction the deck will have when the aircraft gets there. That is a runway standing still, and `talkdown.ts`
 * can bring an aircraft to it like any other. Distances are therefore miles to fly, a little more than the distance to the ship.
 */
import { AIM, ANGLE, CLOSURE, DECK, GLIDE, carrierPose, deckPoint, overDeck } from "./carrier.ts";
import type { FlightState } from "./simulation.ts";
import type { Steer, TalkdownFix } from "./talkdown.ts";

/** Eye height over the deck when the wheels touch. */
const SEATED = 2.58;
/** The pattern the controller flies, in metres and metres per second. Only the arrival time depends on these. */
const OUT = 15_500, JOIN = 14_000, SLOW_FROM = 8700, TURN_SECONDS = 70;
export const ARK_STATION = "ark-royal";

/** The deck at the moment of landing: where to touch down, and the course and speed that bring an aircraft there along it. */
function deckAt(seconds: number) {
  const ship = carrierPose(seconds), at = deckPoint(ship, AIM.x, AIM.z), axis = ship.heading - ANGLE;
  const north = ship.northMps + CLOSURE * Math.cos(axis), east = ship.eastMps + CLOSURE * Math.sin(axis);
  return { north: at.x, east: at.y, course: Math.atan2(east, north), speed: Math.hypot(north, east) };
}
export interface ArkApproach { course: number; range: number; right: number; error: number }
/** `stage` is the part of the pattern being flown, which decides how long it will be until the landing. */
export function arkApproach(flight: FlightState, stage?: Steer["stage"]): ArkApproach {
  const { simulationTime: now, positionNed: { x: north, y: east }, velocityNed: v } = flight, pace = Math.max(70, Math.hypot(v.x, v.y));
  let deck = deckAt(now), range = 0, right = 0;
  const inbound = (metres: number) => Math.min(metres, SLOW_FROM) / deck.speed + Math.max(0, metres - SLOW_FROM) / pace;
  for (let i = 0; i < 4; i++) {
    const n = deck.north - north, e = deck.east - east;
    range = n * Math.cos(deck.course) + e * Math.sin(deck.course);
    right = n * Math.sin(deck.course) - e * Math.cos(deck.course);
    if (i === 3) break;
    deck = deckAt(now + (stage === "out" || stage === "around" ? Math.max(0, OUT - range) / pace + TURN_SECONDS + inbound(JOIN) : inbound(Math.max(0, range))));
  }
  return { course: deck.course, range, right, error: flight.altitudeMeters - DECK - SEATED - GLIDE * CLOSURE / deck.speed * range };
}

/** Caught by a wire, or already on board. A bolter touches the deck too, but is still flying. */
export function caught(flight: FlightState): boolean {
  const phase = flight.carrier?.phase;
  if (phase && ["arrest", "stopped", "taxi", "ready", "power", "launch"].includes(phase)) return true;
  return flight.onGround && !overDeck(carrierPose(flight.simulationTime), flight.positionNed.x, flight.positionNed.y);
}

/** What the controller needs to know about the aircraft and the deck. */
export interface DeckFix extends Pick<TalkdownFix, "range" | "right" | "error" | "safeFt" | "blocked" | "wait"> {
  course: number;
  caught: boolean;
  /** Missed every wire. */
  bolter: boolean;
  /** Something still to be lowered before landing. */
  unready?: "gear" | "hook";
}
export function deckFix(flight: FlightState, stage: Steer["stage"] | undefined, deck: { blocked: boolean; wait: boolean }, safeFt: TalkdownFix["safeFt"]): DeckFix {
  return { ...arkApproach(flight, stage), ...deck, safeFt, caught: caught(flight), bolter: flight.carrier?.phase === "bolter",
    unready: !flight.gearDown ? "gear" : !flight.carrier?.hook ? "hook" : undefined };
}

/** The controller's directions as two short lines, and a shorter one for the sight. Nothing when the ordinary guidance will do. */
export function arkReadout(state: FlightState, steer: Steer, degrees: (angle: number) => string): { text: string; cue: string } | undefined {
  if (state.carrier?.phase !== "flying") return undefined;
  const { range, right, error } = arkApproach(state, steer.stage), final = steer.stage === "final";
  if (final && range < 0) return undefined;
  const course = degrees(steer.heading) + "°", turn = Math.sin(steer.heading - state.headingRadians), arrow = Math.abs(turn) < 0.025 ? "" : turn > 0 ? "→ " : "← ";
  const miles = (Math.max(0, range) / 1852).toFixed(1) + " NM";
  if (!final || !steer.descending)
    return { text: `ARK ROYAL · ${arrow}${course}\n${steer.heightFt.toLocaleString("en-GB")} FT${final ? " · " + miles : ""}`, cue: "ARK " + arrow + course };
  const knots = state.indicatedAirspeedKnots;
  const action = !state.gearDown ? "GEAR" : !state.carrier.hook ? "HOOK" : knots > 140 ? "FAST" : knots < 122 ? "SLOW" : state.flapSetting < 4 ? "FLAP 4" : !state.blow ? "BLOW" : "";
  const off = Math.round(Math.abs(right)), out = Math.round(Math.abs(error) / 0.3048);
  const line = off <= lineRoom(range) ? "" : right > 0 ? "LEFT" : "RIGHT", slope = Math.abs(error) <= pathRoom(range) ? "" : error > 0 ? "HIGH" : "LOW";
  return {
    text: `${miles} · ${arrow}${course} · ${action || "130 KT"}\n${line ? `${off} M ${right > 0 ? "R" : "L"} OF LINE` : "ON LINE"} · ${slope ? `${out} FT ${slope}` : "ON SLOPE"}`,
    // Which way to go first, then up or down.
    cue: action || (line ? `${line} ${course}` : slope || miles),
  };
}
/** How far off still counts as right, metres. The wires are 34 m wide, and 2 m too high is 33 m too long. */
export const lineRoom = (range: number) => Math.max(4, range * 0.004);
export const pathRoom = (range: number) => Math.max(2, range * 0.003);
