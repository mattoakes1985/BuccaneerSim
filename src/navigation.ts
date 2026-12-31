/**
 * The navigator's plot: waypoints, contacts as they were last reported, and the point being steered for.
 * Plain data and pure functions, so it can be saved, tested and shared with another crew seat later.
 * It is told positions; it never reads the simulation for where a contact really is.
 */
export interface Place { north: number; east: number }

/** A contact as someone described it. Bearing in degrees and range in NM, from the listener unless `from` is given. */
export interface ContactCall {
  id: string;
  name: string;
  friendly: boolean;
  /** Left out when the speaker only says what the contact is. */
  position?: { bearing: number; rangeNm: number; from?: Place };
  altitudeFt?: number;
  surface?: boolean;
  /** Seconds since the reporter last saw it. */
  age?: number;
  /** The way it was going, metres per second. */
  track?: Track;
}
export interface Track { northMps: number; eastMps: number }
export interface PlottedContact extends Place { id: string; name: string; friendly: boolean; time: number; altitudeFt?: number; surface?: boolean; track?: Track }
export interface Waypoint extends Place { id: string }
export interface NavigationState { waypoints: Waypoint[]; contacts: PlottedContact[]; selected?: string }

export interface ChartPoint extends Place { id: string; name: string; kind: "airfield" | "ship" | "target" | "waypoint" | "contact" }

export const NM = 1852;
/** Letters keep names short enough to say. Provisional limit. */
export const MAX_WAYPOINTS = 12;
/** A mark this old is no longer worth showing, seconds. Provisional. */
export const CONTACT_LIFE = 1800;
/** A contact is moved along the way it was going for this long after a report. After that nobody can say where it is. Provisional. */
export const CARRIED_SECONDS = 300;
/** Reaching a waypoint this closely moves on to the next, NM. Provisional. */
export const ARRIVED_NM = 0.5;

export const createNavigation = (): NavigationState => ({ waypoints: [], contacts: [] });

/** Adds a waypoint under the first free letter and steers for it. Undefined when all are used. */
export function addWaypoint(state: NavigationState, { north, east }: Place): Waypoint | undefined {
  const id = Array.from({ length: MAX_WAYPOINTS }, (_, i) => String.fromCharCode(65 + i)).find(letter => !state.waypoints.some(w => w.id === letter));
  if (!id) return undefined;
  const waypoint = { id, north, east };
  state.waypoints.push(waypoint);
  state.waypoints.sort((a, b) => a.id < b.id ? -1 : 1);
  state.selected = id;
  return waypoint;
}

export function removeWaypoint(state: NavigationState, id: string): void {
  state.waypoints = state.waypoints.filter(w => w.id !== id);
  if (state.selected === id) state.selected = undefined;
}

/** Lays off a bearing and distance. */
export function layOff(from: Place, bearing: number, rangeNm: number): Place {
  const angle = bearing * Math.PI / 180;
  return { north: from.north + Math.cos(angle) * rangeNm * NM, east: from.east + Math.sin(angle) * rangeNm * NM };
}

/** Marks a report on the plot. `own` is where the listener believes it is, which is what a bearing and range are laid off from. */
export function plotContact(state: NavigationState, call: ContactCall, own: Place, now: number): void {
  const old = state.contacts.find(c => c.id === call.id);
  if (!call.position) { if (old) { old.name = call.name; old.friendly = call.friendly; } return; }
  const { bearing, rangeNm, from = own } = call.position;
  const contact: PlottedContact = { id: call.id, name: call.name, friendly: call.friendly, time: now - (call.age ?? 0),
    ...layOff(from, bearing, rangeNm),
    ...(call.altitudeFt === undefined ? {} : { altitudeFt: call.altitudeFt }), ...(call.surface ? { surface: true } : {}), ...(call.track ? { track: call.track } : {}) };
  state.contacts = [...state.contacts.filter(c => c !== old), contact];
}

/** Where the navigator reckons a contact is by now, from its last report alone. */
export function reckoned<T extends PlottedContact>(contact: T, now: number): T {
  const { track, time, north, east } = contact, seconds = Math.min(CARRIED_SECONDS, Math.max(0, now - time));
  return track ? { ...contact, north: north + track.northMps * seconds, east: east + track.eastMps * seconds } : contact;
}

