/**
 * Practice interceptions, the Phantom's exercise: friendly Buccaneers play an air raid, one after another, and the player has to stop each
 * before it reaches what it is after. Shots are simulated and judged on range, lock and position. The trigger is a practice one for
 * as long as the exercise is on (fighter.ts), so no missile can leave the aircraft, whatever it is pointed at.
 * The raiders are only in the exercise. The theatre, its radar and the save know nothing of them, so they cannot cause a real scramble.
 * Speeds, distances and times are provisional game values.
 */
import { definitionOf } from "./aircraftRegistry.ts";
import type { AutonomousAircraft } from "./autonomousAircraft.ts";
import { carrierPose } from "./carrier.ts";
import { headHome, stageOver, type Exercise, type ExerciseEvent, type Lines } from "./exercise.ts";
import type { Fighter, PracticeShot } from "./fighter.ts";
import { isRaider, RAID_STATION, raiderId } from "./missionChoices.ts";
import { NM, type ChartPoint, type Place } from "./navigation.ts";
import type { FlightState } from "./simulation.ts";
import type { Stores } from "./stores.ts";
import type { TaskStatus } from "./taskStatus.ts";

const GOALS = { ark: "Ark Royal", base: "Lossiemouth" } as const;
export const RAIDERS = { steady: 2, usual: 3, hard: 3 };
/** How likely it is to be for Sidewinders alone, which means getting behind each raider. They then fly slower, to leave the time for it. */
const CLOSE_WORK = { steady: 0, usual: 0.35, hard: 0.5 }, CLOSE_WORK_SPEED = 0.85;
const SPEED = { steady: 205, usual: 230, hard: 250 };
/** How far out a raider starts, how near it has to come, and where the player waits. They come from seaward. */
const START_NM = 34, FROM_PLAYER_NM = 22, THROUGH_NM = 5, STATION_NM = 10, SEAWARD = Math.PI / 4, SPREAD = 0.7;
const FIRST_SECONDS = 25, NEXT_SECONDS = 20, REPORT_SECONDS = 15;
const HEIGHTS = [2500, 4500, 6500], LOW = 150, GOES_LOW_NM = 32, SEEN_ABOVE = 300;
/** A raider that means to get away turns hard once a radar has held it this near, this many times. */
const BREAK_NM = 10, BREAK_SECONDS = 18, BREAK_TURN = 80 * Math.PI / 180, BREAKS = 2, BREAK_REST = 25;
/** Fuel left when the player is sent home. */
const LEAST_FUEL = 0.25;
/** One going home is forgotten once it is out of sight. */
const OUT_OF_SIGHT = 17_000, HOME_NM = 60;
/** This share of the shots has to be right for each part of the score. */
const GOOD_SHARE = 0.75;

export interface Raider {
  id: string; name: string; state: AutonomousAircraft;
  /** Still in the raid. One that has been shot, or has got through, is an ordinary friendly aircraft on its way home. */
  hostile: boolean;
  evades: boolean; low: boolean; height: number;
  startedAt: number; reportedAt: number;
  breaks: number; breaking: number; rest: number; /** Heading held while breaking. */ away: number;
}
export interface RaidWork {
  goal: keyof typeof GOALS;
  at: Place;
  station: Place;
  speed: number;
  /** Only Sidewinders may be used. */
  sidewinders: boolean;
  /** One for each raider: where it comes from, and what it does about it. */
  plan: { from: number; side: 1 | -1; height: number; evades: boolean; low: boolean }[];
  /** Raiders dealt with, one way or the other. */
  done: number;
  /** Seconds to the next. */
  wait: number;
  raiders: Raider[];
  sent: number;
  active?: string;
  /** Seconds each took to stop, and how far out it was. */
  stopped: { seconds: number; nm: number }[];
  shots: PracticeShot[];
  /** Practice shots at aircraft that were not raiders. */
  wrong: number;
  /** Shots already looked at. */
  judged: number;
  /** For the mission line. */
  cue: string;
  away?: PracticeShot["kind"];
}

const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));
const clamp = (x: number, limit: number) => Math.max(-limit, Math.min(limit, x));
const nmBetween = (a: Place, b: Place) => Math.hypot(a.north - b.north, a.east - b.east) / NM;
const out = (from: Place, nm: number, angle: number): Place => ({ north: from.north + Math.cos(angle) * nm * NM, east: from.east + Math.sin(angle) * nm * NM });
const goalAt = (goal: RaidWork["goal"], time: number): Place => { if (goal === "base") return { north: 0, east: 0 }; const { north, east } = carrierPose(time); return { north, east }; };

