/**
 * How a tense day can turn into a short, local exchange of fire with the Soviet cruiser, and how it stops again.
 * She warns first. Pressing on after that raises the odds that she fires, and tension sets how soon she feels crowded. When things are
 * very tense she may also open fire on the Nimrod. The player's bombs start a fight at once. Either side can break off.
 * Nothing here is scripted: every step is a roll of the dice, weighted by the three measures.
 * Command releases weapons by radio, sooner to a player it trusts, and later to one who brought it on.
 * State is plain data. A fight in progress is not saved: its consequences are, as they happen.
 * Every range, time and chance is a provisional game value.
 */
import { nervousness, FIGHT_FLOOR, FIGHT_TENSION, PRESSED_TENSION, type Heat } from "./measures.ts";
import { sinking } from "./shipDamage.ts";
import type { SurfaceShip } from "./sovietCruiser.ts";
import type { TaskStatus } from "./taskStatus.ts";

/** `nimrod`: she shot the Nimrod down. */
export type FightEnd = "ship" | "player" | "stopped" | "lost" | "order" | "nimrod";
export type SkirmishEvent =
  /** She tells the player to keep clear. The last warning comes with shots into the sea ahead. */
  | { type: "warned"; target: string; last: boolean }
  /** The player turned away when told. */
  | { type: "heeded"; target: string }
  /** She has opened fire. `asked` is whether the player started it. */
  | { type: "openedFire"; target: string; at: "player" | "nimrod"; asked: boolean; /** It began with the player's bombs. */ bombed: boolean }
  | { type: "released"; target: string; at: "player" | "nimrod" }
  | { type: "fightOver"; target: string; how: FightEnd };

export interface Fight {
  at: "player" | "nimrod";
  /** The player brought it on, by pressing after a warning or by bombing without leave. */
  asked: boolean;
  /** The player has bombed her without leave, so none will be given. */
  bombed: boolean;
  seconds: number;
  /** She may be attacked. */
  released: boolean;
  /** The player has said they are staying out of it. */
  declined: boolean;
  /** The player has been within her reach, and how long they have been out of it since. */
  joined: boolean; away: number;
  /** When she next thinks about giving up. */
  thinks: number;
  /** When her next salvo may bring the Nimrod down. */
  aims: number;
}
export interface Skirmish {
  /** Bombs already counted, so that a new one is noticed. */
  bombs?: number;
  warning?: { /** Seconds pressing on since she last spoke. */ pressed: number; /** Times she has been ignored. */ ignored: number; clear: number };
  /** Told off lately: the next warning is the last. */
  minded: number;
  fight?: Fight;
  over?: { how: FightEnd; asked: boolean; at: number };
  /** Bombs that land before this were dropped with leave. */
  leaveUntil: number;
  /** She will open fire on the Nimrod at this time, whatever the odds. For a link that shows a fight. */
  startAt?: number;
}
export const createSkirmish = (): Skirmish => ({ minded: 0, leaveUntil: -Infinity });

interface Spot { north: number; east: number; altitude: number }
export interface SkirmishInput {
  time: number; seconds: number;
  /** The Soviets' clock, on which losses are dated. */
  age: number;
  ship?: SurfaceShip;
  /** Left out on the ground. */
  player?: Spot & { northMps: number; eastMps: number; /** The bomb doors are open. */ doors: boolean };
  /** The player's aircraft has just been lost. */
  lost: boolean;
  nimrod?: Spot;
  /** The player can hear the controller. */
  inTouch: boolean;
  confidence: number; trust: number;
  heat: Heat & { /** No fight breaks out by itself before this time. */ peaceUntil?: number };
  /** Her captain's nerve, from 0 to 1. */
  nerve: number;
  answer?: "engage" | "decline";
  /** A fresh number from 0 to 1. */
  luck: () => number;
}

const NM = 1852;
/** How near is too near, from a calm day to the worst. At first only a low pass counts. */
const NEAR_CALM = 700, NEAR_TENSE = 2.7 * NM, LOW_CALM = 250, LOW_TENSE = 3000, DOORS_METRES = 3 * NM, OPEN_WATER = 1500;
/** Turning away counts from this rate of opening. */
const OPENING = 20;
const FIRST_SECONDS = 20, NEXT_SECONDS = 12, CLEAR_SECONDS = 5, MINDED_SECONDS = 600;
/** The odds that she fires each time she is ignored: none until this tense, then rising. */
const FIRE_FROM = 0.3, FIRE_SLOPE = 0.9, FIRE_NERVES = 0.3, FIRE_MOST = 0.75;
/** How tense it must be before she fires on the Nimrod, within this range of her, and the odds each second at the very worst. */
const RASH_FROM = 0.6, RASH_METRES = 15 * NM, RASH_EACH_SECOND = 0.004;
/** Command's thinking time before it releases weapons, and the trust that buys the short one. */
const QUICK_SECONDS = 8, SLOW_SECONDS = 40, TRUSTED = 0.35;
/** Out of her reach for this long is breaking off. */
export const REACH_NM = 5;
const AWAY_SECONDS = 20;
/** With nobody else to shoot at, she may bring the Nimrod down: not before this long, then with these odds every so often. An aircraft within her reach draws her fire instead. */
const NIMROD_SAFE_SECONDS = 90, NIMROD_SALVO_SECONDS = 20, NIMROD_ODDS = 0.06;
/** She reconsiders after this long and then every so often. Nobody lets it run past the longest. Fights that start far from the player leave time to get there. */
const FIRST_DOUBT = { player: 45, nimrod: 240 }, DOUBT_SECONDS = 20, LONGEST = { player: 300, nimrod: 600 };
/** Bombs already falling when the fight stops are forgiven. */
const FALLING_SECONDS = 20;
const PEACE_SECONDS = 3600, NEWS_SECONDS = 5;

