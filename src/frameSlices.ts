/**
 * Long work split over frames. A job yields often: `yield` where it may pause if the frame's share is used up,
 * `yield NEXT_FRAME` where it must, so two costly steps that cannot be divided never land in one frame.
 */
export type FrameJob = Generator<void | typeof NEXT_FRAME, void>;
export const NEXT_FRAME = "next-frame";

/** Runs a job for about `budgetMs`, always at least one step. Returns true once the job is finished. */
export function runSlice(job: FrameJob, budgetMs: number, now: () => number = () => performance.now()): boolean {
  const until = now() + budgetMs;
  do {
    const step = job.next();
    if (step.done) return true;
    if (step.value === NEXT_FRAME) return false;
  } while (now() < until);
  return false;
}

/** Runs a job to its end at once, for loading time. */
export function runWhole(job: FrameJob): void {
  while (!job.next().done);
}
