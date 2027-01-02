/**
 * The precision radar controller who talks the player down to the runway they chose: headings and heights to a long
 * final, then centreline and glidepath by the mile. It works out the most useful thing to say now; the radio decides
 * when it is sent, and only calls that were sent count as said. Distances, tolerances and wording are provisional.
 */
import { lineRoom, pathRoom } from "./shipTalkdown.ts";

export interface TalkdownFix {
  time: number;
  /** Changes with the runway. */
  id: string;
  number: string;
  /** Radians, the way the runway is landed on. */
  runwayHeading: number;
  /** Metres to the aiming point, right of the centreline, and above the glidepath. */
  range: number; right: number; error: number;
  heading: number; speed: number;
  altitudeFt: number;
  /** Height that clears the ground on this heading, in feet. */
  safeFt(heading: number): number;
  /** Something is on the runway, or about to use it. */
  blocked: boolean; wait: boolean;
  /** Set when landing on a ship: the wires need closer flying than a runway, right down to the deck. */
  deck?: { bolter: boolean; unready?: "gear" | "hook" };
}
export interface Steer {
  stage: "out" | "in" | "final" | "around";
  /** Radians. */
  heading: number;
  heightFt: number;
  /** On the glidepath, rather than still level before it. */
  descending: boolean;
}
/** How far out the display shows the centreline and glidepath during a talk-down, metres. */
export const TALKDOWN_REACH = 20_000;
export interface TalkdownCall { keys: string[]; urgent?: boolean }

const HEIGHTS = [1500, 2000, 3000, 4000, 5000], MILE = 1852, DEGREE = Math.PI / 180;
const FINAL_FT = 1500, VECTOR_FT = 2000;
/** The pattern: out to here, abeam by this much, where it meets the centreline, and the closest it may still join. */
const OUT_RANGE = 15_500, ABEAM = 7500, JOIN_RANGE = 13_000, LATE_JOIN = 9500;
/** Metres per second, over the ground: too fast for the pattern, the speed asked for, still fast on final, and too fast to carry on. */
const PATTERN_FAST = 140, APPROACH = 68, FAST = 80, TOO_FAST = 110, TOO_FAST_NEAR = 90;
/** Slowing down takes this long with the airbrake, metres per second squared, after some seconds to do the checks. */
const SLOWING = 1.2, CHECK_SECONDS = 35, GLIDE_START = 8700;
/** Not lined up by here, there is too much height to lose. */
const LATE_DESCENT = 7000;
/** Someone waiting longer than this wants to know they have not been forgotten. */
const SILENCE = 40;
/** Metres needed to do the checks and slow to approach speed. */
const slowingRoom = (speed: number) => Math.max(0, speed ** 2 - APPROACH ** 2) / (2 * SLOWING) + (speed > FAST ? speed * CHECK_SECONDS : 0);
/** Metres needed to be slow and low enough for the glidepath. Height comes off at about one in eighteen. */
const room = (f: TalkdownFix) => Math.max(slowingRoom(f.speed), (f.altitudeFt - FINAL_FT) * 0.3048 * 18);
const turnRadius = (speed: number) => speed * speed / (9.81 * Math.tan(30 * DEGREE));
const DECISION = 1200, HANDS_OFF = 400, DECK_HANDS_OFF = 250;
/** Already this close to the ship when first heard, there is no time for introductions. */
const SHORT_FINAL = 2500;
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
const clamp = (x: number, low: number, high: number) => Math.max(low, Math.min(high, x));
const spoken = (angle: number, step: number) => (Math.round(angle / DEGREE / step) * step % 360 + 360) % 360;
const digits = (degrees: number) => [...String(degrees || 360).padStart(3, "0")].map(d => "digit" + d);
/** The nearest height with a phrase that is no lower than this. */
export const clearHeight = (feet: number) => HEIGHTS.find(h => h >= feet) ?? HEIGHTS[HEIGHTS.length - 1];

