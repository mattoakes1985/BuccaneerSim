/**
 * Bombing practice on Tain range: one bomb on each pass, with the range controller watching.
 * The range is on the open ground of Morrich More. Where the marks stand on it, and every limit, are provisional game values.
 */
import { headHome, type Exercise, type ExerciseEvent, type Lines } from "./exercise.ts";
import { RANGE_TARGET } from "./fleet.ts";
import { NM, timeText, type ChartPoint, type Place } from "./navigation.ts";
import { undamaged } from "./shipDamage.ts";
import type { FlightState } from "./simulation.ts";
import type { Stores } from "./stores.ts";

/** Two marks on the range, in metres north and east of Lossiemouth. */
export const RANGE_MARKS: readonly [Place, Place] = [{ north: 15_200, east: -36_850 }, { north: 14_200, east: -35_350 }];
export const RANGE_BOMBS = 4, AIM_METRES = { steady: 100, usual: 80, hard: 60 }, RANGE_SECONDS = 900;
/** A bomb this soon after another was dropped on the same pass. */
const SAME_PASS = 15;
const WILD_METRES = 1000, FOUL_NM = 4, FOUL_SECONDS = 60;

interface Drop { mark: Place; /** Heading at release, for telling long from short. */ heading: number; counted: boolean; foul: boolean; miss?: number; where?: string }
export interface RangeWork {
  mark: Place;
  allowed: number;
  drops: Drop[];
  loaded: number;
  /** Time on the exercise when the last bomb went, and when the range was last fouled and cleared. */
  lastAt: number;
  foulAt: number;
  clearAt: number;
  /** The pass, counted by bombs dropped, on which something changes. */
  changeAfter: number;
  closed: boolean;
}

export function createRange(base: Exercise, random: () => number, stores: Stores): Exercise {
  const mark = RANGE_MARKS[0];
  return { ...base, phase: "attack",
    target: { ...base.target, id: RANGE_TARGET, north0: mark.north, east0: mark.east, motion: { north: mark.north, east: mark.east, heading: 0, northMps: 0, eastMps: 0 }, named: true },
    range: { mark, allowed: Math.min(RANGE_BOMBS, stores.remaining), drops: [], loaded: stores.remaining, lastAt: -Infinity, foulAt: Infinity, clearAt: Infinity, changeAfter: random() < 0.5 ? 1 : 2, closed: false } };
}
export const rangeTasking = ({ terms }: Exercise) => `Tain range is yours for ${RANGE_SECONDS / 60} minutes. ${RANGE_BOMBS} bombs, one on each pass, within ${AIM_METRES[terms.standard]} metres on average. Drop from above 600 feet, clear of your own blast. Do as the range controller says.`;
export const rangeTodo = ({ elapsed }: Exercise, range: RangeWork) => elapsed >= range.foulAt && elapsed < range.clearAt ? "RANGE FOUL · DO NOT DROP"
  : `BOMB THE MARK, ONE EACH PASS · ${range.drops.filter(d => d.counted).length} OF ${range.allowed} DONE`;
export const rangeMark = ({ range }: Exercise): ChartPoint[] => range ? [{ id: RANGE_TARGET, name: "Tain range", kind: "target", ...range.mark }] : [];

function moveMark(exercise: Exercise, range: RangeWork, mark: Place) {
  range.mark = mark;
  Object.assign(exercise.target, { north0: mark.north, east0: mark.east, motion: { ...exercise.target.motion, ...mark } });
}

