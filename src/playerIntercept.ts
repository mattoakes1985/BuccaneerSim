/**
 * Fighter control: when the controller would send Sabre after a contact and the player has a Phantom to hand, the player is sent instead.
 * It follows one job from the call to the release: agree or take off, find it, say what it is, and stay until it goes home.
 * Whenever the player will not or does not do it, Sabre goes, as if nobody had asked. Works only from what the controller knows.
 * Times and ranges are provisional game values. Not saved: the next flight may be another day.
 */
export interface Job {
  target: string;
  calledAt: number;
  acceptedAt?: number;
  identifiedAt?: number;
  /** Seconds it has been going away, and seconds the player has been too far from it. */
  outbound: number; away: number;
  /** Sabre has been sent to take over. */
  relief: boolean;
  /** The player went after it unasked. Giving it up is then no broken promise. */
  own?: boolean;
}
export type FighterEvent = { type: "fighter"; say: "call" | "late" | "left" | "over" | "relief"; target: string; /** The player had agreed to it, so it counts against them. */ broken?: boolean };
export interface JobInput {
  time: number; seconds: number;
  onGround: boolean;
  /** Rolling, which on the ground means taking off. */
  moving: boolean;
  /** The player is making for this contact. */
  heading?: string;
  /** What the player has just said about the call. */
  answer?: "accept" | "decline";
  /** Where the controller has it, if anywhere: distance from base and how fast that is shrinking. */
  contact?: { rangeNm: number; closing: number };
  /** Everyone knows what it is. */
  recognised: boolean;
  /** How far the player is from it. */
  playerNm?: number;
  /** The player has not been released, by Sabre or by the controller. */
  looking: boolean;
}

const ANSWER_SECONDS = 90, TAKE_OFF_SECONDS = 480, REACH_SECONDS = 1500, RELIEF_SECONDS = 720;
/** Going home: away from base for this long and this far off, or simply far away and leaving. */
const OUTBOUND_SECONDS = 45, OUTBOUND_NM = 25, LEAVING_NM = 45, CLOSING = 20;
/** A player this near a contact that is leaving may finish the job, but not beyond the edge of the radar. */
const NEARLY_NM = 5, FARTHEST_NM = 75;
/** Going home with too much of a start to be worth following. Range is from base. */
export const outOfReach = ({ rangeNm, closing }: { rangeNm: number; closing: number }): boolean => rangeNm > LEAVING_NM && closing < -CLOSING;
const AWAY_NM = 15, AWAY_SECONDS = 60;

export function createPlayerIntercept() {
  let job: Job | undefined, called = false;
  /** Contacts the player has been called about and is done with. Forgotten once nobody has them on radar. */
  const done = new Set<string>();
  return {
    get job(): Readonly<Job> | undefined { return job; },
    /** The controller has a contact worth sending somebody to. True when the player has it, so that Sabre stays. */
    offer(target: string, time: number, available: boolean): boolean {
      if (job) return job.target === target && !job.relief;
      if (!available || done.has(target)) return false;
      job = { target, calledAt: time, outbound: 0, away: 0, relief: false };
      called = false;
      return true;
    },
    /** The player has gone after a contact of their own accord, so the controller follows it through as if they had been asked. */
    take(target: string, time: number): void {
      if (job) return;
      job = { target, calledAt: time, acceptedAt: time, outbound: 0, away: 0, relief: false, own: true };
      called = true;
    },
    step(input: JobInput): FighterEvent[] {
      if (!job) return [];
      const { time, seconds, contact, answer } = input, { target } = job, events: FighterEvent[] = [];
      const say = (what: FighterEvent["say"], broken = false) => { events.push({ type: "fighter", say: what, target, ...(broken && !job!.own ? { broken } : {}) }); };
      const finish = () => { done.add(target); job = undefined; };
      if (!called) { called = true; say("call"); return events; }
      if (answer === "decline" && !job.acceptedAt) { finish(); return events; }
      // Setting off, or steering for it, says yes as well as words do.
      if (job.acceptedAt === undefined && (answer === "accept" || (input.onGround ? input.moving : input.heading === target))) job.acceptedAt = time;
      if (input.recognised) job.identifiedAt ??= time;
      // Changing your mind about something nobody asked for needs no words.
      if (job.own && job.identifiedAt === undefined && input.heading !== target) { finish(); return events; }
      if (job.identifiedAt === undefined) {
        if (!contact || (outOfReach(contact) && !((input.playerNm ?? Infinity) <= NEARLY_NM && contact.rangeNm < FARTHEST_NM))) { say("over"); finish(); }
        else if (job.acceptedAt === undefined ? time - job.calledAt > ANSWER_SECONDS : time - job.acceptedAt > REACH_SECONDS || (input.onGround && time - job.acceptedAt > TAKE_OFF_SECONDS)) { say("late", job.acceptedAt !== undefined); finish(); }
        return events;
      }
      if (!input.looking && time - job.identifiedAt > 2) { finish(); return events; }
      job.outbound = contact && contact.closing < -CLOSING ? job.outbound + seconds : Math.max(0, job.outbound - seconds);
      job.away = input.onGround || (input.playerNm ?? Infinity) > AWAY_NM ? job.away + seconds : 0;
      if (!contact || (job.outbound >= OUTBOUND_SECONDS && contact.rangeNm > OUTBOUND_NM)) { say("over"); finish(); }
      else if (job.away > AWAY_SECONDS) { say("left", !job.relief); finish(); }
      else if (!job.relief && time - job.identifiedAt > RELIEF_SECONDS) { job.relief = true; say("relief"); }
      return events;
    },
    /** It is no longer anybody's job, because it is no longer flying. */
    drop(target: string): void { if (job?.target === target) job = undefined; done.add(target); },
    /** Nobody has it on radar any more, so the next to appear is another. */
    forget(held: (id: string) => boolean): void { for (const id of done) if (!held(id)) done.delete(id); },
  };
}
export type PlayerIntercept = ReturnType<typeof createPlayerIntercept>;