const side = (off: number, range: number, deck = false) => Math.abs(off) <= (deck ? lineRoom(range) : Math.max(8, range * 0.004)) ? "onLine"
  : Math.abs(off) <= Math.max(deck ? 10 : 25, range * 0.015) ? off > 0 ? "slightRight" : "slightLeft" : off > 0 ? "right" : "left";
/** Off the line but already coming back to it. */
const closing = (line: string, rate: number) => line !== "onLine" && rate > 0.02 ? line + "Closing" : line;
const path = (error: number, range: number, deck = false) => Math.abs(error) <= (deck ? pathRoom(range) : Math.max(5, range * 0.003)) ? "onPath"
  : Math.abs(error) <= Math.max(deck ? 5 : 12, range * 0.008) ? error > 0 ? "slightHigh" : "slightLow" : error > 0 ? "high" : "low";

/** Close enough to the centreline, and pointing along it, to start down or be cleared to land. */
const linedUp = (f: TalkdownFix) => Math.abs(f.right) <= Math.max(40, f.range * 0.015) && Math.abs(wrap(f.heading - f.runwayHeading)) < 0.15;
/** Metres each side of the centreline that can still be put right from here. */
const reach = (range: number) => 25 + range * 0.07;

export function createTalkdown() {
  let id = "", stage: Steer["stage"] | undefined, abeam = 1, descending = false, height = 0;
  let introduced = false, cleared = false, warned = false, decided = false, checked = false, approached = false, began = false, again = false, cutting = false, widening = false, joining = false, told = 0, mile = Infinity;
  let quietAt = -Infinity, lineAt = -Infinity, pathAt = -Infinity, turnAt = -Infinity, heightAt = -Infinity, assigned: number | undefined, level: number | undefined, speedAt = -Infinity, remindedAt = -Infinity;
  let steer: Steer | undefined, last: { time: number; heading: number } | undefined, rate = 0;

  const enter = (next: Steer["stage"], f: TalkdownFix) => {
    stage = next;
    cutting = false;
    if (next === "final") { mile = Math.floor(f.range / MILE); descending = f.error > -10 && linedUp(f); return; }
    cleared = warned = decided = descending = approached = began = false;
    if (next !== "in") abeam = f.right < 0 ? -1 : 1;
  };
  function move(f: TalkdownFix) {
    const { range: d, right: r } = f, off = Math.abs(wrap(f.heading - f.runwayHeading)), across = Math.abs(r);
    if (!stage) enter(d > (f.deck ? 500 : 1800) && off < 0.6 && across < 150 + d * 0.05 && (d < GLIDE_START ? f.error < 100 && f.speed < TOO_FAST : d - GLIDE_START > room(f) * 0.8) ? "final" : d > LATE_JOIN && across < d * 0.8 && d + across / 2 - GLIDE_START > room(f) ? "in" : "out", f);
    if (stage === "around" && (d < -1500 || across > 2500 || d > 4000)) enter("out", f);
    if (stage === "out" && ((d > OUT_RANGE && f.speed < PATTERN_FAST && f.altitudeFt < height + 1500) || d > 2 * OUT_RANGE)) enter("in", f);
    if (stage === "in" && d < (across > 1200 ? LATE_JOIN : LATE_JOIN - 1000)) { enter("out", f); again = introduced; }
    if (stage === "in" && off < 0.6 && across < 150 + d * 0.05) enter("final", f);
    if (stage === "final" && (off > 1 || across > 300 + Math.max(0, d) * 0.25)) enter(d > LATE_JOIN ? "in" : d > 4000 ? "out" : "around", f);
  }
  /** Where the aircraft will be once it has heard and finished its present turn, so that one heading does for the turn. */
  function afterTurn(f: TalkdownFix): TalkdownFix {
    if (stage === "final" || !steer) return f;
    const turn = wrap(steer.heading - f.heading), radius = turnRadius(f.speed), track = f.heading - f.runwayHeading;
    if (Math.abs(turn) < 0.35) return f;
    const along = 4 * f.speed + radius * Math.sin(Math.min(Math.PI / 2, Math.abs(turn))), sideways = Math.sign(turn) * radius * (1 - Math.cos(turn));
    return { ...f, range: f.range - along * Math.cos(track) + sideways * Math.sin(track), right: f.right + along * Math.sin(track) + sideways * Math.cos(track) };
  }
  /** The way to fly from here. */
  function direct(now: TalkdownFix): Steer {
    const f = afterTurn(now);
    const { range: d, right: r, runwayHeading } = f;
    // Straight to the join, then a gentler cut early enough to turn onto the centreline. Steady headings, few calls.
    const across = Math.abs(r), direct = d > JOIN_RANGE ? Math.atan2(across, d - JOIN_RANGE) : Math.PI / 2;
    const lead = turnRadius(f.speed) * Math.tan(direct / 2) + 400;
    if (stage === "in" && across < lead) cutting = true;
    joining = stage === "in" && !cutting && (across < 2 * lead || d < JOIN_RANGE + 5000);
    // A turn that would carry it over the line ends along the runway instead.
    const cut = r * now.right < 0 ? 0 : cutting ? Math.min(direct, across > 1500 ? 0.7 : 0.35) : direct;
    // Out to one side first, then back parallel to the runway.
    const wide = Math.abs(abeam * ABEAM - r);
    widening = stage === "out" && d < OUT_RANGE - 5000 && wide > (widening ? 2000 : 3500);
    const heading = stage === "out" ? runwayHeading + Math.PI - (widening ? Math.sign(abeam * ABEAM - r) * 0.8 : 0)
      : stage === "in" ? runwayHeading - Math.sign(now.right) * cut
      : stage === "around" ? runwayHeading
      : runwayHeading - clamp(Math.atan2(r, clamp(d * 0.35, 500, 2500)), -0.4, 0.4);
    if (stage === "final" && f.error > -15 && linedUp(f)) descending = true;
    // Flying in well below the path: say so instead of waiting for the path to come down.
    if (stage === "final" && d < 4000) descending = true;
    // The last step down waits for the turn towards the centreline to finish.
    const near = stage === "final" || (stage === "in" && Math.abs(r) < 3000 && Math.abs(wrap(heading - f.heading)) < 0.35);
    const safe = f.safeFt(heading), wanted = clearHeight(Math.max(near ? FINAL_FT : VECTOR_FT, safe));
    // Once down to a height, only climb again when the margin over the ground is being used up.
    if (!height || (wanted < height && Math.abs(wrap(heading - now.heading)) < 0.35) || (wanted > height && (safe > height + 300 || stage === "out"))) height = wanted;
    return { stage: stage!, heading, heightFt: height, descending };
  }

  return {
    /** What to say now, if anything. Call it often: a newer answer replaces one still waiting for a gap. */
    observe(f: TalkdownFix): TalkdownCall | undefined {
      if (f.id !== id) { id = f.id; stage = undefined; introduced = false; cleared = warned = decided = false; assigned = level = undefined; height = 0; }
      // How fast the aircraft is turning, radians per second, smoothed over about a second.
      if (last && f.time > last.time) rate += (Math.abs(wrap(f.heading - last.heading)) / (f.time - last.time) - rate) * Math.min(1, f.time - last.time);
      last = f;
      move(f);
      // Past the wires without catching one.
      const missed = !!f.deck && stage === "final" && (f.deck.bolter || f.range < -150);
      if (f.deck && !introduced && stage === "final" && f.range < SHORT_FINAL) introduced = checked = began = true;
      steer = direct(f);
      const { time, range: d, right: r, error } = f, gap = time - quietAt;
      if (!introduced) return { keys: ["identified", f.deck ? "recovery" : "runway" + f.number] };
      if (missed) return { keys: ["bolter"], urgent: true };
      const off = wrap(steer.heading - f.heading);
      // Coming back from the outbound leg, always turn towards the centreline.
      const rightTurn = stage === "in" && Math.abs(off) > 2 ? r > 0 : off > 0;
      const turn = (step: number) => [rightTurn ? "turnRight" : "turnLeft", ...digits(spoken(steer!.heading, step))];
      const slowing = slowingRoom(f.speed);
      if (stage !== "final") {
        if (gap < 2.5) return undefined;
        // The ground comes first.
        if (f.altitudeFt < height - 200 && f.altitudeFt < f.safeFt(steer.heading) - 100 && level !== height) return { keys: ["climb", "feet" + height] };
        const course = spoken(steer.heading, 5);
        const change = assigned === undefined ? Infinity : Math.abs(wrap((course - assigned) * DEGREE)), changed = change > (joining ? 35 : 14) * DEGREE;
        // Let a turn finish before giving another.
        const turning = assigned !== undefined && Math.abs(wrap(assigned * DEGREE - f.heading)) > 0.17 && time - turnAt < (rate > 0.008 ? 180 : 40);
        if (again) return { keys: ["again"] };
        if ((changed && !turning && time - turnAt > (change > 0.6 ? 8 : 16)) || (assigned !== undefined && !turning && Math.abs(wrap(assigned * DEGREE - f.heading)) > 0.35 && time - turnAt > 40))
          return { keys: Math.abs(off) < 0.09 ? ["steer", ...digits(course)] : turn(5) };
        if (!checked && f.speed > PATTERN_FAST && time - speedAt > 45) return { keys: ["slow250"] };
        if (stage === "in" && !checked && d - GLIDE_START + Math.abs(r) < slowing) return { keys: ["checks"] };
        const wrong = Math.abs(f.altitudeFt - height) > 400;
        if ((level !== height && time - heightAt > 6) || (wrong && time - heightAt > 90))
          return { keys: [f.altitudeFt > height + 200 ? "descend" : f.altitudeFt < height - 200 ? "climb" : "maintain", "feet" + height] };
        if (gap < SILENCE) return undefined;
        const miles = Math.round(Math.hypot(d, r) / MILE);
        return { keys: told % 2 || wrong || Math.abs(off) > 0.2 || miles < 2 ? ["milesOut", ...[...String(Math.max(1, miles))].map(n => "digit" + n), miles > 1 ? "miles" : "mile"] : ["holding"] };
      }

      if (d < (f.deck ? DECK_HANDS_OFF : HANDS_OFF)) return undefined;
      const track = wrap(f.heading - f.runwayHeading);
      // On the outer deck final, allow a modest overshoot of the lateral guide if the aircraft is already
      // converging towards the centreline. Close in, the same deviation is no longer recoverable.
      const correcting = !!f.deck && d > 2000 && r * Math.sin(track) < 0
        && Math.abs(r + d * Math.tan(track)) <= Math.max(50, d * 0.015);
      const wide = (d < 8000 && Math.abs(r) > (f.deck ? 10 + d * 0.07 : reach(d)) && !correcting) || (d < LATE_DESCENT && !descending), high = d < 6000 && error > (f.deck ? 8 : 25) + d * 0.03, low = d < 3000 && error < -((f.deck ? 4 : 12) + d * 0.012);
      const fast = (d < 8000 && f.speed > TOO_FAST) || (d < 3000 && f.speed > TOO_FAST_NEAR), unsafe = wide || high || low || fast;
      // Far enough out there is time to say why.
      if (unsafe && d > 4000) return { keys: [fast ? "breakFast" : "breakOff"], urgent: true };
      if (unsafe || (f.blocked && d < 2500) || (f.wait && !cleared && d < 1500)) return { keys: ["goAround"], urgent: true };
      if (f.deck && decided) {
        // Whichever is further out, over and over, until the wires.
        if (gap < 0.5) return undefined;
        const across = side(r, d, true), glide = path(error, d, true);
        const first = across === "onLine" ? glide !== "onPath" || pathAt < lineAt : glide !== "onPath" && Math.abs(error) / pathRoom(d) > Math.abs(r) / lineRoom(d);
        return { keys: [first ? glide : closing(across, Math.sin(f.heading - f.runwayHeading) * -Math.sign(r))] };
      }
      if (gap < 1.2 || decided) return undefined;
      if (f.deck?.unready && checked && d < 7000 && time - remindedAt > 10) return { keys: [f.deck.unready] };
      if (d <= DECISION) return { keys: ["decision"] };
      if (!f.wait && !cleared && d < 4 * MILE && linedUp(f)) return { keys: ["clear"] };
      if (f.wait && !cleared && !warned && d < 3.5 * MILE) return { keys: ["continue"] };
      if (!descending && level !== height) return { keys: [f.altitudeFt > height + 200 ? "descend" : "maintain", "feet" + height] };
      if (!checked && d - GLIDE_START < slowing) return { keys: ["checks"] };
      if (checked && f.speed > FAST && d < 9500 && time - speedAt > 15) return { keys: ["fast"] };
      if (descending && !began && d > 4000) return { keys: ["beginDescent"] };
      const slope = f.speed * Math.tan(3 * DEGREE);
      if (!descending && linedUp(f) && !approached && -error < 18 * slope) return { keys: ["approachDescent"] };
      const line = closing(side(r, d, !!f.deck), Math.sin(f.heading - f.runwayHeading) * -Math.sign(r)), glide = path(error, d, !!f.deck), correction = Math.abs(off) > 1.5 * DEGREE;
      const next = Math.floor(d / MILE) + 1;
      if (next <= Math.min(6, mile) && next * MILE - d < 500) return { keys: ["mile" + next, line, ...(correction ? turn(1) : descending ? [glide] : [])] };
      // Leave the air clear for the next mile.
      const toMark = d - Math.min(6, Math.floor(d / MILE)) * MILE;
      if (toMark < f.speed * 3) return undefined;
      const lineDue = time - lineAt, pathDue = descending ? time - pathAt : -1;
      if (lineDue > (correction ? 5 : 9) && (correction || lineDue >= pathDue)) return { keys: [line, ...(correction ? turn(1) : [])] };
      if (pathDue > (glide === "onPath" ? 9 : 6)) return { keys: [glide] };
      return undefined;
    },
    /** This call went out, and lasts this long. */
    sent(keys: readonly string[], time: number, seconds: number) {
      const end = quietAt = time + seconds, has = (key: string) => keys.includes(key);
      if (has("identified")) introduced = true;
      if (has("checks")) { checked = true; speedAt = end; }
      if (has("slow250") || has("fast")) speedAt = end;
      if (has("again")) again = false;
      if (has("milesOut") || has("holding")) told++;
      if (has("clear")) cleared = true;
      if (has("continue")) warned = true;
      if (has("gear") || has("hook")) remindedAt = end;
      if (has("decision")) decided = true;
      if (has("goAround") || has("bolter") || has("breakOff") || has("breakFast")) { stage = "around"; again = has("goAround") || has("bolter"); checked = false; cleared = warned = decided = descending = approached = began = false; assigned = level = undefined; }
      if (has("approachDescent")) approached = true;
      if (has("beginDescent")) began = true;
      const feet = keys.find(k => k.startsWith("feet"));
      if (feet) { level = Number(feet.slice(4)); heightAt = end; }
      const passed = keys.find(k => k.startsWith("mile"));
      if (passed) mile = Number(passed.slice(4)) - 1;
      if (keys.some(k => /^(steer|turnLeft|turnRight)$/.test(k))) { turnAt = end; assigned = Number(keys.slice(-3).map(k => k.slice(5)).join("")); }
      if (keys.some(k => /^(onLine|slightLeft|slightRight|left|right)(Closing)?$/.test(k))) lineAt = end;
      if (keys.some(k => /^(onPath|slightHigh|slightLow|high|low|beginDescent)$/.test(k))) pathAt = end;
    },
    /** What the controller wants flown, for the display. */
    get steer() { return steer; },
  };
}
