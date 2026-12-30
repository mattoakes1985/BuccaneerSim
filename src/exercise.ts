/**
 * An exercise: the player is sent on a task as if it were real, and told only what a crew would be told.
 * There are three kinds. This file has what they share and the search for a hulk; the others are in rangeExercise.ts and redExercise.ts.
 * The hulk has orange bands, so nobody has to guess whether a bomb is for real once she has been seen.
 * It is flown in the lasting world, but nothing in it touches tension: its targets are never among the ships the theatre watches.
 * Taking up any other task sets the exercise aside with its clock stopped, and choosing it again carries on. Landing ends it.
 * Pure functions over plain data. Positions, times and limits are provisional game values.
 */
import type { ExerciseKind, ExerciseResult } from "./exerciseResults.ts";
import { HULK, isExerciseTarget, shipMotion } from "./fleet.ts";
import { fieldName, landingRunways, nearestFields } from "./landing.ts";
import type { Airfield } from "./airfieldGeometry.ts";
import { START_POINT, type Task } from "./missionChoices.ts";
import { timeText, type ChartPoint, type ContactCall, type Place } from "./navigation.ts";
import { createRange, rangeLines, rangeMark, rangeTasking, stepRange, type RangeWork } from "./rangeExercise.ts";
import { createRed, redLines, redMark, redTasking, stepRed, type RedWork } from "./redExercise.ts";
import { undamaged } from "./shipDamage.ts";
import { SIMULATION_STEP_SECONDS, type FlightState } from "./simulation.ts";
import { stepSurfaceShip, type SurfaceShip } from "./sovietCruiser.ts";
import { SIGHT_NM, type Stores } from "./stores.ts";
import { missDistance } from "./strikeMission.ts";

const NM = 1852, FT = 0.3048;
/** Open water clear of the tracks of the ships that are really there. Metres north and east of Lossiemouth. */
export const AREAS: readonly Place[] = [
  { north: 52_000, east: 10_000 }, { north: 40_000, east: -3_000 }, { north: 42_000, east: 14_000 },
  { north: 24_000, east: 46_000 }, { north: 33_000, east: -11_000 },
];
/** What goes differently from the tasking. The player is not told that anything will. */
const TWISTS = { ship: ["none", "moved", "diverted"], range: ["none", "foul", "second", "diverted"], red: ["none", "picket", "diverted"] } as const satisfies Record<ExerciseKind, readonly string[]>;
export type Twist = (typeof TWISTS)[ExerciseKind][number];
export const ATTACK_WITHIN = 900, LOW_FT = 500, LOW_SHARE = 0.8;
const SIGHT_SECONDS = 5, AREA_NM = 10, RUN_IN_NM = 2, SEARCH_SECONDS = 240, SEARCH_NM = 6;
/** A report leaves the plot after half an hour, so a slow crew is given another first. */
const STALE_SECONDS = 1500;

export interface Recovery { task: Task; name: string }
export interface Exercise {
  kind: ExerciseKind;
  phase: "find" | "attack" | "recover" | "done";
  twist: Twist;
  target: SurfaceShip;
  /** Where she was last reported, which is not quite where she is. */
  datum: Place;
  reportedAt: number;
  moved: boolean;
  home: Recovery;
  alternate: Recovery;
  flown: boolean;
  /** Seconds in the air on the exercise, and away from it on something else. */
  elapsed: number;
  away: number;
  /** Whether it is set aside at the moment, and how often it has been. */
  aside: boolean;
  breaks: number;
  insight: number;
  searched: number;
  /** Seconds spent running in, and how many of them were low. */
  runIn: number;
  low: number;
  bombs: number;
  firstBomb?: number;
  nearest: number;
  /** Ships passed close by that were not the target. */
  passed: string[];
  othersBefore: number;
  wrongHits: number;
  sinkRate?: number;
  /** What only this kind of exercise needs. */
  range?: RangeWork;
  red?: RedWork;
  debrief?: Debrief;
}
export interface Debrief { title: string; lines: { met?: boolean; text: string }[] }
/** Things for the crew panel and the map to do, in this order. */
export interface ExerciseEvent { plot?: ContactCall; assign?: Task; say?: string; debrief?: Debrief; result?: ExerciseResult }
export type Lines = Debrief["lines"];

/** The same seed always gives the same exercise. */
function randoms(seed: number) {
  let state = (seed ^ 0x9e3779b9) >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return next;
}
const away = (from: Place, nm: number, angle: number): Place =>
  ({ north: from.north + Math.cos(angle) * nm * NM, east: from.east + Math.sin(angle) * nm * NM });