/** Everything that can be steered for: fixed places first, then waypoints, then reports that are still fresh enough. */
export function chartPoints(state: NavigationState, places: readonly ChartPoint[], now: number): ChartPoint[] {
  return [...places, ...state.waypoints.map(w => ({ ...w, name: w.id, kind: "waypoint" as const })),
    ...state.contacts.filter(c => now - c.time < CONTACT_LIFE).map(c => reckoned(c, now)).map(({ id, name, north, east }) => ({ id, name, north, east, kind: "contact" as const }))];
}

/** Steps through the points in order, ending with none, so one button is enough. */
export function selectNext(state: NavigationState, points: readonly ChartPoint[]): void {
  state.selected = points[points.findIndex(p => p.id === state.selected) + 1]?.id;
}

/** Moves on to the following waypoint once this one is reached. The last one stays selected. */
export function passWaypoint(state: NavigationState, own: Place): void {
  const index = state.waypoints.findIndex(w => w.id === state.selected), here = state.waypoints[index], next = state.waypoints[index + 1];
  if (here && next && Math.hypot(here.north - own.north, here.east - own.east) < ARRIVED_NM * NM) state.selected = next.id;
}

/** Course to steer in degrees, distance, and seconds to go at this speed over the ground. */
export function steer(own: Place, groundSpeedMps: number, to: Place): { bearing: number; rangeNm: number; seconds?: number } {
  const north = to.north - own.north, east = to.east - own.east, range = Math.hypot(north, east);
  return { bearing: (Math.atan2(east, north) * 180 / Math.PI + 360) % 360, rangeNm: range / NM,
    ...(groundSpeedMps > 20 ? { seconds: range / groundSpeedMps } : {}) };
}

export function timeText(seconds: number): string {
  const whole = Math.round(seconds), hours = Math.floor(whole / 3600);
  const rest = `${String(Math.floor(whole / 60) % 60).padStart(hours ? 2 : 1, "0")}:${String(whole % 60).padStart(2, "0")}`;
  return hours ? `${hours}:${rest}` : rest;
}
export const courseText = (degrees: number) => String(Math.round(degrees) % 360).padStart(3, "0") + "°";

const MAX_CONTACTS = 40;
/** Reads a saved plot. Anything unusable is left off, because a lost pencil mark is not worth losing a world for. */
export function readNavigation(value: unknown, now: number): NavigationState {
  const nav = createNavigation(), saved = (value && typeof value === "object" ? value : {}) as Partial<Record<keyof NavigationState, unknown>>;
  const list = (from: unknown) => (Array.isArray(from) ? from : []).filter((v): v is Record<string, unknown> => !!v && typeof v === "object");
  const placed = (v: Record<string, unknown>) => [v.north, v.east].every(n => typeof n === "number" && Math.abs(n) < 1e6);
  const going = (v: unknown): v is Track => !!v && typeof v === "object" && ["northMps", "eastMps"].every(k => Math.abs(Number((v as Record<string, unknown>)[k] ?? NaN)) < 1000);
  for (const w of list(saved.waypoints)) if (placed(w) && typeof w.id === "string" && /^[A-L]$/.test(w.id) && !nav.waypoints.some(o => o.id === w.id))
    nav.waypoints.push({ id: w.id, north: w.north as number, east: w.east as number });
  nav.waypoints.sort((a, b) => a.id < b.id ? -1 : 1);
  for (const c of list(saved.contacts).slice(0, MAX_CONTACTS)) if (placed(c) && typeof c.id === "string" && typeof c.name === "string" && typeof c.time === "number" && c.time <= now && now - c.time < CONTACT_LIFE)
    nav.contacts.push({ id: c.id, name: c.name.slice(0, 40), friendly: c.friendly === true, north: c.north as number, east: c.east as number, time: c.time,
      ...(typeof c.altitudeFt === "number" ? { altitudeFt: c.altitudeFt } : {}), ...(c.surface === true ? { surface: true } : {}), ...(going(c.track) ? { track: c.track } : {}) });
  if (typeof saved.selected === "string") nav.selected = saved.selected;
  return nav;
}