export function createRaid(base: Exercise, random: () => number, time: number, stores: Stores): Exercise {
  const { near, standard } = base.terms, goal = near ? "base" : "ark", total = RAIDERS[standard], at = goalAt(goal, time);
  // Whatever is different comes after the first, when the player has seen how they usually fly.
  const plan = Array.from({ length: total }, (_, i) => ({ height: base.twist === "low" && i === total - 1 ? HEIGHTS[0] : HEIGHTS[Math.floor(random() * HEIGHTS.length)], from: SEAWARD + (random() * 2 - 1) * SPREAD, side: random() < 0.5 ? 1 as const : -1 as const,
    evades: base.twist === "evades" && i > 0, low: base.twist === "low" && i === total - 1 }));
  const sidewinders = random() < CLOSE_WORK[standard];
  stores.simulated = stores.raid = true;
  return { ...base, raid: { goal, at, station: out(at, STATION_NM, SEAWARD), speed: SPEED[standard] * (sidewinders ? CLOSE_WORK_SPEED : 1), sidewinders, plan, done: 0, wait: FIRST_SECONDS, raiders: [], sent: 0, stopped: [], shots: [], wrong: 0, judged: 0, cue: "" } };
}
export const raidTasking = ({ goal, sidewinders }: RaidWork) => `An air raid on ${GOALS[goal]} is expected from the north-east. Go to your station, and stop each raider before it gets there. ${sidewinders ? "Sidewinders only, so get behind them. " : ""}Your shots are simulated. No missile will leave the aircraft.`;
export const raidMark = ({ raid, phase }: Exercise): ChartPoint[] => raid && phase === "find" ? [{ id: RAID_STATION, name: "Your station", kind: "target", ...raid.station }] : [];
/** Shown as a stranger on the player's radar, and fair game for a practice shot. */
export const hostileRaider = (raid: RaidWork | undefined, id: string): boolean => !!raid?.raiders.some(r => r.id === id && r.hostile);

export function raidStatus(raid: RaidWork): TaskStatus {
  const raider = raid.raiders.find(r => r.id === raid.active), goal = GOALS[raid.goal].toUpperCase();
  if (!raider) return { state: "open", todo: "GO TO YOUR STATION AND WAIT FOR A RAIDER", next: "SHOTS ARE SIMULATED", mark: { id: RAID_STATION, label: "STATION", rangeNm: 8 } };
  const mark = { id: raider.id, label: "STOP IT" };
  if (raid.away) return { state: "counting", todo: raid.away === "sparrow" ? "SIMULATED SPARROW AWAY · HOLD THE LOCK" : "SIMULATED SIDEWINDER AWAY", mark };
  return { state: raid.cue === "IN RANGE" ? "counting" : "open", todo: `STOP ${raider.name.toUpperCase()}${raid.cue ? ` · ${raid.cue}` : ""}`, next: `BEFORE IT REACHES ${goal} · SHOTS ARE SIMULATED`, mark };
}

function launch(raid: RaidWork, time: number, own: Place): Raider {
  const { from, evades, low, height } = raid.plan[raid.done], n = ++raid.sent;
  // Farther out if the player has gone to meet them, so that there is always something to find.
  let nm = START_NM;
  while (nm < HOME_NM && nmBetween(out(raid.at, nm, from), own) < FROM_PLAYER_NM) nm += 2;
  const { north, east } = out(raid.at, nm, from);
  const raider: Raider = { id: raiderId(n), name: `Raider ${n}`, hostile: true, evades, low, height, startedAt: time, reportedAt: -Infinity, breaks: 0, breaking: 0, rest: 0, away: 0,
    state: { aircraftId: "buccaneer-s2", north, east, altitude: height, heading: wrap(from + Math.PI), speed: raid.speed, bank: 0, pitch: 0, gear: 0, route: [], waypoint: 0 } };
  raid.raiders.push(raider);
  raid.active = raider.id;
  return raider;
}

