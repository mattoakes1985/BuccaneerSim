/**
 * The Buccaneer's own radar, worked from the back seat: a beam swept across the nose that paints land and ships and names nothing.
 * The sea hides what is over the horizon, so flying low shortens its reach. Pure functions over plain data; ranges and errors are provisional game values.
 */
const NM = 1852, DEG = Math.PI / 180, EARTH = 6_371_000 * 4 / 3;
export const RADAR_RANGES = [10, 20, 40] as const;
/** Each side of the nose. */
export const SWEEP_ANGLE = 65 * DEG;
export const COLUMNS = 66, CELLS = 60;
const SWEEP_SECONDS = 3, COLUMN = 2 * SWEEP_ANGLE / COLUMNS;
/** Lower than this is sea to the radar, metres. */
const LAND = 4, BLIND = 400;

export interface RadarShip { id: string; north: number; east: number; /** Height of the part that shows best, metres. */ height: number }
export interface SeaEcho { id: string; /** From the nose, radians. */ azimuth: number; rangeNm: number; large: boolean }
export interface RadarSite { north: number; east: number; altitude: number; heading: number }
export interface SeaPicture { land: readonly Uint8Array[]; echoes: readonly SeaEcho[]; /** Where the beam is, from -1 at the left edge to 1. */ sweep: number; rangeNm: number }

type Ground = (north: number, east: number) => number;
const angleTo = (site: RadarSite, range: number, height: number) => (height - range * range / (2 * EARTH) - site.altitude) / Math.max(1, range);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Looks along one bearing: which cells of land show, and how high something must stand at each range to be seen over what is nearer. */
function look(site: RadarSite, bearing: number, cell: number, ground: Ground) {
  const land = new Uint8Array(CELLS), hidden = new Float64Array(CELLS), n = Math.cos(bearing), e = Math.sin(bearing);
  let steepest = -Infinity;
  for (let i = 0; i < CELLS; i++) {
    const range = (i + 0.5) * cell, height = Math.max(0, ground(site.north + n * range, site.east + e * range)), angle = angleTo(site, range, height);
    hidden[i] = steepest;
    if (height > LAND && angle >= steepest) land[i] = 1;
    steepest = Math.max(steepest, angle);
  }
  return { land, hidden };
}

export function createSurfaceRadar(ground: Ground) {
  let rangeNm: number = 20, column = 0, step = 1, owed = 0;
  let land = Array.from({ length: COLUMNS }, () => new Uint8Array(CELLS)), echoes: (SeaEcho & { column: number })[] = [];
  const clear = () => { land = land.map(() => new Uint8Array(CELLS)); echoes = []; };
  function paint(site: RadarSite, ships: readonly RadarShip[]): void {
    const azimuth = -SWEEP_ANGLE + (column + 0.5) * COLUMN, cell = rangeNm * NM / CELLS, seen = look(site, site.heading + azimuth, cell, ground);
    land[column] = seen.land;
    // What the beam does not find again is gone.
    echoes = echoes.filter(e => e.column !== column);
    for (const ship of ships) {
      const north = ship.north - site.north, east = ship.east - site.east, range = Math.hypot(north, east), at = wrap(Math.atan2(east, north) - site.heading);
      const index = Math.floor(range / cell);
      if (range < BLIND || index >= CELLS || Math.abs(at - azimuth) > COLUMN / 2) continue;
      echoes = echoes.filter(e => e.id !== ship.id);
      if (angleTo(site, range, ship.height) >= seen.hidden[index]) echoes.push({ id: ship.id, azimuth: at, rangeNm: range / NM, large: ship.height > 30, column });
    }
  }
  return {
    /** Moves the beam on. Nothing is painted on the ground. */
    step(site: RadarSite, ships: readonly RadarShip[], seconds: number, onGround = false): void {
      if (onGround) { clear(); return; }
      owed = Math.min(COLUMNS, owed + seconds * COLUMNS / SWEEP_SECONDS);
      for (; owed >= 1; owed--) {
        paint(site, ships);
        if (column + step < 0 || column + step >= COLUMNS) step = -step; else column += step;
      }
    },
    /** The next range scale, and back to the shortest after the longest. */
    nextRange(): void { rangeNm = RADAR_RANGES[(RADAR_RANGES.indexOf(rangeNm as 20) + 1) % RADAR_RANGES.length]; clear(); },
    view: (): SeaPicture => ({ land, echoes, rangeNm, sweep: (column + 0.5) / COLUMNS * 2 - 1 }),
  };
}
export type SurfaceRadar = ReturnType<typeof createSurfaceRadar>;

/** The echo a finger or pointer means: the nearest within reach, all in the screen's own units. */
export function echoAt(echoes: readonly SeaEcho[], place: (echo: SeaEcho) => { x: number; y: number }, x: number, y: number, reach: number): SeaEcho | undefined {
  return echoes.map(echo => { const p = place(echo); return { echo, away: Math.hypot(p.x - x, p.y - y) }; }).filter(o => o.away <= reach).sort((a, b) => a.away - b.away)[0]?.echo;
}