const nmBetween = (a: Place, b: Place) => Math.hypot(a.north - b.north, a.east - b.east) / NM;
const fromBase = ({ north, east }: Place) =>
  `${String(Math.round((Math.atan2(east, north) * 180 / Math.PI + 360) % 360) % 360).padStart(3, "0")}° and ${Math.round(Math.hypot(north, east) / NM)} miles from Lossiemouth`;

const landAt = (field: Airfield): Recovery => ({ task: { kind: "land", runway: landingRunways(field)[0].id }, name: fieldName(field) });
const ARK: Recovery = { task: { kind: "ark" }, name: "Ark Royal" };

export function createExercise(seed: number, time: number, fields: readonly Airfield[], from: "shore" | "ship", stores: Stores, kind: ExerciseKind = "ship"): Exercise {
  const random = randoms(seed), at = AREAS[Math.floor(random() * AREAS.length)], twists = TWISTS[kind], twist: Twist = twists[Math.floor(random() * twists.length)];
  const track = { id: HULK, kind: "frigate", north0: at.north, east0: at.east, heading0: random() * 2 * Math.PI, speedMps: 0, radiusMetres: 1 } as const;
  const lossie = landAt(fields.find(f => f.id === "lossiemouth") ?? fields[0]), kinloss = landAt(fields.find(f => f.id === "kinloss") ?? fields[0]);
  const base: Exercise = {
    kind, phase: "find", twist, target: { ...track, trackTime: 0, motion: shipMotion(track, 0), ...undamaged() },
    // A report that will be corrected is wrong by more, towards the middle of the firth so that it is never ashore.
    datum: twist === "moved" ? away(at, 9, Math.atan2(20_000 - at.east, 32_000 - at.north)) : away(at, 3 + 2 * random(), 2 * Math.PI * random()),
    reportedAt: time, moved: false, home: from === "ship" ? ARK : lossie, alternate: from === "ship" ? lossie : kinloss,
    flown: false, elapsed: 0, away: 0, aside: false, breaks: 0, insight: 0, searched: 0, runIn: 0, low: 0, bombs: 0, nearest: Infinity,
    passed: [], othersBefore: hitsOnOthers(stores), wrongHits: 0,
  };
  return kind === "range" ? createRange(base, random, stores) : kind === "red" ? createRed(base, random, time, stores) : base;
}

const hitsOnOthers = (stores: Stores) => [...stores.ships, ...stores.others.filter(s => !isExerciseTarget(s.id))].reduce((sum, s) => sum + s.hits, 0);
export const goHome = (exercise: Exercise): Recovery => exercise.twist === "diverted" ? exercise.alternate : exercise.home;

/** What the player should be doing for the exercise now. Give it to `assign` to take the exercise up again. */
export function exerciseTask(exercise: Exercise): Task {
  return exercise.phase === "find" ? { kind: "contact", contact: exercise.kind === "red" ? START_POINT : HULK }
    : exercise.phase === "attack" ? { kind: "strike", ship: exercise.target.id } : goHome(exercise).task;
}
/** The player is on the exercise. Heading for somewhere to land counts, because every exercise ends that way. */
export const onExercise = ({ objective, contact, selected }: Pick<Stores, "objective" | "contact" | "selected">): boolean =>
  objective === "lossiemouth" || objective === "ark" || (objective === "contact" && (contact === HULK || contact === START_POINT)) || (objective === "target" && isExerciseTarget(selected));

const report = (datum: Place, age = 0): ContactCall =>
  ({ id: HULK, name: "Hostile ship", friendly: false, surface: true, age, position: { bearing: 0, rangeNm: 0, from: datum } });

/** Fixed places the exercise puts on the chart. */
export const exerciseMarks = (exercise: Exercise): ChartPoint[] => exercise.phase === "done" || exercise.phase === "recover" ? [] : [...rangeMark(exercise), ...redMark(exercise)];

/** The first tasking, for the start of the flight. */
export const tasking = (exercise: Exercise): ExerciseEvent => exercise.kind === "range" ? { say: rangeTasking() } : exercise.kind === "red" ? { say: redTasking() } : ({ plot: report(exercise.datum, 300),
  say: `Exercise. Hostile ship reported ${fromBase(exercise.datum)}. Find her and sink her within ${ATTACK_WITHIN / 60} minutes. Stay below ${LOW_FT} feet near her.` });

