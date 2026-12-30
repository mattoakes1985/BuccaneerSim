import type { Airfield } from "./airfieldGeometry.ts";
import type { AutonomousAircraft } from "./autonomousAircraft.ts";
import { BEAR_ID } from "./bearPatrol.ts";
import { createMorayRadio, morayRadarSpec } from "./morayRadio.ts";
import { PHANTOM_PATROL_ID, PHANTOM_WINGMAN_ID } from "./phantomPatrol.ts";
import type { LandingRunway } from "./landing.ts";
import type { RadioMemory, RadioRequest } from "./radioTraffic.ts";
import type { FlightState } from "./simulation.ts";
import type { SurfaceShip } from "./sovietCruiser.ts";
import { createMeasures, judge, type Measures } from "./measures.ts";
import { HULK } from "./fleet.ts";
import { orderDue, type Order } from "./orders.ts";
import type { Stores } from "./stores.ts";
import { CRUISER_ID } from "./sovietCruiser.ts";
import { createTheatreState, stepTheatre, type TheatreOptions, type TheatreState } from "./theatre.ts";
import { createSovietState, stepSoviets, type SovietEvent, type SovietState } from "./sovietForces.ts";

const options: TheatreOptions = {
  base: morayRadarSpec.site, leader: PHANTOM_PATROL_ID, wingman: PHANTOM_WINGMAN_ID,
  // Identification equipment is assumed to name every friendly aircraft.
  friendly: id => id !== BEAR_ID,
};

/** What the player has chosen to do. */
export type PlayerTask = Pick<Stores, "objective" | "contact" | "selected" | "training">;

/** Looking for the exercise target or attacking her. A real call may interrupt that, but not the way home. */
const exercising = ({ objective, contact, selected }: PlayerTask) => (objective === "contact" && contact === HULK) || (objective === "target" && selected === HULK);
const landing = ({ objective }: PlayerTask) => objective === "lossiemouth" || objective === "ark";

