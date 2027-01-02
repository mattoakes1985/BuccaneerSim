import { runwayApproach } from "./sortie.ts";
import { fieldName, landingRunway, type LandingRunway } from "./landing.ts";
import type { Airfield } from "./airfieldGeometry.ts";
import type { AutonomousAircraft } from "./autonomousAircraft.ts";
import { ARK_BUCCANEER_ID } from "./arkBuccaneer.ts";
import { DECK, carrierPose } from "./carrier.ts";
import { deckFix } from "./shipTalkdown.ts";
import { deckUse, foulDeck, type DeckUse } from "./deckTraffic.ts";
import { BADGER_ID, isSovietAircraft } from "./badgerPatrol.ts";
import { BEAR_ID } from "./bearPatrol.ts";
import { PHANTOM_PATROL_ID, PHANTOM_WINGMAN_ID } from "./phantomPatrol.ts";
import { radarPicture, radarReports } from "./radarPicture.ts";
import { createRadarSensor, type RadarSpec, type RadarTrack } from "./radarSensor.ts";
import { radioStation } from "./radioStations.ts";
import { createRadioTraffic, type RadioListener, type RadioMemory, type RadioWorld } from "./radioTraffic.ts";
import { PLAYER_ENTITY_ID } from "./sessionEntities.ts";
import { CRUISER_ID, SURFACE_TARGET_HEIGHT, airSearchSpec, standInSearchSpec, surfaceSearchSpec, type SurfaceShip } from "./sovietCruiser.ts";
import type { FlightState } from "./simulation.ts";