/** `seconds` is nothing while the exercise is set aside, but bombs already falling still land. */
export function stepRange(exercise: Exercise, range: RangeWork, flight: FlightState, stores: Stores, seconds: number): ExerciseEvent[] {
  const events: ExerciseEvent[] = [], now = exercise.elapsed, { target } = exercise, own = flight.positionNed;
  for (const { x, y } of stores.impacts) {
    const drop = range.drops.find(d => d.miss === undefined);
    if (!drop) continue;
    const north = x - drop.mark.north, east = y - drop.mark.east, miss = Math.hypot(north, east);
    const hour = ((Math.round((Math.atan2(east, north) - drop.heading) / (Math.PI / 6)) % 12) + 12) % 12 || 12;
    drop.miss = miss;
    drop.where = miss < 10 ? "on the mark" : `${Math.round(miss)} m at ${hour} o'clock`;
    if (drop.counted) events.push({ say: `Tain. ${miss < 10 ? "On the mark" : `${Math.round(miss)} metres, ${hour} o'clock`}.` });
  }
  // The mark is not a ship: nothing stops or sinks it.
  if (target.hits) Object.assign(target, undamaged());
  const gone = Math.max(0, range.loaded - stores.remaining);
  range.loaded = stores.remaining;
  if (exercise.phase !== "attack") return events;
  if (!seconds) return events;
  const foul = now >= range.foulAt && now < range.clearAt;
  for (let i = 0; i < gone; i++) {
    range.drops.push({ mark: range.mark, heading: flight.headingRadians, counted: now - range.lastAt > SAME_PASS && !foul, foul });
    range.lastAt = now;
  }
  const falling = range.drops.some(d => d.miss === undefined), counted = range.drops.filter(d => d.counted).length;
  const north = range.mark.north - own.x, east = range.mark.east - own.y, distance = Math.hypot(north, east);
  if (exercise.twist === "foul" && range.foulAt === Infinity && counted >= range.changeAfter && now - range.lastAt > SAME_PASS && distance < FOUL_NM * NM && distance > 1.5 * NM
    && Math.cos(Math.atan2(east, north) - flight.headingRadians) > 0.9) {
    range.foulAt = now;
    range.clearAt = now + FOUL_SECONDS;
    events.push({ say: "Tain. Stop, stop, stop. Range is foul. Do not drop. Go round." });
  } else if (range.clearAt !== Infinity && now >= range.clearAt && now - seconds < range.clearAt) events.push({ say: "Tain. Range is clear. Carry on." });
  if (exercise.twist === "second" && range.mark === RANGE_MARKS[0] && counted >= range.changeAfter && !falling) {
    moveMark(exercise, range, RANGE_MARKS[1]);
    events.push({ say: "Tain. Change of target. Your bombs now go on the second mark, one mile south-east of the first." });
  }
  if (falling || stores.next || stores.bay.queued) return events;
  if (now >= RANGE_SECONDS) {
    range.closed = true;
    events.push(headHome(exercise, "Tain range is closed to you.", false));
  } else if (counted >= range.allowed || !stores.remaining) events.push(headHome(exercise, counted >= range.allowed ? "Range work complete." : "No bombs left.", counted >= range.allowed));
  return events;
}

export function rangeLines({ terms }: Exercise, range: RangeWork): { lines: Lines; figure?: number } {
  const aim = AIM_METRES[terms.standard], scored = range.drops.filter(d => d.counted && d.miss !== undefined), lines: Lines = [];
  const average = scored.length ? scored.reduce((sum, d) => sum + d.miss!, 0) / scored.length : undefined;
  lines.push({ met: scored.length >= RANGE_BOMBS, text: `${scored.length} of ${RANGE_BOMBS} bombs scored on the range.${range.closed ? ` Your ${timeText(RANGE_SECONDS)} ran out.` : ""}` });
  if (average !== undefined) lines.push({ met: average <= aim, text: `Average miss ${Math.round(average)} m. The aim was ${aim} m.` }, { text: `Bombs: ${scored.map(d => d.where).join("; ")}.` });
  if (range.foulAt !== Infinity) lines.push(range.drops.some(d => d.foul) ? { met: false, text: "You dropped while a fishing boat was in the danger area." }
    : { met: true, text: "A fishing boat strayed into the danger area, and you held your bombs." });
  if (range.mark === RANGE_MARKS[1]) lines.push({ text: "The change of target was planned, to see how quickly you could set up again." });
  const extra = range.drops.filter(d => !d.counted && !d.foul).length, wild = range.drops.filter(d => (d.miss ?? 0) > WILD_METRES).length;
  if (extra) lines.push({ met: false, text: "More than one bomb on a pass. Only the first counted." });
  if (wild) lines.push({ met: false, text: `${wild === 1 ? "A bomb" : `${wild} bombs`} fell more than ${WILD_METRES} m from the mark.` });
  // A short card says nothing about aim, so only a full one is kept as a figure to beat.
  return { lines, ...(scored.length >= RANGE_BOMBS ? { figure: average } : {}) };
}