/** The Moray area: its radar and radio, and the controller who sends the Phantoms after contacts. */
export function createMorayTheatre(lossiemouth: Airfield, ground: (north: number, east: number) => number, seed = 0,
  saved?: { theatre: TheatreState; radio: RadioMemory; soviet: SovietState; measures: Measures }) {
  const state = saved?.theatre ?? createTheatreState();
  let soviet = saved?.soviet;
  const measures = saved?.measures ?? createMeasures();
  /** What the Soviets did in the last step, for whoever keeps the tension. */
  let doings: SovietEvent[] = [];
  const radio = createMorayRadio(lossiemouth, ground, saved?.radio, (id, time) => id === CRUISER_ID && time < (state.lostUntil ?? 0));
  let answer: "accept" | "decline" | undefined;
  /** What the controller needs to know before giving the player an order. */
  function player(flight: FlightState, task: PlayerTask, ships: readonly { id: string; state: SurfaceShip }[]) {
    const { objective, contact, training } = task, ship = ships.find(s => s.id === CRUISER_ID && !isFinite(s.state.disabledAt) && soviet?.ship.aim !== "away");
    return {
      ship: ship && { id: ship.id, held: radio.watched(ship.id), told: radio.told(ship.id), named: radio.recognised(ship.id),
        rangeNm: Math.hypot(ship.state.motion.north - flight.positionNed.x, ship.state.motion.east - flight.positionNed.y) / 1852 },
      airborne: !flight.onGround, free: !training && (objective === "free" || (objective === "contact" && contact === ship?.id) || exercising(task)), inTouch: radio.inTouch(), answer,
    };
  }
  /** The Soviets think once a second, before the people on the ground do. */
  function soviets(flight: FlightState, aircraft: readonly { id: string; state: AutonomousAircraft }[], ships: readonly { id: string; state: SurfaceShip }[]) {
    const time = flight.simulationTime, bear = aircraft.find(a => a.id === BEAR_ID)?.state, ship = ships.find(s => s.id === CRUISER_ID)?.state;
    if (soviet && time - soviet.at < 1) return;
    soviet ??= createSovietState(seed, bear?.route.map(w => ({ ...w })), bear?.waypoint, ship ? ship.hits + ship.nearMisses : 0, time);
    const fighters = aircraft.filter(a => a.id === PHANTOM_PATROL_ID || a.id === PHANTOM_WINGMAN_ID).map(a => a.state);
    const { x: north, y: east } = flight.positionNed;
    doings = stepSoviets(soviet, { time, seconds: Math.min(5, time - soviet.at), bear, ship, fighters, measures, heat: state,
      player: flight.onGround || flight.lost ? undefined : { north, east, altitude: flight.altitudeMeters } });
  }
  return {
    ...radio,
    state,
    /** What the Soviets are up to. The British side must not read it. Absent until the first step of a new world. */
    get soviet(): SovietState | undefined { return soviet; },
    /** Confidence, trust and the record of encounters. Read all three measures with `readMeasures`. */
    measures,
    /** What they did in the last second they thought about it. */
    get doings(): readonly SovietEvent[] { return doings; },
    /** Asks a station something for the player. False when nobody will answer. */
    ask(request: RadioRequest, station: string): boolean {
      if (!radio.request(request, station, state.alert)) return false;
      if (typeof request === "object" && "reply" in request && request.to.contact && request.to.contact.id === state.order?.target) {
        const { clip } = request.reply;
        if (clip === "unable") answer = "decline";
        else if (clip === "investigating" || clip === "shadowing") answer = "accept";
      }
      return true;
    },
    /** What the player has been ordered to do. */
    get order(): Order | undefined { return state.order; },
    /** The player has agreed to do something real about this contact. */
    accepted: (id: string): boolean => id === state.order?.target ? state.order.accepted : id !== CRUISER_ID && radio.looking(id),
    /** The controller is not finished with the player about this contact. The order to shadow a ship follows shortly after she is named. */
    engaged: (id: string): boolean => id === CRUISER_ID ? state.order?.target === id || (radio.recognised(id) && orderDue(state, state.steppedAt)) : radio.looking(id),
    /** The ship has turned for home, which anyone watching her can see. */
    leaving: (id: string): boolean => id === CRUISER_ID && soviet?.ship.aim === "away",
    /** The player has taken the order up without using the radio. */
    accept(): void { if (state.order) answer = "accept"; },
    /** The air picture, with how nervous the theatre is. */
    picture: () => `Alert state: ${state.alert}.\n${radio.picture()}`,
    observe(flight: FlightState, aircraft: () => readonly { id: string; state: AutonomousAircraft }[], ships?: () => readonly { id: string; state: SurfaceShip }[], runway?: LandingRunway, talkdown = false, task?: PlayerTask) {
      radio.observe(flight, aircraft, ships, runway, talkdown, task && (exercising(task) ? "exercise" : landing(task) || state.order?.accepted ? "engaged" : undefined));
      soviets(flight, aircraft(), ships?.() ?? []);
      const steppedAt = state.steppedAt;
      const events = stepTheatre(state, options, { time: flight.simulationTime, tracks: radio.tracks(), player: task && player(flight, task, ships?.() ?? []),
        aircraft: id => aircraft().find(a => a.id === id)?.state, identified: radio.recognised,
        attacks: ships?.().reduce((sum, { state: s }) => ({ hits: sum.hits + s.hits, nearMisses: sum.nearMisses + s.nearMisses, sunk: sum.sunk + Number(isFinite(s.sunkAt)) }), { hits: 0, nearMisses: 0, sunk: 0 }) });
      if (state.steppedAt !== steppedAt) answer = undefined;
      // Turning a call down is free. Leaving a job once agreed to is not.
      for (const e of events) if (e.type === "unwatched") judge(measures, state, { who: e.target, verdict: "abandoned", player: true, at: soviet?.age ?? 0 });
      if (events.length) radio.report(events);
    },
  };
}
export type MorayTheatre = ReturnType<typeof createMorayTheatre>;
