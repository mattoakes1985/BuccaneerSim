/**
 * The precision radar controller who talks the player down to the runway they chose: headings and heights to a long
 * final, then centreline and glidepath by the mile. It works out the most useful thing to say now; the radio decides
 * when it is sent, and only calls that were sent count as said. Distances, tolerances and wording are provisional.
 */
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
const OUT_RANGE = 14_000, ABEAM = 6500, JOIN_RANGE = 11_500, LATE_JOIN = 9500, TURN_RADIUS = 3100;
const DECISION = 1200, HANDS_OFF = 400;
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
const clamp = (x: number, low: number, high: number) => Math.max(low, Math.min(high, x));
const spoken = (angle: number, step: number) => (Math.round(angle / DEGREE / step) * step % 360 + 360) % 360;
const digits = (degrees: number) => [...String(degrees || 360).padStart(3, "0")].map(d => "digit" + d);
/** The nearest height with a phrase that is no lower than this. */
export const clearHeight = (feet: number) => HEIGHTS.find(h => h >= feet) ?? HEIGHTS[HEIGHTS.length - 1];

const side = (off: number, range: number) => Math.abs(off) <= Math.max(8, range * 0.004) ? "onLine"
  : Math.abs(off) <= Math.max(25, range * 0.015) ? off > 0 ? "slightRight" : "slightLeft" : off > 0 ? "right" : "left";
const path = (error: number, range: number) => Math.abs(error) <= Math.max(5, range * 0.003) ? "onPath"
  : Math.abs(error) <= Math.max(12, range * 0.008) ? error > 0 ? "slightHigh" : "slightLow" : error > 0 ? "high" : "low";

