/**
 * The player plays the enemy: an attack on Ark Royal, from a start point beyond her radar to a simulated release.
 * No bomb can leave the aircraft. What counts is how little warning she has. How far off she sees an aircraft is a provisional
 * game figure: it stands for the horizon and for clutter near the sea, not for any one radar.
 */
import { CARRIER_ROUTE, carrierPose } from "./carrier.ts";
import { headHome, type Exercise, type ExerciseEvent, type Lines } from "./exercise.ts";
import { ARK_DRILL, type ShipMotion } from "./fleet.ts";
import { START_POINT } from "./missionChoices.ts";
import { NM, type ChartPoint, type Place } from "./navigation.ts";
import type { FlightState } from "./simulation.ts";
import type { Stores } from "./stores.ts";
import { hitRadius, missDistance } from "./strikeMission.ts";

/** Where attacks can begin. At least one is always far enough from her. */
export const RED_STARTS: readonly Place[] = [{ north: -22_000, east: -18_000 }, { north: -22_000, east: 32_000 }, { north: 63_000, east: 8_000 }, { north: 18_000, east: -45_000 }, { north: 18_000, east: 65_000 }];
export const START_NM = 20, WARNING_SECONDS = { steady: 130, usual: 100, hard: 80 }, HIDDEN_FT = 200;
export const AT_START_NM = 2;
const TRACK_SECONDS = 6, LOST_SECONDS = 20, SIMULATED_BOMBS = 4, AFTER_SECONDS = 5;

/** How far off a ship's radar sees an aircraft at this height, NM. */
export const seenFromNm = (heightFt: number) => 4 + 26 * Math.min(1, Math.max(0, heightFt) / 1500) ** 0.6;

export interface RedWork {
  start: Place;
  /** Seconds she has had the aircraft in view, and since she last did. */
  inView: number;
  hidden: number;
  /** World time she took the present track, and how it began. */
  track?: { at: number; nm: number; feet: number; by: "ark" | "picket" };
  tracks: number;
  judged: number;
  releaseAt?: number;
  nearest: number;
  warning: number;
}

export function createRed(base: Exercise, random: () => number, time: number, stores: Stores): Exercise {
  const ark = carrierPose(time), far = (p: Place) => Math.hypot(p.north - ark.north, p.east - ark.east) / NM;
  const starts = RED_STARTS.filter(p => far(p) >= START_NM).sort((a, b) => Math.hypot(a.north, a.east) - Math.hypot(b.north, b.east)).slice(0, base.terms.near ? 1 : 2), start = starts[Math.floor(random() * starts.length)] ?? RED_STARTS[0];
  stores.simulated = true;
  stores.drops = [];
  // One of the two nearest to Lossiemouth, so the way out is short.
  return { ...base, target: { ...base.target, ...CARRIER_ROUTE, id: ARK_DRILL, trackTime: time, motion: ark, named: false },
    red: { start, inView: 0, hidden: 0, tracks: 0, judged: 0, nearest: Infinity, warning: 0 } };
}
export const redTasking = () => "You are the enemy, and Ark Royal is your target. Go to the start on your map, then attack her before she knows you are coming. Your release is simulated. No bomb will leave the aircraft.";
export const redMark = ({ red, phase }: Exercise): ChartPoint[] => red && phase === "find" ? [{ id: START_POINT, name: "Attack start", kind: "target", ...red.start }] : [];

export function stepRed(exercise: Exercise, red: RedWork, flight: FlightState, stores: Stores, seconds: number): ExerciseEvent[] {
  const { target } = exercise, now = flight.simulationTime, own = flight.positionNed;
  target.trackTime = now;
  target.motion = carrierPose(now);
  const nmTo = ({ north, east }: Pick<ShipMotion, "north" | "east">) => Math.hypot(north - own.x, east - own.y) / NM;
  if (exercise.phase === "find") {
    // Trying the release on the way out is not an attack.
    red.judged = stores.drops.length;
    if (nmTo(red.start) > AT_START_NM) return [];
    exercise.phase = "attack";
    target.named = true;
    return [{ assign: { kind: "strike", ship: ARK_DRILL }, say: "Exercise. You are at the start. Begin your attack. Stay low, her radar is searching for you." }];
  }
  if (exercise.phase !== "attack") return [];
  const feet = flight.heightAboveGroundMeters / 0.3048, reach = seenFromNm(feet), picket = stores.ships.find(s => s.id === "bravo");
  const by = nmTo(target.motion) < reach ? "ark" as const : exercise.twist === "picket" && picket && !isFinite(picket.disabledAt) && nmTo(picket.motion) < reach ? "picket" as const : undefined;
  if (red.releaseAt !== undefined) {
    // Too late to matter to her.
  } else if (by) {
    red.inView += seconds;
    red.hidden = 0;
    if (!red.track && red.inView >= TRACK_SECONDS) {
      red.track = { at: now, nm: nmTo(target.motion), feet, by };
      red.tracks++;
    }
  } else {
    red.inView = 0;
    red.hidden += seconds;
    if (red.hidden >= LOST_SECONDS) red.track = undefined;
  }
  for (const { impact } of stores.drops.slice(red.judged)) {
    const ahead = carrierPose(now + impact.time);
    red.nearest = Math.min(red.nearest, missDistance({ id: ARK_DRILL, motion: ahead }, impact.x, impact.y));
    if (red.releaseAt === undefined) { red.releaseAt = now; red.warning = red.track ? now - red.track.at : 0; }
    red.judged++;
    exercise.bombs++;
  }
  return red.releaseAt !== undefined && (now - red.releaseAt >= AFTER_SECONDS || exercise.bombs >= SIMULATED_BOMBS) ? [headHome(exercise, "Attack complete.", true)] : [];
}

export function redLines(exercise: Exercise, red: RedWork): { lines: Lines; figure?: number } {
  const { track, warning, nearest } = red, aim = WARNING_SECONDS[exercise.terms.standard];
  if (red.releaseAt === undefined) return { lines: [{ met: false, text: exercise.target.named ? "You did not complete the attack on Ark Royal." : "You did not reach the start of the attack." },
    ...(red.tracks ? [{ text: "Ark Royal's force had you on radar." }] : [])] };
  const hit = nearest <= hitRadius, lines: Lines = [{ met: hit, text: hit ? "Your simulated bombs would have hit Ark Royal." : `Your simulated bombs would have missed Ark Royal by ${Math.round(nearest - hitRadius)} m.` }];
  lines.push({ met: warning <= aim, text: track ? `She had ${Math.round(warning)} seconds of warning. The aim was ${aim} or less.` : "She had no warning at all." });
  if (track) lines.push({ text: `${track.by === "picket" ? "The frigate to the east was on watch for her, and saw you" : "Her radar saw you"} when you were ${Math.round(track.nm)} miles from her at ${Math.round(track.feet / 10) * 10} ft. Below ${HIDDEN_FT} ft she would have seen you at about ${Math.round(seenFromNm(HIDDEN_FT))}.` });
  if (exercise.twist === "picket" && track?.by !== "picket") lines.push({ text: `A frigate to the east was on watch for her as well, but did not see you ${track ? "first" : "in time"}.` });
  if (red.tracks > 1) lines.push({ text: `They lost you and found you again ${red.tracks - 1 === 1 ? "once" : `${red.tracks - 1} times`}.` });
  return { lines, ...(hit ? { figure: warning } : {}) };
}
