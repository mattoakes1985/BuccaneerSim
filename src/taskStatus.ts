/**
 * What the player still has to do for the job in hand, and an unmistakable end to it. One style for exercises and real calls:
 * whoever owns the job says how it stands, and the mission line and the map show it. Plain data and text only.
 */
export interface TaskStatus {
  /** `counting` while what the player is doing counts. `done` and `ended` are results: finished well, or stopped without success. */
  state: "open" | "counting" | "done" | "ended";
  /** One short instruction or result, 58 letters at most. */
  todo: string;
  /** What comes next. */
  next?: string;
  mark?: TaskMark;
}
export interface TaskMark {
  /** A mark on the player's chart, which is where it was last reported. Never a true position. */
  id: string;
  /** Draws a ring this far out. */
  rangeNm?: number;
  label: string;
}
/** How long a result stays up, whatever comes next. */
export const RESULT_SECONDS = 12;
export const isResult = (status?: TaskStatus): boolean => status?.state === "done" || status?.state === "ended";

/** Keeps each result on show for its time, even when the next stage has begun or its owner has forgotten it. */
export function createTaskHold() {
  let held: { status: TaskStatus; from: number } | undefined, last: string | undefined;
  return (status: TaskStatus | undefined, now: number): TaskStatus | undefined => {
    if (held && now < held.from) held = last = undefined;
    if (status && isResult(status)) {
      if (status.todo !== last) held = { status, from: now };
      last = status.todo;
    } else last = undefined;
    if (held && now - held.from < RESULT_SECONDS) return held.status;
    return status && isResult(status) ? undefined : status;
  };
}

/** How long the crew's words stay up in full after they change. */
export const NEWS_SECONDS = 9;
/** True for a while after the words change. A number counting down in them is not news. */
export function createNews() {
  let last: string | undefined, from = 0;
  return (words: string, now: number): boolean => {
    const key = words.replace(/\d+/g, "#");
    if (key !== last || now < from) { last = key; from = now; }
    return now - from < NEWS_SECONDS;
  };
}

/** Whether the job is an exercise or real is never left out. */
export const TAG = /^(?:EXERCISE|REAL) · /;
const STEER = /\d{3}° · [\d.]+ NM/;
/**
 * One line for the job in hand: what is left to do, and where. While it is `fresh` it also says what comes next. When the line is
 * already guiding the player, on the deck, on an approach or on a bombing run, the job goes under it only while it is fresh or counting.
 * A result takes the whole line.
 */
export function taskText(line: string, status: TaskStatus | undefined, { fresh = true, guiding = false } = {}): string {
  if (!status) return line;
  const { state, todo, next } = status;
  if (isResult(status)) return [(state === "done" ? "✓ " : "") + todo, ...(next ? [next] : [])].join("\n");
  if (guiding) return fresh || state === "counting" ? `${line}\n${todo}` : line;
  const steer = STEER.exec(line)?.[0], tag = TAG.exec(line)?.[0] ?? "";
  return [...(steer ? [`${tag}${todo} · ${steer}`] : [line, todo]), ...(fresh && next ? [next] : [])].join("\n");
}