export function createTalkdown() {
  let id = "", stage: Steer["stage"] | undefined, abeam = 1, descending = false, height = 0;
  let introduced = false, cleared = false, warned = false, decided = false, checked = false, approached = false, began = false, mile = Infinity;
  let quietAt = -Infinity, lineAt = -Infinity, pathAt = -Infinity, turnAt = -Infinity, heightAt = -Infinity, assigned: number | undefined, level: number | undefined;
  let steer: Steer | undefined;

  const enter = (next: Steer["stage"], f: TalkdownFix) => {
    stage = next;
    if (next === "final") { mile = Math.floor(f.range / MILE); descending = f.error > -10; return; }
    cleared = warned = decided = descending = approached = began = false;
    if (next !== "in") abeam = f.right < 0 ? -1 : 1;
  };
  function move(f: TalkdownFix) {
    const { range: d, right: r } = f, off = Math.abs(wrap(f.heading - f.runwayHeading)), across = Math.abs(r);
    if (!stage) enter(d > 1800 && off < 0.7 && across < 60 + d * 0.15 ? "final" : d > LATE_JOIN && across < d * 0.8 ? "in" : "out", f);
    if (stage === "around" && (d < -1500 || across > 2500)) enter("out", f);
    if (stage === "out" && d > OUT_RANGE) enter("in", f);
    if (stage === "in" && off < 0.6 && across < 150 + d * 0.05) enter("final", f);
    if (stage === "in" && d < LATE_JOIN && across > 1200) enter("out", f);
    if (stage === "final" && (off > 1 || across > 300 + Math.max(0, d) * 0.25)) enter(d > LATE_JOIN ? "in" : d > 4000 ? "out" : "around", f);
  }
  /** The way to fly from here, from where the aircraft is now. */
  function direct(f: TalkdownFix): Steer {
    const { range: d, right: r, runwayHeading } = f;
    // Straight to the join, then a gentler cut early enough to turn onto the centreline. Steady headings, few calls.
    const across = Math.abs(r), direct = d > JOIN_RANGE ? Math.atan2(across, d - JOIN_RANGE) : Math.PI / 2;
    const cut = across < TURN_RADIUS * Math.tan(direct / 2) + 400 ? Math.min(direct, 0.35) : direct;
    const heading = stage === "out" ? runwayHeading + Math.PI - (Math.abs(abeam * ABEAM - r) > 1500 ? Math.sign(abeam * ABEAM - r) * 0.8 : 0)
      : stage === "in" ? runwayHeading - Math.sign(r) * cut
      : stage === "around" ? runwayHeading
      : runwayHeading - clamp(Math.atan2(r, clamp(d * 0.35, 500, 2500)), -0.4, 0.4);
    if (stage === "final" && f.error > -15) descending = true;
    // Flying in well below the path: say so instead of waiting for the path to come down.
    if (stage === "final" && d < 4000) descending = true;
    const near = stage === "final" || (stage === "in" && Math.abs(r) < 3000);
    const wanted = clearHeight(Math.max(near ? FINAL_FT : VECTOR_FT, f.safeFt(heading)));
    // Once down to a height, only climb again for the ground.
    if (wanted > height || wanted < height - 400 || !height) height = wanted;
    return { stage: stage!, heading, heightFt: height, descending };
  }

  return {
    /** What to say now, if anything. Call it often: a newer answer replaces one still waiting for a gap. */
    observe(f: TalkdownFix): TalkdownCall | undefined {
      if (f.id !== id) { id = f.id; stage = undefined; introduced = false; cleared = warned = decided = false; assigned = level = undefined; height = 0; }
      move(f);
      steer = direct(f);
      const { time, range: d, right: r, error } = f, gap = time - quietAt;
      if (!introduced) return { keys: ["identified", "runway" + f.number] };
      const off = wrap(steer.heading - f.heading);
      // Coming back from the outbound leg, always turn towards the centreline.
      const rightTurn = stage === "in" && Math.abs(off) > 2 ? r > 0 : off > 0;
      const turn = (step: number) => [rightTurn ? "turnRight" : "turnLeft", ...digits(spoken(steer!.heading, step))];
      if (stage !== "final") {
        if (gap < 2.5) return undefined;
        const course = spoken(steer.heading, 5);
        const changed = assigned === undefined || Math.abs(wrap((course - assigned) * DEGREE)) > 14 * DEGREE;
        if ((changed && time - turnAt > 8) || (Math.abs(off) > 0.35 && time - turnAt > 25))
          return { keys: Math.abs(off) < 0.09 ? ["steer", ...digits(course)] : turn(5) };
        const wrong = Math.abs(f.altitudeFt - height) > 400;
        if ((level !== height && time - heightAt > 6) || (wrong && time - heightAt > 45))
          return { keys: [f.altitudeFt > height + 200 ? "descend" : f.altitudeFt < height - 200 ? "climb" : "maintain", "feet" + height] };
        if (stage === "in" && !checked && Math.abs(off) < 0.35) return { keys: ["checks"] };
        return undefined;
      }

      if (d < HANDS_OFF) return undefined;
      const unsafe = d < 3000 && (Math.abs(r) > 25 + d * 0.07 || error < -(12 + d * 0.012) || error > 25 + d * 0.03);
      if (unsafe || (f.blocked && d < 2500) || (f.wait && !cleared && d < 1500)) return { keys: ["goAround"], urgent: true };
      if (gap < 1.2 || decided) return undefined;
      if (d <= DECISION) return { keys: ["decision"] };
      if (!f.wait && !cleared && d < 4 * MILE) return { keys: ["clear"] };
      if (f.wait && !cleared && !warned && d < 3.5 * MILE) return { keys: ["continue"] };
      if (level !== undefined && !descending && level !== height) return { keys: [f.altitudeFt > height + 200 ? "descend" : "maintain", "feet" + height] };
      if (!checked) return { keys: ["checks"] };
      if (descending && !began && error < 40 && d > 4000) return { keys: ["beginDescent"] };
      const slope = f.speed * Math.tan(3 * DEGREE);
      if (!descending && !approached && -error < 18 * slope) return { keys: ["approachDescent"] };
      const line = side(r, d), glide = path(error, d), correction = Math.abs(off) > 1.5 * DEGREE;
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
      if (has("checks")) checked = true;
      if (has("clear")) cleared = true;
      if (has("continue")) warned = true;
      if (has("decision")) decided = true;
      if (has("goAround")) { stage = "around"; cleared = warned = decided = descending = approached = began = false; assigned = level = undefined; }
      if (has("approachDescent")) approached = true;
      if (has("beginDescent")) began = true;
      const feet = keys.find(k => k.startsWith("feet"));
      if (feet) { level = Number(feet.slice(4)); heightAt = end; }
      const passed = keys.find(k => k.startsWith("mile"));
      if (passed) mile = Number(passed.slice(4)) - 1;
      if (keys.some(k => /^(steer|turnLeft|turnRight)$/.test(k))) { turnAt = end; assigned = Number(keys.slice(-3).map(k => k.slice(5)).join("")); }
      if (keys.some(k => /^(onLine|slightLeft|slightRight|left|right)$/.test(k))) lineAt = end;
      if (keys.some(k => /^(onPath|slightHigh|slightLow|high|low|beginDescent)$/.test(k))) pathAt = end;
    },
    /** What the controller wants flown, for the display. */
    get steer() { return introduced ? steer : undefined; },
  };
}