function freshReport(exercise: Exercise, time: number, errorNm: number, words: string): ExerciseEvent {
  // Off to one side, set by where she is, so that the same exercise always gives the same report.
  exercise.datum = away(exercise.target.motion, errorNm, exercise.target.motion.heading);
  exercise.reportedAt = time;
  exercise.searched = 0;
  return { plot: report(exercise.datum), say: `Exercise. ${words} She is now ${fromBase(exercise.datum)}.` };
}

/** Call after every flight step. */
export function stepExercise(exercise: Exercise, flight: FlightState, stores: Stores, fields: readonly Airfield[], seconds = SIMULATION_STEP_SECONDS): ExerciseEvent[] {
  if (exercise.phase === "done") return [];
  const { target: hulk, kind } = exercise, time = flight.simulationTime, events: ExerciseEvent[] = [];
  const own = { north: flight.positionNed.x, east: flight.positionNed.y }, range = nmBetween(own, hulk.motion);
  if (kind === "ship") stepSurfaceShip(hulk, seconds, time);
  if (kind === "ship") for (const impact of stores.impacts) {
    const miss = missDistance(hulk, impact.x, impact.y);
    // A bomb dropped far from her was meant for something else.
    if (miss > 3 * NM) continue;
    exercise.bombs++;
    exercise.nearest = Math.min(exercise.nearest, miss);
    exercise.firstBomb ??= exercise.elapsed;
  }

  if (flight.lost) return [finish(exercise, flight, stores, fields)];
  const aboard = flight.carrier?.phase === "stopped", inAir = !flight.onGround && !aboard && flight.carrier?.phase !== "arrest";
  if (inAir) {
    if (flight.heightAboveGroundMeters > 30) exercise.flown = true;
    exercise.sinkRate = -flight.verticalSpeedMps;
  } else if (exercise.flown && (aboard || (flight.onGround && Math.hypot(flight.velocityNed.x, flight.velocityNed.y) < 5 && flight.carrier?.phase !== "arrest")))
    return [finish(exercise, flight, stores, fields)];

  const aside = !onExercise(stores), others = hitsOnOthers(stores);
  if (aside && !exercise.aside) exercise.breaks++;
  exercise.aside = aside;
  // A real task needs real bombs. While the exercise is on, none can leave the aircraft near a friendly ship.
  stores.simulated = kind === "red" && !aside;
  // What is hit while away from the exercise belongs to whatever the player is doing then.
  if (!aside) exercise.wrongHits += others - exercise.othersBefore;
  exercise.othersBefore = others;
  if (exercise.range) events.push(...stepRange(exercise, exercise.range, flight, stores, inAir && !aside ? seconds : 0));
  if (!inAir) return events;
  if (aside) { exercise.away += seconds; return events; }
  exercise.elapsed += seconds;
  if (exercise.red) events.push(...stepRed(exercise, exercise.red, flight, stores, seconds));
  if (kind !== "ship") return events;

  if (exercise.phase !== "recover" && !hulk.hits && range < AREA_NM && range > RUN_IN_NM) {
    exercise.runIn += seconds;
    if (flight.heightAboveGroundMeters < LOW_FT * FT) exercise.low += seconds;
  }
  if (exercise.phase === "find") {
    exercise.insight = range <= SIGHT_NM ? exercise.insight + seconds : 0;
    for (const ship of stores.ships) if (!exercise.passed.includes(ship.id) && !isFinite(ship.sunkAt) && nmBetween(own, ship.motion) < SIGHT_NM) {
      exercise.passed.push(ship.id);
      events.push({ say: "No orange bands on that ship. She is not our target. Leave her alone." });
    }
    const toDatum = nmBetween(own, exercise.datum);
    if (toDatum < SEARCH_NM) exercise.searched += seconds;
    if (exercise.insight >= SIGHT_SECONDS) {
      exercise.phase = "attack";
      hulk.named = true;
      const { north, east } = hulk.motion;
      events.push({ plot: { ...report({ north, east }), name: "Exercise target" }, assign: exerciseTask(exercise), say: "Orange bands. That is the exercise target. Clear to attack." });
    } else if (exercise.twist === "moved" && !exercise.moved && toDatum < AREA_NM) {
      exercise.moved = true;
      events.push(freshReport(exercise, time, 2, "New report. The first position was wrong."));
    } else if (exercise.searched >= SEARCH_SECONDS || time - exercise.reportedAt > STALE_SECONDS)
      events.push(freshReport(exercise, time, 1, "New report."));
  } else if (exercise.phase === "attack" && !stores.next && !stores.bay.queued && !stores.rounds.some(r => r.bomb) && (isFinite(hulk.disabledAt) || !stores.remaining)) {
    events.push(headHome(exercise, isFinite(hulk.disabledAt) ? "Target stopped." : "No bombs left."));
  }
  return events;
}

