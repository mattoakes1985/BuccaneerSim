/**
 * What one radar station can know. Each sweep it looks for true positions; everything else reads only its tracks.
 * A target must be inside instrumented range, above the lowest useful beam angle and not hidden by terrain.
 * Tracks need several hits, carry measurement error, are carried forward when hits stop, then drop.
 */
export interface RadarSpec {
  /** Antenna, metres. */
  site: { north: number; east: number; altitude: number };
  rangeNm: number;
  ceilingFt: number;
  sweepSeconds: number;
  /** Below this angle returns are lost in ground and sea clutter. Radians. */
  minElevation: number;
  /** Two aircraft closer than this appear as one. */
  beamWidth: number; rangeResolution: number;
  /** Largest error of a single plot. */
  rangeError: number; bearingError: number; heightError: number;
}
export interface RadarTarget { id: string; north: number; east: number; altitude: number }
export interface RadarTrack extends RadarTarget {
  /** Estimated from successive plots, metres per second. */
  northMps: number; eastMps: number;
  /** Time of the last sweep that saw it. */
  seenAt: number;
  /** False once several sweeps have missed it: the position is now a guess. */
  live: boolean;
  /** A ship, reported without a height. */
  surface?: boolean;
  /** The aircraft whose own radar holds it, which then reports it. Otherwise it is the ground station's. */
  by?: string;
}

export const CONFIRM_HITS = 3, STALE_MISSES = 3, DROP_MISSES = 10;
const NM = 1852, FEET = 0.3048;
/** Four-thirds earth, the usual allowance for refraction. */
const EARTH = 6_371_000 * 4 / 3;
const TERRAIN_STEP = 200;
const POSITION_GAIN = 0.7, VELOCITY_GAIN = 0.35;

type Site = RadarSpec["site"];
const elevation = (site: Site, range: number, altitude: number) => (altitude - range * range / (2 * EARTH) - site.altitude) / Math.max(1, range);

/** `ground` takes north, east and must not depend on which scenery has loaded. */
export function radarSees(spec: RadarSpec, target: Omit<RadarTarget, "id">, ground: (north: number, east: number) => number): boolean {
  const { site } = spec, dn = target.north - site.north, de = target.east - site.east, range = Math.hypot(dn, de);
  const angle = elevation(site, range, target.altitude);
  if (range > spec.rangeNm * NM || target.altitude > spec.ceilingFt * FEET || angle < spec.minElevation) return false;
  for (let s = TERRAIN_STEP; s < range; s += TERRAIN_STEP)
    if (elevation(site, s, ground(site.north + dn * s / range, site.east + de * s / range)) > angle) return false;
  return true;
}

/** Repeatable error between -1 and 1, so a flight replays identically. */
function jitter(id: string, sweep: number, axis: number): number {
  let h = 2166136261 ^ sweep * 3 + axis;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  h = Math.imul(h ^ h >>> 15, 0x2c1b3c6d);
  h = Math.imul(h ^ h >>> 12, 0x297a2d39);
  return ((h ^ h >>> 15) >>> 0) / 2 ** 31 - 1;
}

/** `carrier` gives the antenna's position at each sweep when an aircraft carries it. */
export function createRadarSensor(spec: RadarSpec, ground: (north: number, east: number) => number, carrier?: () => Site) {
  const held = new Map<string, RadarTrack & { hits: number; misses: number }>();
  let { site } = spec;
  let sweep = 0, sweptAt = -Infinity;

  const polar = (t: RadarTarget) => ({ range: Math.hypot(t.north - site.north, t.east - site.east), bearing: Math.atan2(t.east - site.east, t.north - site.north) });
  const merged = (a: RadarTarget, b: RadarTarget) => {
    const p = polar(a), q = polar(b), angle = Math.abs(p.bearing - q.bearing);
    return Math.abs(p.range - q.range) < spec.rangeResolution && Math.min(angle, 2 * Math.PI - angle) < spec.beamWidth;
  };
  function plot(target: RadarTarget): RadarTarget {
    const { range, bearing } = polar(target);
    const r = range + spec.rangeError * jitter(target.id, sweep, 0), b = bearing + spec.bearingError * jitter(target.id, sweep, 1);
    return { id: target.id, north: site.north + r * Math.cos(b), east: site.east + r * Math.sin(b), altitude: target.altitude + spec.heightError * jitter(target.id, sweep, 2) };
  }

  return {
    /** Call every simulation tick. Truth is read once per sweep; where targets merge, the first one listed is kept. */
    observe(time: number, read: () => readonly RadarTarget[]): void {
      if (time - sweptAt < spec.sweepSeconds) return;
      const seconds = sweep ? time - sweptAt : 0;
      sweptAt = time;
      if (carrier) site = carrier();
      sweep++;
      const plots: RadarTarget[] = [], hidden = new Set<string>();
      for (const target of read()) {
        if (!radarSees({ ...spec, site }, target, ground)) continue;
        if (plots.some(other => merged(other, target))) hidden.add(target.id);
        else plots.push(target);
      }
      for (const [id, t] of held) {
        t.north += t.northMps * seconds;
        t.east += t.eastMps * seconds;
        t.misses++;
        t.live &&= t.misses < STALE_MISSES;
        if (hidden.has(id) || t.misses >= (t.hits < CONFIRM_HITS ? 2 : DROP_MISSES)) held.delete(id);
      }
      for (const target of plots) {
        const p = plot(target), t = held.get(target.id);
        if (!t) { held.set(p.id, { ...p, northMps: 0, eastMps: 0, seenAt: time, live: false, hits: 1, misses: 0 }); continue; }
        const second = t.hits === 1, n = p.north - t.north, e = p.east - t.east;
        t.north += n * (second ? 1 : POSITION_GAIN);
        t.east += e * (second ? 1 : POSITION_GAIN);
        t.altitude += (p.altitude - t.altitude) * POSITION_GAIN;
        t.northMps += n / seconds * (second ? 1 : VELOCITY_GAIN);
        t.eastMps += e / seconds * (second ? 1 : VELOCITY_GAIN);
        t.hits++;
        t.misses = 0;
        t.seenAt = time;
        t.live = t.hits >= CONFIRM_HITS;
      }
    },
    /** Confirmed tracks, carried forward to `time`. */
    tracks: (time: number): RadarTrack[] => [...held.values()].filter(t => t.hits >= CONFIRM_HITS).map(({ hits: _h, misses: _m, ...t }) =>
      ({ ...t, north: t.north + t.northMps * (time - sweptAt), east: t.east + t.eastMps * (time - sweptAt) })),
  };
}
