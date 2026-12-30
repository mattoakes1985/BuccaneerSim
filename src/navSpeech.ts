/**
 * What the navigator says, kept apart from when they say it. Calls are short lists of keys. Most keys are a whole
 * recorded line; numbers arrive as tokens and are turned into phrases here, so "bearing 2 3 3, 2 . 7 miles" is spoken
 * as "two three, three, about two and a half miles". Captions keep the exact figures.
 */
import lines from "./navigatorLines.json" with { type: "json" };
import clips from "./intercom.json" with { type: "json" };

type Digit = `digit${0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9}`;
export type Line = keyof typeof lines;
export type Call = Line | Digit | "point" | "miles" | "bearing" | "closing" | "seconds" | "minutes";
export interface Take { at: number; seconds: number }
const text = lines as Partial<Record<string, string>>;
const takes = clips as Partial<Record<string, Take>>;

export const lineText = (key: Call): string => text[key] ?? "";

/** The recorded alternatives of a line: key, keyAlt, keyAlt2 and so on. */
export function variants(key: Line): Line[] {
  const found = [key];
  for (let i = 1; text[key + "Alt" + (i > 1 ? i : "")]; i++) found.push((key + "Alt" + (i > 1 ? i : "")) as Line);
  return found;
}
/** Works through the alternatives in turn, so the same words do not come round every time. */
export function createVariety() {
  const used = new Map<Line, number>();
  return (key: Line): Line => {
    const options = variants(key), turn = used.get(key) ?? 0;
    used.set(key, turn + 1);
    return options[turn % options.length];
  };
}

const steps = (unit: string) => Object.keys(lines).filter(k => k.startsWith(unit) && !Number.isNaN(Number(k.slice(unit.length)))).map(k => Number(k.slice(unit.length)));
const measures = { range: steps("range"), minutes: steps("minutes"), seconds: steps("seconds") };
function measure(unit: keyof typeof measures, value: number): Line {
  // Under a quarter of a mile is its own phrase, not "about none".
  const nearest = unit === "range" && value < 0.25 ? 0 : measures[unit].filter(n => n > 0).reduce((a, b) => Math.abs(b - value) < Math.abs(a - value) ? b : a);
  return (unit + nearest) as Line;
}

/** The recorded phrases for a call, in order. */
export function speech(keys: readonly Call[]): Line[] {
  const spoken: Line[] = [];
  let heading = false;
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (!/^(digit\d|point)$/.test(key)) {
      heading = key === "bearing" || key === "comeLeft" || key === "comeRight" || /^to[A-Z]/.test(key);
      if (key in lines) spoken.push(key as Line);
      continue;
    }
    let digits = "";
    for (; i < keys.length && /^(digit\d|point)$/.test(keys[i]); i++) {
      digits += keys[i] === "point" ? "." : keys[i].slice(5);
      if (heading && digits.length === 3) { i++; break; }
    }
    if (heading) {
      spoken.push(`steer${digits.slice(0, 2)}` as Line, `${i < keys.length ? "then" : "last"}${digits[2]}` as Line);
      heading = false;
      i--;
    } else {
      const unit = keys[i];
      spoken.push(measure(unit === "minutes" || unit === "seconds" ? unit : "range", Number(digits)));
    }
  }
  return spoken;
}
/** Takes for a call. Lines written since the last recording are left out and shown as captions only. */
export const speechTakes = (keys: readonly Call[]): Take[] => speech(keys).flatMap(key => takes[key] ?? []);
export const speechSeconds = (keys: readonly Call[]): number =>
  speech(keys).reduce((sum, key) => sum + (takes[key]?.seconds ?? 0.4 + text[key]!.length * 0.055), 0);