const inRange = (nimrod: Spot | undefined, { motion }: SurfaceShip) => !!nimrod && Math.hypot(nimrod.north - motion.north, nimrod.east - motion.east) < RASH_METRES;
const mix = (calm: number, tense: number, tension: number) => calm + (tense - calm) * Math.max(0, Math.min(1, tension));
/** How close she lets an aircraft come, in metres. */
export const nearRange = (tension: number) => mix(NEAR_CALM, NEAR_TENSE, tension);
export const fireOdds = (tension: number, confidence: number) => Math.min(FIRE_MOST, Math.max(0, FIRE_SLOPE * (tension - FIRE_FROM)) + FIRE_NERVES * nervousness(confidence, tension) * Number(tension > FIRE_FROM));

/** Call once a second, after the Soviets have thought. Changes its own state, tension and what her guns may do. */
export function stepSkirmish(s: Skirmish, input: SkirmishInput): SkirmishEvent[] {
  const { time, seconds, ship, player, heat, luck } = input, events: SkirmishEvent[] = [];
  if (s.over && time - s.over.at > NEWS_SECONDS) delete s.over;
  s.minded = Math.max(0, s.minded - seconds);
  if (!ship) { delete s.warning; delete s.fight; return events; }
  const target = "ship:" + ship.id, bombs = ship.hits + ship.nearMisses, fresh = bombs > (s.bombs ?? bombs);
  s.bombs = bombs;
  const out = isFinite(ship.disabledAt) || isFinite(ship.sunkAt) || sinking(ship);
  const orders = (fire: NonNullable<SurfaceShip["guns"]>["order"]) => { if (ship.guns?.order !== fire) ship.guns = { order: fire, since: time }; };
  const open = (at: Fight["at"], asked: boolean, bombed = false) => {
    delete s.warning;
    s.fight = { at, asked, bombed, seconds: 0, released: false, declined: false, joined: at === "player", away: 0, thinks: FIRST_DOUBT[at], aims: NIMROD_SAFE_SECONDS };
    heat.floor = Math.max(heat.floor ?? 0, FIGHT_FLOOR);
    heat.tension = Math.max(heat.tension, FIGHT_TENSION);
    orders("free");
    events.push({ type: "openedFire", target, at, asked, bombed });
  };
  const close = (how: FightEnd) => {
    const { asked, released } = s.fight!;
    delete s.fight;
    s.over = { how, asked, at: time };
    if (released) s.leaveUntil = time + FALLING_SECONDS;
    s.minded = MINDED_SECONDS;
    heat.peaceUntil = time + PEACE_SECONDS;
    if (how === "lost" || how === "nimrod") heat.losses = [...(heat.losses ?? []), { who: how === "lost" ? "buccaneer" : "nimrod", at: input.age }];
    if (how === "nimrod") heat.tension = 100;
    orders("hold");
    events.push({ type: "fightOver", target, how });
  };

  const n = player ? player.north - ship.motion.north : 0, e = player ? player.east - ship.motion.east : 0, range = player ? Math.hypot(n, e) : Infinity;
  const opening = player ? (n * (player.northMps - ship.motion.northMps) + e * (player.eastMps - ship.motion.eastMps)) / Math.max(1, range) : 0;

  // Bombs without leave are an attack, whatever came before.
  if (fresh && !s.fight && time > s.leaveUntil) { if (!out) open("player", true, true); else { delete s.warning; heat.floor = Math.max(heat.floor ?? 0, FIGHT_FLOOR); } }

  const { fight } = s;
  if (fight) {
    if (fresh && !fight.released) fight.bombed = true;
    fight.seconds += seconds;
    if (input.answer === "decline") fight.declined = true;
    if (input.answer === "engage") fight.declined = false;
    const near = range < REACH_NM * NM;
    if (near) { fight.joined = true; fight.away = 0; } else if (fight.joined) fight.away += seconds;
    if (input.lost) close("lost");
    else if (out) close("stopped");
    else if (fight.joined && fight.away >= AWAY_SECONDS) close("player");
    else if (fight.seconds >= LONGEST[fight.at] || (fight.declined && !near && fight.seconds > SLOW_SECONDS)) close("order");
    else if (fight.at === "nimrod" && !fight.joined && fight.seconds >= fight.aims && inRange(input.nimrod, ship) && (fight.aims += NIMROD_SALVO_SECONDS, luck() < NIMROD_ODDS)) close("nimrod");
    else if (fight.seconds >= fight.thinks || fresh) {
      fight.thinks = Math.max(fight.thinks, fight.seconds + DOUBT_SECONDS);
      // Hits, a timid captain and a doubtful mood at home all help her to see sense.
      if (luck() < 0.1 + 0.25 * ship.hits + 0.2 * (1 - input.nerve) + 0.1 * (1 - input.confidence)) close("ship");
    }
    if (s.fight && !fight.released && !fight.bombed && player && input.inTouch && !(fight.asked && fight.seconds < SLOW_SECONDS) && fight.seconds >= (input.trust >= TRUSTED ? QUICK_SECONDS : SLOW_SECONDS)) {
      fight.released = true;
      events.push({ type: "released", target, at: fight.at });
    }
    return events;
  }
  if (out || !player) { delete s.warning; if (ship.guns) orders("hold"); return events; }

  const tension = heat.tension / 100, reach = nearRange(tension);
  const pressing = (range < reach && player.altitude < mix(LOW_CALM, LOW_TENSE, tension)) || (player.doors && range < DOORS_METRES && opening < 0);
  if (pressing && !s.warning) {
    const last = s.minded > 0;
    s.warning = { pressed: 0, ignored: Number(last), clear: 0 };
    orders(last ? "warn" : "track");
    events.push({ type: "warned", target, last });
  } else if (s.warning) {
    const w = s.warning;
    w.clear = pressing || range < reach + OPEN_WATER ? 0 : w.clear + seconds;
    if (w.clear >= CLEAR_SECONDS) {
      delete s.warning;
      s.minded = MINDED_SECONDS;
      orders("hold");
      events.push({ type: "heeded", target });
    } else if (opening < OPENING || player.doors) {
      w.pressed += seconds;
      if (w.pressed >= (w.ignored ? NEXT_SECONDS : FIRST_SECONDS)) {
        w.pressed = 0;
        heat.tension = Math.min(100, heat.tension + PRESSED_TENSION);
        if (w.ignored++ && luck() < fireOdds(heat.tension / 100, input.confidence)) open("player", true);
        else {
          ship.guns = { order: "warn", since: time };
          if (w.ignored <= 2) events.push({ type: "warned", target, last: true });
        }
      }
    }
  }
  if (!s.fight && !s.warning) {
    const forced = s.startAt !== undefined && time >= s.startAt && !!input.nimrod, nimrod = inRange(input.nimrod, ship);
    if (forced || (nimrod && tension > RASH_FROM && time >= (heat.peaceUntil ?? 0) && luck() < RASH_EACH_SECOND * seconds * (tension - RASH_FROM) / (1 - RASH_FROM))) {
      delete s.startAt;
      open("nimrod", false);
    }
  }
  return events;
}