/** The work is over and it is time to land. */
export function headHome(exercise: Exercise, result: string): ExerciseEvent {
  exercise.phase = "recover";
  const { task, name } = goHome(exercise);
  return { assign: task, say: `${result} ${exercise.twist === "diverted" ? `${exercise.home.name} is closed. Divert to ${name}.` : `Return to ${name}.`}` };
}

function landedAt(flight: FlightState, fields: readonly Airfield[]): string {
  if (flight.carrier?.phase === "stopped") return "Ark Royal";
  const { x: north, y: east } = flight.positionNed, [field] = nearestFields(fields, north, east), [e, n] = field.runways[0].centre;
  return Math.hypot(e - east, n - north) < 4000 ? fieldName(field) : "";
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
/** The search and attack on the hulk. */
function shipLines({ target: hulk, bombs, runIn, low, firstBomb, nearest }: Exercise): Lines {
  const stopped = isFinite(hulk.disabledAt), lines: Lines = [];
  lines.push({ met: stopped, text: !hulk.named && !bombs ? "The target was not found." : !bombs ? "The target was found but not attacked."
    : `${hulk.hits} of ${plural(bombs, "bomb")} hit. ${stopped ? "Target stopped." : hulk.hits ? "Target damaged; two hits stop her." : `Nearest was ${Math.round(nearest)} m from her middle.`}` });
  if (firstBomb !== undefined) lines.push({ met: firstBomb <= ATTACK_WITHIN, text: `First bomb after ${timeText(firstBomb)}. The limit was ${timeText(ATTACK_WITHIN)}.` });
  if (runIn > 10) lines.push({ met: low / runIn >= LOW_SHARE, text: `Below ${LOW_FT} ft for ${Math.round(100 * low / runIn)}% of the time near her. The aim was ${100 * LOW_SHARE}%.` });
  return lines;
}

function finish(exercise: Exercise, flight: FlightState, stores: Stores, fields: readonly Airfield[]): ExerciseEvent {
  const { wrongHits, elapsed } = exercise, recovering = exercise.phase === "recover", lines: Lines = [];
  exercise.phase = "done";
  stores.simulated = false;
  if (wrongHits) lines.push({ met: false, text: "You bombed a ship that was not the target." });
  const work = exercise.range ? rangeLines(exercise.range) : exercise.red ? redLines(exercise, exercise.red) : { lines: shipLines(exercise), figure: undefined };
  lines.push(...work.lines);
  if (flight.lost) lines.push({ met: false, text: "The aircraft was lost." });
  else {
    const place = landedAt(flight, fields), wanted = (recovering ? goHome(exercise) : exercise.home).name, wire = flight.carrier?.run?.wire;
    const how = place === "Ark Royal" ? wire ? `, wire ${wire}` : "" : exercise.sinkRate !== undefined ? `, touching down at ${Math.max(0, Math.round(exercise.sinkRate / FT * 60 / 10) * 10)} ft a minute` : "";
    lines.push({ met: place === wanted, text: `${place ? `Landed at ${place}` : "Landed away from an airfield"}${how}.${place === wanted ? "" : ` You were expected at ${wanted}.`}` });
    lines.push({ text: `Fuel left: ${Math.round(flight.fuelKg * 2.20462 / 100) * 100} lb. In the air on the exercise for ${timeText(elapsed)}.` });
  }
  if (exercise.breaks && exercise.away >= 1) lines.push({ text: `Set aside for ${timeText(exercise.away)} for another task. That does not count against you.` });
  const judged = lines.filter(l => l.met !== undefined), met = judged.filter(l => l.met).length;
  exercise.debrief = { title: `EXERCISE DEBRIEF · ${met} OF ${judged.length}`, lines };
  return { debrief: exercise.debrief, result: { kind: exercise.kind, time: flight.simulationTime, met, of: judged.length,
    ...(flight.lost ? { lost: true } : {}), ...(work.figure === undefined ? {} : { figure: work.figure }) } };
}

/** `record` is how the exercises before this one went. */
export const debriefText = ({ title, lines }: Debrief, record: readonly string[] = []): string =>
  [title, "", ...lines.map(({ met, text }) => `${met === undefined ? "" : met ? "✓ " : "✗ "}${text}`), ...(record.length ? ["", ...record] : [])].join("\n");
