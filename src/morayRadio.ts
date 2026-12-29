import { runwayApproach } from "./sortie.ts";
import type { Airfield } from "./airfieldGeometry.ts";
import type { AutonomousAircraft } from "./autonomousAircraft.ts";
import { PHANTOM_PATROL_ID, PHANTOM_WINGMAN_ID } from "./phantomPatrol.ts";
import { createRadioTraffic, type RadioListener } from "./radioTraffic.ts";
import { PLAYER_ENTITY_ID } from "./sessionEntities.ts";
import type { FlightState } from "./simulation.ts";

const NIMROD = "aircraft:nimrod-patrol-1", SHACKLETON = "aircraft:shackleton-patrol-1", RADAR = "moray-radar";

/** Who talks to whom in the Moray area, heard from the player's cockpit. */
export function createMorayRadio(lossiemouth: Airfield) {
  const [main, ...crossing] = lossiemouth.runways, tower = "lossiemouth-tower";
  const traffic = createRadioTraffic({
    flights: [{ leader: PHANTOM_PATROL_ID, wingman: PHANTOM_WINGMAN_ID, ground: "lossiemouth-ground", tower, radar: RADAR }],
    patrols: [{ id: NIMROD, radar: RADAR }, { id: SHACKLETON, radar: RADAR }],
    landing: { tower, runway: main, crossing, elevation: lossiemouth.elevation },
    radar: RADAR,
    identities: { [PHANTOM_PATROL_ID]: "sabre", [PHANTOM_WINGMAN_ID]: "sabre", [NIMROD]: "mariner", [SHACKLETON]: "watchman" },
  });
  const listen = (flight: FlightState): RadioListener => {
    const approach = runwayApproach(flight, lossiemouth);
    return {
      stationId: PLAYER_ENTITY_ID, north: flight.positionNed.x, east: flight.positionNed.y, altitude: flight.altitudeMeters,
      heading: flight.headingRadians, northMps: flight.velocityNed.x, eastMps: flight.velocityNed.y, onGround: flight.onGround,
      finalRange: approach.final ? approach.range : undefined,
    };
  };
  return {
    observe(flight: FlightState, aircraft: () => readonly { id: string; state: AutonomousAircraft }[]) {
      const time = flight.simulationTime;
      traffic.observe(time, () => ({ time, listener: listen(flight), aircraft: aircraft() }));
    },
    next: traffic.next,
  };
}
export type MorayRadio = ReturnType<typeof createMorayRadio>;
