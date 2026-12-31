/**
 * The Phantom's own radar, worked by the navigator: a search ahead of the nose, and one target it can lock on to.
 * It finds aircraft with the same sensor as the ground stations, carried along by the aircraft. It knows nothing of the
 * cockpit or the model, so a screen, the sight and the missiles all read the same `RadarView`.
 * Ranges, angles and timing are provisional game values.
 */
import { createRadarSensor, radarSees, type RadarSpec } from "./radarSensor.ts";
import { rotate, type FlightState, type Vec3 } from "./simulation.ts";

export interface AirTarget { id: string; north: number; east: number; altitude: number; heading: number; speed: number; pitch?: number; down?: boolean }
export interface Echo {
  id: string;
  /** Left and right of the nose, and above it, in radians. */
  azimuth: number; elevation: number;
  rangeNm: number;
  friendly: boolean;
}
export interface Lock extends Echo { north: number; east: number; altitude: number; /** Metres per second, positive while the range shrinks. */ closing: number; northMps: number; eastMps: number }
export interface RadarView { echoes: readonly Echo[]; lock?: Lock; /** Where the aerial is pointing, from -1 at the left edge to 1. */ sweep: number }

const NM = 1852, DEG = Math.PI / 180;
/** The search ahead of the nose, and how far a locked target can be followed before the aerial reaches its stops. */
export const SCAN_AZIMUTH = 60 * DEG;
const SCAN_ELEVATION = 30 * DEG, HOLD_ANGLE = 65 * DEG, SWEEP_SECONDS = 2;
/** A Bear or a Badger is a very large echo. */
export const RADAR_NM = 60;
const SMALL_NM = 30, LOCK_LOST_SECONDS = 3, LOCK_CHECK_SECONDS = 0.25;
const spec = { rangeNm: RADAR_NM, ceilingFt: 80_000, sweepSeconds: SWEEP_SECONDS, minElevation: -Math.PI / 2, beamWidth: 3 * DEG, rangeResolution: 300,
  rangeError: 150, bearingError: 0.5 * DEG, heightError: 200 };

/** Seen from the cockpit: how far ahead, right and below. */
export function fromNose(flight: Pick<FlightState, "orientation" | "positionNed" | "altitudeMeters">, at: { north: number; east: number; altitude: number }) {
  const { x, y, z, w } = flight.orientation;
  const d: Vec3 = { x: at.north - flight.positionNed.x, y: at.east - flight.positionNed.y, z: flight.altitudeMeters - at.altitude };
  const b = rotate({ x: -x, y: -y, z: -z, w }, d), range = Math.hypot(b.x, b.y, b.z);
  return { azimuth: Math.atan2(b.y, b.x), elevation: Math.atan2(-b.z, Math.hypot(b.x, b.y)), range, offNose: Math.acos(Math.max(-1, Math.min(1, b.x / Math.max(1, range)))) };
}
export const velocityOf = (t: AirTarget) => ({ north: Math.cos(t.heading) * t.speed, east: Math.sin(t.heading) * t.speed, up: (t.pitch ?? 0) * t.speed });

export function createInterceptRadar(ground: (north: number, east: number) => number, friendly: (id: string) => boolean, large: (id: string) => boolean) {
  let flight: FlightState | undefined, targets: readonly AirTarget[] = [], now = 0;
  const site = () => ({ north: flight?.positionNed.x ?? 0, east: flight?.positionNed.y ?? 0, altitude: flight?.altitudeMeters ?? 0 });
  const sensor = createRadarSensor({ ...spec, site: site() }, ground, site);
  let lockId: string | undefined, heldAt = 0, checkedAt = -Infinity, lock: Lock | undefined, echoes: Echo[] = [];
  /** The one the crew was told to find is locked for them, once. After that the choice is theirs. */
  let offered: string | undefined;
  const reach = (id: string) => (large(id) ? RADAR_NM : SMALL_NM) * NM;
  const inScan = (t: AirTarget) => { const p = fromNose(flight!, t); return p.range <= reach(t.id) && Math.abs(p.azimuth) <= SCAN_AZIMUTH && Math.abs(p.elevation) <= SCAN_ELEVATION; };
  const take = (id: string | undefined) => { lockId = id; heldAt = now; checkedAt = -Infinity; };
  function follow() {
    const t = targets.find(other => other.id === lockId && !other.down);
    if (!t) { lockId = lock = undefined; return; }
    const { azimuth, elevation, range, offNose } = fromNose(flight!, t);
    if (now - checkedAt >= LOCK_CHECK_SECONDS) {
      checkedAt = now;
      if (offNose <= HOLD_ANGLE && range <= reach(t.id) && radarSees({ ...spec, site: site() } as RadarSpec, t, ground)) heldAt = now;
    }
    if (now - heldAt > LOCK_LOST_SECONDS) { lockId = lock = undefined; return; }
    const v = velocityOf(t), own = flight!.velocityNed;
    const closing = -((t.north - flight!.positionNed.x) * (v.north - own.x) + (t.east - flight!.positionNed.y) * (v.east - own.y) + (t.altitude - flight!.altitudeMeters) * (v.up + own.z)) / Math.max(1, range);
    lock = { id: t.id, azimuth, elevation, rangeNm: range / NM, friendly: friendly(t.id), north: t.north, east: t.east, altitude: t.altitude, closing, northMps: v.north, eastMps: v.east };
  }
  return {
    /** Call every simulation tick. `wanted` is the contact the crew has been sent to. */
    step(state: FlightState, aircraft: readonly AirTarget[], wanted?: string): void {
      flight = state; targets = aircraft; now = state.simulationTime;
      if (state.onGround) { lockId = lock = undefined; echoes = []; return; }
      sensor.observe(now, () => aircraft.filter(t => !t.down && inScan(t)));
      if (wanted !== offered && !wanted) offered = undefined;
      if (lockId) follow();
      const held = sensor.tracks(now).filter(t => t.live);
      echoes = held.map(t => { const p = fromNose(state, t); return { id: t.id, azimuth: p.azimuth, elevation: p.elevation, rangeNm: p.range / NM, friendly: friendly(t.id) }; }).filter(e => Math.abs(e.azimuth) <= SCAN_AZIMUTH);
      // One of ours is let go for it, such as an exercise target that has been dealt with.
      if ((!lockId || friendly(lockId)) && wanted && wanted !== offered && echoes.some(e => e.id === wanted)) { offered = wanted; take(wanted); follow(); }
    },
    /** Locks the next echo, strangers first and then left to right, and after the last one lets go. */
    next(): void {
      const order = [...echoes].sort((a, b) => +a.friendly - +b.friendly || a.azimuth - b.azimuth), at = order.findIndex(e => e.id === lockId);
      take(order[at + 1]?.id);
      if (lockId) follow(); else lock = undefined;
    },
    get lock() { return lock; },
    view: (): RadarView => ({ echoes, lock, sweep: Math.abs((now / SWEEP_SECONDS) % 2 - 1) * 2 - 1 }),
  };
}
export type InterceptRadar = ReturnType<typeof createInterceptRadar>;