/** Moves every raider, whether or not the exercise is going on. */
export function flyRaiders(raid: RaidWork, flight: FlightState, seconds: number): void {
  raid.at = goalAt(raid.goal, flight.simulationTime);
  raid.station = out(raid.at, STATION_NM, SEAWARD);
  for (const r of raid.raiders) {
    const s = r.state, range = nmBetween(s, raid.at), evading = r.hostile && r.breaking > 0;
    r.breaking = Math.max(0, r.breaking - seconds);
    r.rest = Math.max(0, r.rest - seconds);
    const wanted = !r.hostile ? SEAWARD : evading ? r.away : Math.atan2(raid.at.east - s.east, raid.at.north - s.north);
    const bank = clamp(2 * wrap(wanted - s.heading), evading ? 1.05 : 0.7);
    s.bank! += clamp(bank - s.bank!, 1.2 * seconds);
    s.heading = wrap(s.heading + 9.81 * Math.tan(s.bank!) / s.speed * seconds);
    const height = r.hostile && r.low && range < GOES_LOW_NM ? LOW : r.height, climb = clamp((height - s.altitude) * 0.15, 60);
    s.pitch! += clamp(climb / s.speed - s.pitch!, 0.15 * seconds);
    s.altitude += s.pitch! * s.speed * seconds;
    s.north += Math.cos(s.heading) * s.speed * seconds;
    s.east += Math.sin(s.heading) * s.speed * seconds;
  }
  const own = { north: flight.positionNed.x, east: flight.positionNed.y };
  raid.raiders = raid.raiders.filter(r => r.hostile || (nmBetween(r.state, own) * NM < OUT_OF_SIGHT && nmBetween(r.state, raid.at) < HOME_NM));
}

const digits = (degrees: number) => String(Math.round((degrees * 180 / Math.PI + 360) % 360) % 360).padStart(3, "0");
function whyMissed({ range, placed, lockLost, kind }: PracticeShot): string {
  if (range === "far") return "Too far out.";
  if (range === "close") return "Too close.";
  if (!placed) return kind === "sidewinder" ? "A Sidewinder has to go from behind it." : "It was too far off your nose.";
  return lockLost ? "The radar lost it before the missile got there." : "The missile could not turn tightly enough.";
}

