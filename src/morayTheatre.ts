import type { Airfield } from "./airfieldGeometry.ts";
import type { AutonomousAircraft } from "./autonomousAircraft.ts";
import { BEAR_ID } from "./bearPatrol.ts";
import { createMorayRadio, morayRadarSpec } from "./morayRadio.ts";
import { PHANTOM_PATROL_ID, PHANTOM_WINGMAN_ID } from "./phantomPatrol.ts";
import type { LandingRunway } from "./landing.ts";
import type { RadioMemory, RadioRequest } from "./radioTraffic.ts";
import type { FlightState } from "./simulation.ts";
import type { SurfaceShip } from "./sovietCruiser.ts";
import { createTheatreState, stepTheatre, type TheatreOptions, type TheatreState } from "./theatre.ts";

const options: TheatreOptions = {
  base: morayRadarSpec.site, leader: PHANTOM_PATROL_ID, wingman: PHANTOM_WINGMAN_ID, intruder: BEAR_ID,
  // Identification equipment is assumed to name every friendly aircraft.
  friendly: id => id !== BEAR_ID,
};

/** The Moray area: its radar and radio, and the controller who sends the Phantoms after contacts. */
export function createMorayTheatre(lossiemouth: Airfield, ground: (north: number, east: number) => number, seed = 0,
  saved?: { theatre: TheatreState; radio: RadioMemory }) {
  const radio = createMorayRadio(lossiemouth, ground, saved?.radio), state = saved?.theatre ?? createTheatreState(seed);
  return {
    ...radio,
    state,
    /** Asks a station something for the player. False when nobody will answer. */
    ask: (request: RadioRequest, station: string) => radio.request(request, station, state.alert),
    /** The air picture, with how nervous the theatre is. */
    picture: () => `Alert state: ${state.alert}.\n${radio.picture()}`,
    observe(flight: FlightState, aircraft: () => readonly { id: string; state: AutonomousAircraft }[], ships?: () => readonly { id: string; state: SurfaceShip }[], landing?: LandingRunway, talkdown = false) {
      radio.observe(flight, aircraft, ships, landing, talkdown);
      const events = stepTheatre(state, options, { time: flight.simulationTime, tracks: radio.tracks(),
        aircraft: id => aircraft().find(a => a.id === id)?.state, identified: radio.recognised,
        attacks: ships?.().reduce((sum, { state: s }) => ({ hits: sum.hits + s.hits, nearMisses: sum.nearMisses + s.nearMisses, sunk: sum.sunk + Number(isFinite(s.sunkAt)) }), { hits: 0, nearMisses: 0, sunk: 0 }) });
      if (events.length) radio.report(events);
    },
  };
}
export type MorayTheatre = ReturnType<typeof createMorayTheatre>;