const SAFE_FEET = 800;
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
export function createMorayRadio(lossiemouth: Airfield, ground: (north: number, east: number) => number, memory?: RadioMemory,
  /** Ships the Nimrod is not following at this time. */
  lost: (id: string, time: number) => boolean = () => false) {
  const tower = "lossiemouth-tower";
  const radar = createRadarSensor(morayRadarSpec, ground);
  // The Nimrod finds ships and the Shackleton finds aircraft. Each reports what it holds itself, and Moray Radar covers the rest.
  // Once she is lost, a Shackleton takes over with a set of its own.
  let searcher: AutonomousAircraft | undefined, standIn = false;
  const site = () => searcher ?? surfaceSearchSpec.site, sets = [createRadarSensor(surfaceSearchSpec, ground, site), createRadarSensor(standInSearchSpec, ground, site)];
  const search = { observe: (...seen: Parameters<typeof sets[0]["observe"]>) => sets[Number(standIn)].observe(...seen), tracks: (time: number) => sets[Number(standIn)].tracks(time) };
  const followed = (time: number) => search.tracks(time).filter(t => !lost(t.id, time));
  let watchman: AutonomousAircraft | undefined;
  const watch = createRadarSensor(airSearchSpec, ground, () => watchman ?? airSearchSpec.site);
  /** Aircraft held by either radar. The Shackleton has the say on strangers it can see, and leaves friendly aircraft to the station. */
  const airTracks = (time: number): RadarTrack[] => {
    const ashore = radar.tracks(time), aloft = watch.tracks(time).filter(t => isSovietAircraft(t.id)).map(t => ({ ...t, by: SHACKLETON }));
    const kept = aloft.filter(t => t.live || !ashore.some(other => other.id === t.id));
    return [...ashore.filter(t => !kept.some(other => other.id === t.id)), ...kept];
  };
  const tracks = (time: number): RadarTrack[] => [...airTracks(time), ...followed(time).map(t => ({ ...t, surface: true, by: standIn ? SHACKLETON : NIMROD }))];
  let now = 0;
  const traffic = createRadioTraffic({
    flights: [{ leader: PHANTOM_PATROL_ID, wingman: PHANTOM_WINGMAN_ID, ground: "lossiemouth-ground", tower, radar: RADAR }],
    patrols: [{ id: NIMROD, radar: RADAR }, { id: SHACKLETON, radar: RADAR }],
    friends: {
      [PHANTOM_PATROL_ID]: { ask: "askSabre", name: "sabre", call: "sabreCall" }, [NIMROD]: { ask: "askMariner", name: "mariner", call: "marinerCall", gone: "marinerGone" },
      [SHACKLETON]: { ask: "askWatchman", name: "watchman", call: "watchmanCall" }, [ARK_BUCCANEER_ID]: { name: "lance", call: "lanceCall" },
    },
    carrier: { ship: "ark-royal", aircraft: ARK_BUCCANEER_ID },
    radar: RADAR,
    memory,
    get surfaceSearch() { return standIn ? SHACKLETON : NIMROD; },
    strangers: {
      [BEAR_ID]: { report: "bear", reply: "bearSeen", identity: "bear", name: "Soviet Bear", stay: "bearStay", escort: "escort" },
      [BADGER_ID]: { report: "badger", reply: "badgerSeen", identity: "badger", name: "Soviet Badger", stay: "badgerStay", escort: "escortBadger" },
      [CRUISER_ID]: { report: "cruiser", reply: "cruiserReply", identity: "cruiser", name: "Soviet cruiser", sightNm: 2 },
    },
  });
  const unasked = landingRunway(lossiemouth);
  const listen = (flight: FlightState, chosen?: LandingRunway, talkdown = false, deck?: { use?: DeckUse }): RadioListener => {
    const { id, field, runway, number } = chosen ?? unasked, approach = runwayApproach(flight, field, runway);
    /** Clear of the ground by a margin for the next eight kilometres. */
    const safeFt = (heading: number) => {
      let highest = 0;
      for (let d = 0; d <= 8000; d += 500) highest = Math.max(highest, ground(flight.positionNed.x + d * Math.cos(heading), flight.positionNed.y + d * Math.sin(heading)));
      return highest / 0.3048 + SAFE_FEET;
    };
    return {
      stationId: PLAYER_ENTITY_ID, north: flight.positionNed.x, east: flight.positionNed.y, altitude: flight.altitudeMeters,
      heading: flight.headingRadians, northMps: flight.velocityNed.x, eastMps: flight.velocityNed.y, onGround: flight.onGround,
      ...(deck ? { deck: deckFix(flight, traffic.steer?.stage, { blocked: foulDeck(flight, deck.use), wait: !!deck.use?.landing }, safeFt) } : {}),
      landing: { id, requested: !!chosen, tower: field.id + "-tower", inbound: "inbound" + fieldName(field), join: "join" + number, ask: "ask" + fieldName(field),
        runway, crossing: field.runways.filter(r => r.centre !== runway.centre), elevation: field.elevation, finalRange: approach.final ? approach.range : undefined,
        talkdown: chosen && talkdown ? { number, range: approach.range, right: approach.right, error: approach.error, safeFt } : undefined },
    };
  };
  return {
    observe(flight: FlightState, aircraft: () => readonly { id: string; state: AutonomousAircraft }[], all: () => readonly { id: string; state: SurfaceShip }[] = () => [], landing?: LandingRunway, talkdown = false, busy?: RadioWorld["busy"], deck = false, fighter?: RadioWorld["fighter"]) {
      const ships = () => all().filter(({ state }) => !isFinite(state.sunkAt));
      const time = now = flight.simulationTime;
      // The player is listed first, so an aircraft flying alongside merges into the player's contact.
      radar.observe(time, () => [{ id: PLAYER_ENTITY_ID, north: flight.positionNed.x, east: flight.positionNed.y, altitude: flight.altitudeMeters },
        // A stranger comes next, so escorts flying beside it do not hide it.
        ...[...aircraft()].sort((a, b) => Number(isSovietAircraft(b.id)) - Number(isSovietAircraft(a.id))).map(({ id, state }) => ({ id, north: state.north, east: state.east, altitude: state.altitude }))]);
      const flying = (id: string) => aircraft().find(a => a.id === id && !a.state.down)?.state;
      watch.observe(time, () => {
        watchman = flying(SHACKLETON);
        // The player comes first here too, so a stranger alongside merges into the player's contact.
        return watchman ? [{ id: PLAYER_ENTITY_ID, north: flight.positionNed.x, east: flight.positionNed.y, altitude: flight.altitudeMeters },
          ...aircraft().filter(a => isSovietAircraft(a.id)).map(({ id, state }) => ({ id, north: state.north, east: state.east, altitude: state.altitude }))] : [];
      });
      standIn = !flying(NIMROD);
      search.observe(time, () => {
        searcher = flying(standIn ? SHACKLETON : NIMROD);
        return searcher ? ships().map(({ id, state: { motion } }) => ({ id, north: motion.north, east: motion.east, altitude: SURFACE_TARGET_HEIGHT })) : [];
      });
      const use = () => deckUse(aircraft().find(a => a.id === ARK_BUCCANEER_ID)?.state, time);
      traffic.observe(time, () => ({ time, listener: listen(flight, landing, talkdown, deck ? { use: use() } : undefined), busy, fighter, role: fighter ? "fighter" : "strike", aircraft: aircraft(), tracks: tracks(time),
        foulDeck: foulDeck(flight, use()),
        ships: [{ id: "ark-royal", ...carrierPose(time), altitude: DECK + 30 },
          ...ships().map(({ id, state: { motion } }) => ({ id, north: motion.north, east: motion.east }))] }));
    },
    next: traffic.next,
    /** What the talk-down controller wants flown. */
    steer: () => traffic.steer,
    /** Aircraft held by the radar ashore or the Shackleton, without the ships, for the controller's decisions. */
    tracks: () => airTracks(now),
    request: traffic.request,
    /** Orders and reports to put on the air. */
    report: traffic.report,
    /** Air picture on request, from everything the radar ashore, the Shackleton and the Nimrod hold. */
    picture: () => radarPicture(PLAYER_ENTITY_ID, morayRadarSpec.site, "Lossiemouth", tracks(now), now, traffic.strangerName),
    /** The same picture as figures, for the navigator to plot. */
    reports: () => radarReports(PLAYER_ENTITY_ID, morayRadarSpec.site, tracks(now), now, traffic.strangerName),
    /** The Nimrod has this ship on radar at the moment. */
    watched: (id: string) => followed(now).some(t => t.id === id && t.live),
    /** The controller has told the player about this contact on this flight. */
    told: traffic.told,
    /** The player has agreed to look at this contact and has not been released. */
    looking: traffic.looking,
    pursue: traffic.pursue,
    drop: traffic.drop,
    inSight: traffic.inSight,
    whereabouts: traffic.whereabouts,
    releasing: traffic.releasing,
    unsaid: traffic.unsaid,
    closing: traffic.closing,
    /** The player can hear the controller. */
    inTouch: () => traffic.reaches(RADAR),
    /** What the player has been told so far, to carry into the next flight. */
    memory: traffic.memory,
    /** False while this aircraft is still a stranger to the player. */
    recognised: (id: string) => traffic.strangerName(id) !== "Unidentified",
  };
}
export type MorayRadio = ReturnType<typeof createMorayRadio>;
