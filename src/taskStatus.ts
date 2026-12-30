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

/** The mission line with the task under it. A result takes the whole line. */
export function taskText(line: string, status?: TaskStatus): string {
  if (!status) return line;
  const { state, todo, next } = status, words = [(state === "done" ? "✓ " : "") + todo, ...(next ? [next] : [])];
  return (isResult(status) ? words : [line, ...words]).join("\n");
}
