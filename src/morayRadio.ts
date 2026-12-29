import { runwayApproach } from "./sortie.ts";
import type { Airfield } from "./airfieldGeometry.ts";
import type { AutonomousAircraft } from "./autonomousAircraft.ts";
import { BEAR_ID } from "./bearPatrol.ts";
import { PHANTOM_PATROL_ID, PHANTOM_WINGMAN_ID } from "./phantomPatrol.ts";
import { radarPicture } from "./radarPicture.ts";
import { createRadarSensor, type RadarSpec } from "./radarSensor.ts";
import { radioStation } from "./radioStations.ts";
import { createRadioTraffic, type RadioListener } from "./radioTraffic.ts";
import { PLAYER_ENTITY_ID } from "./sessionEntities.ts";
import type { FlightState } from "./simulation.ts";

const NIMROD = "aircraft:nimrod-patrol-1", SHACKLETON = "aircraft:shackleton-patrol-1", RADAR = "moray-radar";

/**
 * Moray Radar. Range, ceiling and turning rate are published for the Plessey (Decca) AR-1 supplied to RAF and Navy
 * airfields: https://woottonbridgeiow.org.uk/decca-legacy/chapter6.php. That Lossiemouth had one is an assumption.
 * The lowest beam angle, resolution and errors are provisional game values, and height is a simplification.
 */
export const morayRadarSpec: RadarSpec = {
  site: radioStation(RADAR)!.site!,
  rangeNm: 70, ceilingFt: 40_000, sweepSeconds: 4,
  minElevation: 0.25 * Math.PI / 180, beamWidth: 1.5 * Math.PI / 180, rangeResolution: 300,
  rangeError: 100, bearingError: 0.3 * Math.PI / 180, heightError: 100,
};

/** Who talks to whom in the Moray area, heard from the player's cockpit. `ground` takes north, east. */
export function createMorayRadio(lossiemouth: Airfield, ground: (north: number, east: number) => number) {
  const [main, ...crossing] = lossiemouth.runways, tower = "lossiemouth-tower";
  const radar = createRadarSensor(morayRadarSpec, ground);
  let now = 0;
  const traffic = createRadioTraffic({
    flights: [{ leader: PHANTOM_PATROL_ID, wingman: PHANTOM_WINGMAN_ID, ground: "lossiemouth-ground", tower, radar: RADAR }],
    patrols: [{ id: NIMROD, radar: RADAR }, { id: SHACKLETON, radar: RADAR }],
    landing: { tower, runway: main, crossing, elevation: lossiemouth.elevation },
    radar: RADAR,
    identities: { [PHANTOM_PATROL_ID]: "sabre", [PHANTOM_WINGMAN_ID]: "sabre", [NIMROD]: "mariner", [SHACKLETON]: "watchman" },
    strangers: { [BEAR_ID]: { report: "bear", reply: "bearReply", identity: "bear", name: "Soviet Bear" } },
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
      const time = now = flight.simulationTime;
      // The player is listed first, so an aircraft flying alongside merges into the player's contact.
      radar.observe(time, () => [{ id: PLAYER_ENTITY_ID, north: flight.positionNed.x, east: flight.positionNed.y, altitude: flight.altitudeMeters },
        // A stranger comes next, so escorts flying beside it do not hide it.
        ...[...aircraft()].sort((a, b) => Number(b.id === BEAR_ID) - Number(a.id === BEAR_ID)).map(({ id, state }) => ({ id, north: state.north, east: state.east, altitude: state.altitude }))]);
      traffic.observe(time, () => ({ time, listener: listen(flight), aircraft: aircraft(), tracks: radar.tracks(time) }));
    },
    next: traffic.next,
    /** What the radar holds now, for the controller's decisions. */
    tracks: () => radar.tracks(now),
    /** Orders and reports to put on the air. */
    report: traffic.report,
    /** Air picture on request, from the radar's tracks. */
    picture: () => radarPicture(PLAYER_ENTITY_ID, morayRadarSpec.site, "Lossiemouth", radar.tracks(now), now, traffic.strangerName),
    /** False while this aircraft is still a stranger to the player. */
    recognised: (id: string) => traffic.strangerName(id) !== "Unidentified",
  };
}
export type MorayRadio = ReturnType<typeof createMorayRadio>;