/** What the player needs to do about it. Leave to attack counts once it has been `heard`. It goes ahead of any other job. */
export function skirmishStatus({ warning, fight, over }: Skirmish, tension: number, heard = true): TaskStatus | undefined {
  const id = "ship:sverdlov-1", mark = (label: string, rangeNm?: number) => ({ mark: { id, label, ...(rangeNm ? { rangeNm } : {}) } });
  if (over) {
    const why = over.how === "ship" ? "THE CRUISER BROKE OFF" : over.how === "player" ? "YOU BROKE OFF" : over.how === "stopped" ? "THE CRUISER IS OUT OF IT" : over.how === "lost" ? "AIRCRAFT LOST" : over.how === "nimrod" ? "NIMROD SHOT DOWN" : "CEASE FIRE";
    return { state: over.asked || over.how === "lost" || over.how === "nimrod" ? "ended" : "done", todo: `FIGHT OVER · ${why}`, ...(over.asked ? { next: "COMMAND WILL ASK WHY IT STARTED" } : {}), ...mark("CEASE FIRE") };
  }
  if (fight) return fight.released && heard && !fight.declined ? { state: "open", todo: `${fight.joined ? "CLEARED TO ATTACK" : "CLEARED TO ATTACK · DRAW HER FIRE"} · OR STAY ${REACH_NM} NM CLEAR`, ...mark("CLEARED TO ATTACK", REACH_NM) }
    : fight.joined ? { state: "open", todo: `UNDER FIRE · BREAK OFF · GET ${REACH_NM} NM CLEAR`, ...mark("BREAK OFF", REACH_NM) }
    : { state: "open", todo: `CRUISER FIRING ON THE NIMROD · STAY ${REACH_NM} NM CLEAR`, ...mark("FIRING", REACH_NM) };
  if (!warning) return undefined;
  const clear = Math.ceil((nearRange(tension / 100) + OPEN_WATER) / NM);
  return { state: "open", todo: `${warning.ignored ? "LAST WARNING" : "SHE WARNS YOU OFF"} · TURN AWAY · GET ${clear} NM CLEAR`, ...mark("KEEP CLEAR", clear) };
}