/** `seconds` is nothing while the player is on the ground or doing something else. */
export function stepRaid(exercise: Exercise, raid: RaidWork, flight: FlightState, arms: Fighter | undefined, seconds: number): ExerciseEvent[] {
  if (exercise.phase !== "find") return [];
  const events: ExerciseEvent[] = [], time = flight.simulationTime, own = { north: flight.positionNed.x, east: flight.positionNed.y };
  const active = () => raid.raiders.find(r => r.id === raid.active);
  /** It is no longer the player's to stop. Without `counts`, another comes in its place. */
  const over = (raider: Raider, counts = true) => {
    raider.hostile = false;
    raid.active = undefined;
    raid.wait = NEXT_SECONDS;
    if (counts) raid.done++;
    events.push({ rub: raider.id });
    // Between raiders the way to steer is back to the station.
    if (seconds && raid.done < raid.plan.length) events.push({ assign: { kind: "contact", contact: RAID_STATION } });
  };
  // Shots are judged in the order they were fired, each when the missile would have arrived.
  const shots = arms?.shots ?? [];
  for (; raid.judged < shots.length && shots[raid.judged].result; raid.judged++) {
    const shot = shots[raid.judged], raider = active();
    if (!isRaider(shot.target)) {
      raid.wrong++;
      events.push({ say: "Exercise. That was not a raider. Leave it alone." });
      continue;
    }
    raid.shots.push(shot);
    if (!raider || raider.id !== shot.target) continue;
    if (shot.result === "miss") { events.push({ say: `Exercise. No hit. ${whyMissed(shot)}` }); continue; }
    raid.stopped.push({ seconds: time - raider.startedAt, nm: nmBetween(raider.state, raid.at) });
    over(raider);
    stageOver(exercise, `${raider.name} stopped`);
    events.push({ say: `Exercise. Good shot. ${raider.name} is out and going home.` });
  }
  if (!seconds) {
    const raider = active();
    if (raider) over(raider, false);
    return events;
  }
  raid.cue = arms?.cue(flight) ?? "";
  raid.away = shots.slice(raid.judged).filter(s => s.target === raid.active && !s.result).at(-1)?.kind;
  const raider = active();
  if (raider) {
    const { state } = raider, lock = arms?.radar.lock;
    if (nmBetween(state, raid.at) <= THROUGH_NM) {
      over(raider);
      stageOver(exercise, `${raider.name} got through`, false);
      events.push({ say: `Exercise. ${raider.name} got through to ${GOALS[raid.goal]}.` });
    } else {
      if (raider.evades && raider.breaks < BREAKS && !raider.rest && lock?.id === raider.id && lock.rangeNm < BREAK_NM) {
        raider.breaks++;
        raider.breaking = BREAK_SECONDS;
        raider.rest = BREAK_SECONDS + BREAK_REST;
        raider.away = wrap(state.heading + raid.plan[raid.done].side * (raider.breaks % 2 ? 1 : -1) * BREAK_TURN);
      }
      if (time - raider.reportedAt >= REPORT_SECONDS && state.altitude > SEEN_ABOVE) {
        raider.reportedAt = time;
        events.push({ plot: { id: raider.id, name: raider.name, friendly: false, altitudeFt: Math.round(state.altitude / 0.3048 / 500) * 500, position: { bearing: 0, rangeNm: 0, from: { north: state.north, east: state.east } } } });
      } else if (raider.low && state.altitude <= SEEN_ABOVE && raider.reportedAt < Infinity) {
        raider.reportedAt = Infinity;
        events.push({ say: `Exercise. ${raider.name} has gone low and we have lost it. Find it with your own radar.` });
      }
    }
  } else if (raid.done < raid.plan.length && flight.fuelKg >= LEAST_FUEL * definitionOf(flight).FUEL_CAPACITY_KG) {
    raid.wait -= seconds;
    if (raid.wait <= 0) {
      const { id, name, state } = launch(raid, time, own), bearing = Math.atan2(state.east - own.east, state.north - own.north);
      const plot = { id, name, friendly: false, altitudeFt: Math.round(state.altitude / 0.3048 / 500) * 500, position: { bearing: 0, rangeNm: 0, from: { north: state.north, east: state.east } } };
      active()!.reportedAt = time;
      events.push({ plot, assign: { kind: "contact", contact: id }, say: `Exercise. ${name}, ${digits(bearing)}°, ${Math.round(nmBetween(state, own))} miles, ${Math.round(state.altitude / 0.3048 / 1000)} thousand feet, heading for ${GOALS[raid.goal]}. Stop it.` });
      return events;
    }
  }
  if (raid.active) return events;
  if (raid.done >= raid.plan.length) events.push(headHome(exercise, raid.stopped.length === raid.plan.length ? "All raiders stopped." : "The raid is over.", raid.stopped.length === raid.plan.length));
  else if (flight.fuelKg < LEAST_FUEL * definitionOf(flight).FUEL_CAPACITY_KG) events.push(headHome(exercise, "Fuel low.", false));
  return events;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
export function raidLines({ goal, plan, stopped, shots, wrong }: RaidWork): { lines: Lines; figure?: number } {
  const all = stopped.length === plan.length, nearest = Math.min(...stopped.map(s => s.nm)), lines: Lines = [];
  lines.push({ met: all, text: `${stopped.length} of ${plural(plan.length, "raider")} stopped before reaching ${GOALS[goal]}.${stopped.length ? ` The nearest was ${Math.round(nearest)} miles from it.` : ""}` });
  const score = (of: PracticeShot[], good: (s: PracticeShot) => boolean, words: string) => {
    const right = of.filter(good).length;
    if (of.length) lines.push({ met: right / of.length >= GOOD_SHARE, text: `${words}: ${right} of ${plural(of.length, "shot")}.` });
  };
  if (!shots.length) lines.push({ text: "You did not fire at a raider." });
  score(shots, s => s.range === "good", "Fired at the right range");
  score(shots, s => s.placed, "Fired from the right position");
  score(shots.filter(s => s.kind === "sparrow"), s => !s.lockLost, "Radar lock held to the end for a Sparrow");
  if (shots.length) lines.push({ text: `Shots: ${shots.map(s => `${s.kind === "sparrow" ? "Sparrow" : "Sidewinder"} at ${s.rangeNm.toFixed(1)} miles, ${s.result}`).join("; ")}.` });
  if (wrong) lines.push({ met: false, text: "You took a simulated shot at an aircraft that was not a raider." });
  if (plan.some(p => p.low)) lines.push({ text: "The last raider was meant to come in low, under the ground radar." });
  if (plan.some(p => p.evades)) lines.push({ text: "All but the first were told to turn hard once your radar had them." });
  return { lines, ...(all ? { figure: stopped.reduce((sum, s) => sum + s.seconds, 0) / stopped.length } : {}) };
}
