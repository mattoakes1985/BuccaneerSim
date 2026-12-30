import type { Airfield } from "./airfieldGeometry.ts";
import type { AutonomousAircraft } from "./autonomousAircraft.ts";
import { BEAR_ID } from "./bearPatrol.ts";
import { createMorayRadio, morayRadarSpec } from "./morayRadio.ts";
import { PHANTOM_PATROL_ID, PHANTOM_WINGMAN_ID } from "./phantomPatrol.ts";
import type { LandingRunway } from "./landing.ts";
import type { RadioMemory, RadioRequest } from "./radioTraffic.ts";
import type { FlightState } from "./simulation.ts";
import type { SurfaceShip } from "./sovietCruiser.ts";
import type { Order } from "./orders.ts";
import type { Stores } from "./stores.ts";
import { CRUISER_ID } from "./sovietCruiser.ts";
import { createTheatreState, stepTheatre, type TheatreOptions, type TheatreState } from "./theatre.ts";

const options: TheatreOptions = {
  base: morayRadarSpec.site, leader: PHANTOM_PATROL_ID, wingman: PHANTOM_WINGMAN_ID, intruder: BEAR_ID,
  // Identification equipment is assumed to name every friendly aircraft.
  friendly: id => id !== BEAR_ID,
};

/** What the player has chosen to do. */
export type PlayerTask = Pick<Stores, "objective" | "contact" | "training">;

/** The Moray area: its radar and radio, and the controller who sends the Phantoms after contacts. */
export function createMorayTheatre(lossiemouth: Airfield, ground: (north: number, east: number) => number, seed = 0,
  saved?: { theatre: TheatreState; radio: RadioMemory }) {
  const state = saved?.theatre ?? createTheatreState(seed);
  const radio = createMorayRadio(lossiemouth, ground, saved?.radio, (id, time) => id === CRUISER_ID && time < (state.lostUntil ?? 0));
  let answer: "accept" | "decline" | undefined;
  /** What the controller needs to know before giving the player an order. */
  function player(flight: FlightState, { objective, contact, training }: PlayerTask, ships: readonly { id: string; state: SurfaceShip }[]) {
    const ship = ships.find(s => s.id === CRUISER_ID && !isFinite(s.state.disabledAt));
    return {
      ship: ship && { id: ship.id, held: radio.watched(ship.id), told: radio.told(ship.id), named: radio.recognised(ship.id),
        rangeNm: Math.hypot(ship.state.motion.north - flight.positionNed.x, ship.state.motion.east - flight.positionNed.y) / 1852 },
      airborne: !flight.onGround, free: !training && (objective === "free" || (objective === "contact" && contact === ship?.id)), inTouch: radio.inTouch(), answer,
    };
  }
  return {
    ...radio,
    state,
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
    /** The player has taken the order up without using the radio. */
    accept(): void { if (state.order) answer = "accept"; },
    /** The air picture, with how nervous the theatre is. */
    picture: () => `Alert state: ${state.alert}.\n${radio.picture()}`,
    observe(flight: FlightState, aircraft: () => readonly { id: string; state: AutonomousAircraft }[], ships?: () => readonly { id: string; state: SurfaceShip }[], landing?: LandingRunway, talkdown = false, task?: PlayerTask) {
      radio.observe(flight, aircraft, ships, landing, talkdown);
      const steppedAt = state.steppedAt;
      const events = stepTheatre(state, options, { time: flight.simulationTime, tracks: radio.tracks(), player: task && player(flight, task, ships?.() ?? []),
        aircraft: id => aircraft().find(a => a.id === id)?.state, identified: radio.recognised,
        attacks: ships?.().reduce((sum, { state: s }) => ({ hits: sum.hits + s.hits, nearMisses: sum.nearMisses + s.nearMisses, sunk: sum.sunk + Number(isFinite(s.sunkAt)) }), { hits: 0, nearMisses: 0, sunk: 0 }) });
      if (state.steppedAt !== steppedAt) answer = undefined;
      if (events.length) radio.report(events);
    },
  };
}
export type MorayTheatre = ReturnType<typeof createMorayTheatre>;
