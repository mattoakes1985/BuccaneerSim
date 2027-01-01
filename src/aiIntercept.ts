/**
 * Free flight for a pair sent after a radar contact: follow the controller's vectors, fly alongside, then rejoin the circuit.
 * Until the crew can see the target they know only what the controller passed on. Speeds and distances are provisional.
 */
import type { Sortie } from "./aiSortie.ts";
import type { AutonomousAircraft } from "./autonomousAircraft.ts";
import { poseAt } from "./sortiePath.ts";

/** An intercept order. The position is the controller's last vector, carried forward between updates. */
export interface Mission {
  target: string;
  north: number; east: number; altitude: number; northMps: number; eastMps: number;
  /** Seconds the crew have been close enough to recognise it. */
  seen: number;
  /** Which side of the target to fly on, chosen when it comes into view: -1 left, 1 right. */
  side?: -1 | 1;
  /** Behind the target and closing along its course, rather than still turning in. */
  astern?: boolean;
  /** Height still held above the target while joining. */
  stack?: number;
  /** Target's height when last looked at, and its rate of climb. */
  sight?: number; climb?: number;
  /** Turning in to roll out behind: -1 left, 1 right. */
  turning?: -1 | 1;
  /** Seconds left of an escape from the player, and whether up or down. */
  avoiding?: number; escape?: -1 | 1;
  /** Break off and go home. */
  recall: boolean;
  /** Going home, established on the straight run in. */
  inbound: boolean;
}

type Place = { north: number; east: number; altitude: number };
const GRAVITY = 9.81, MAX_BANK = 45 * Math.PI / 180, PLAN_BANK = 38 * Math.PI / 180, ROLL_RATE = 0.7, PITCH_RATE = 0.09;
const DASH = 260, JOINING = 200, TURN_IN = 180, HOME = 230, RUN_IN = 185, CLIMB = 45, ACCELERATION = 4;
/** Steering by eye, and close enough to say what it is (the same distance the player needs). */
const VISUAL = 3000, RECOGNISE = 1852;
/** The join: roll out this far behind and above, and stay this far from the player. */
const ROLL_OUT = 2500, STACK = 300, KEEP_CLEAR = 350, BREAK_CLEAR = 1200;
const ABEAM = 300, ASTERN = 60, MINIMUM_HEIGHT = 250, TRANSIT_HEIGHT = 1500;
/** Length of the straight run that lines the pair up with the circuit. */
const FINAL_RUN = 14_000;
const clamp = (x: number, low: number, high: number) => Math.max(low, Math.min(high, x));
const approach = (from: number, to: number, step: number) => from + clamp(to - from, -step, step);
const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));
/** Nose-up attitude in level flight, as on the planned tracks. */
export const levelPitch = (speed: number) => 0.02 + 0.15 * Math.min(1, (75 / Math.max(75, speed)) ** 2);

function steer(state: AutonomousAircraft, aim: Place, speed: number, dt: number, mission?: Mission, climbing = 0, turning = 0) {
  const error = wrap(Math.atan2(aim.east - state.east, aim.north - state.north) - state.heading);
  const bank = clamp(Math.atan(state.speed * (0.25 * error + turning) / GRAVITY), -MAX_BANK, MAX_BANK);
  state.bank = approach(state.bank ?? 0, bank, ROLL_RATE * dt);
  state.heading = wrap(state.heading + GRAVITY * Math.tan(state.bank) / Math.max(70, state.speed) * dt);
  state.speed = approach(state.speed, speed, ACCELERATION * dt);
  const rise = mission?.avoiding ? mission.escape! * CLIMB : clamp((aim.altitude - state.altitude) * 0.12 + climbing, -CLIMB, CLIMB);
  const climb = rise / state.speed, level = levelPitch(state.speed);
  state.pitch = approach(state.pitch ?? level, climb + level, PITCH_RATE * dt);
  state.altitude += (state.pitch - level) * state.speed * dt;
  state.north += Math.cos(state.heading) * state.speed * dt;
  state.east += Math.sin(state.heading) * state.speed * dt;
}

/** How a crew sees the player: position and movement. */
export interface Neighbour extends Place { northMps?: number; eastMps?: number; climbMps?: number }

/** A player converging fast enough to matter: climb or descend out of the way until it is over. */
function avoid(state: AutonomousAircraft, mission: Mission, player: Neighbour | undefined, dt: number) {
  mission.avoiding = Math.max(0, (mission.avoiding ?? 0) - dt);
  if (!player || mission.avoiding > 0) return;
  const n = player.north - state.north, e = player.east - state.east, u = player.altitude - state.altitude;
  const vn = (player.northMps ?? 0) - Math.cos(state.heading) * state.speed, ve = (player.eastMps ?? 0) - Math.sin(state.heading) * state.speed;
  const speed = vn * vn + ve * ve, t = clamp(-(n * vn + e * ve) / Math.max(1, speed), 0, 20);
  const rise = (player.climbMps ?? 0) - ((state.pitch ?? 0) - levelPitch(state.speed)) * state.speed;
  const closing = -(n * vn + e * ve) / Math.max(1, Math.hypot(n, e));
  if (closing < 20 || Math.hypot(n + vn * t, e + ve * t) > KEEP_CLEAR || Math.min(Math.abs(u), Math.abs(u + rise * t)) > KEEP_CLEAR) return;
  mission.avoiding = 4;
  mission.escape = u > 0 && state.altitude > 2 * KEEP_CLEAR + MINIMUM_HEIGHT ? -1 : 1;
}

/** One step away from the planned track. True once lined up to rejoin it. */
export function flyMission(state: AutonomousAircraft, sortie: Sortie, dt: number, target: AutonomousAircraft | undefined, player: Neighbour | undefined, together: boolean): boolean {
  const mission = sortie.mission;
  if (mission) avoid(state, mission, player, dt);
  if (!mission || mission.recall) {
    if (mission?.side && target && Math.hypot(target.north - state.north, target.east - state.east) < BREAK_CLEAR) {
      // Turn away from the Bear, never across it.
      const course = target.heading + mission.side * Math.PI / 2;
      steer(state, { north: state.north + Math.cos(course) * 5000, east: state.east + Math.sin(course) * 5000, altitude: state.altitude }, state.speed, dt, mission);
      return false;
    }
    return flyHome(state, sortie, dt, together);
  }
  mission.north += mission.northMps * dt;
  mission.east += mission.eastMps * dt;
  const range = target ? Math.hypot(target.north - state.north, target.east - state.east, target.altitude - state.altitude) : Infinity;
  mission.seen = range < RECOGNISE ? mission.seen + dt : mission.seen >= 5 ? mission.seen : 0;
  const visual = range < VISUAL || (range < VISUAL * 1.5 && mission.sight !== undefined);
  const height = visual ? target!.altitude : mission.altitude;
  // How fast it is climbing, judged by watching it.
  if (visual) mission.climb = (mission.climb ?? 0) + ((height - (mission.sight ?? height)) / dt - (mission.climb ?? 0)) * Math.min(1, dt);
  mission.sight = visual ? height : undefined;
  const n = visual ? target!.north : mission.north, e = visual ? target!.east : mission.east;
  const vn = visual ? Math.cos(target!.heading) * target!.speed : mission.northMps, ve = visual ? Math.sin(target!.heading) * target!.speed : mission.eastMps;
  const pace = Math.max(1, Math.hypot(vn, ve)), un = vn / pace, ue = ve / pace;
  /** Metres ahead of the target along its course, and to its right. */
  const x = (state.north - n) * un + (state.east - e) * ue, y = (state.east - e) * un - (state.north - n) * ue;
  const guest = player && { x: (player.north - n) * un + (player.east - e) * ue, y: (player.east - e) * un - (player.north - n) * ue, u: player.altitude - height };
  // Until it starts down to join, leave whichever side the player is on to the player. It is high enough to cross over.
  if (!mission.side || (mission.stack ?? STACK) === STACK) {
    if (guest && Math.hypot(guest.x, guest.y) < 5000 && Math.abs(guest.y) > 50) mission.side = guest.y < 0 ? 1 : -1;
    else mission.side ??= y < 0 ? -1 : 1;
  }
  const lateral = mission.side * ABEAM, alignment = Math.cos(state.heading) * un + Math.sin(state.heading) * ue;
  if (mission.astern ? alignment < 0.3 : alignment > 0.8 && x < 12_000 && x > -15_000) { mission.astern = !mission.astern; mission.turning = undefined; }
  if (!mission.astern) {
    // Stay above it all the way round, so nothing on its level can be met.
    const altitude = Math.max(MINIMUM_HEIGHT, height) + STACK, near = Math.hypot(x, y) < 25_000;
    const top = near ? Math.max(TURN_IN, pace + 30) : together ? DASH : JOINING;
    const radius = top ** 2 / (GRAVITY * Math.tan(PLAN_BANK)), hand = Math.abs(y) > 2000 ? Math.sign(y) : mission.side;
    const error = wrap(Math.atan2(ue, un) - state.heading);
    // Turned in too soon, as when radar mixes up two aircraft: pointing its way but far in front. Come round and try again.
    if (alignment > 0.8 && x >= 12_000) mission.turning = undefined;
    // Start the turn far enough ahead that the target has gone by before the pair rolls out. Late only means farther behind.
    const lead = pace * Math.abs(error) * radius / top - ROLL_OUT;
    if (near && x < lead && x > -8000) mission.turning ??= Math.abs(error) > 2.2 ? hand as -1 | 1 : Math.sign(error) as -1 | 1;
    let course: number;
    if (mission.turning) course = Math.abs(error) > 2 ? state.heading + mission.turning * Math.PI / 2 : state.heading + error;
    else {
      // Pass well to one side, or from behind go straight for the place to roll out.
      const gate = x > -8000 ? { along: lead, right: hand * 2 * radius } : { along: -ROLL_OUT, right: lateral };
      const pn = n + un * gate.along - ue * gate.right - state.north, pe = e + ue * gate.along + un * gate.right - state.east;
      let t = 0;
      for (let i = 0; i < 6; i++) t = Math.min(900, Math.hypot(pn + vn * t, pe + ve * t) / top);
      course = Math.atan2(pe + ve * t, pn + vn * t);
    }
    steer(state, { north: state.north + Math.cos(course) * 5000, east: state.east + Math.sin(course) * 5000, altitude }, top, dt, mission, mission.climb);
    return false;
  }
  // Slide up its side, coming down to its level once clear to one side, unless the player is in the way.
  const behind = -ASTERN - x, off = Math.abs(y - lateral);
  const taken = guest && mission.stack !== 0 && Math.abs(guest.y - lateral) < KEEP_CLEAR && guest.x > x - KEEP_CLEAR && guest.x < 500 && Math.abs(guest.u) < KEEP_CLEAR;
  const settled = Math.abs(behind) < 1500 && off < 120 && !taken;
  // After getting out of the player's way it has to join again, on whichever side is free.
  mission.stack = mission.avoiding ? STACK : approach(mission.stack ?? STACK, settled ? 0 : STACK, 12 * dt);
  // Follow it round its turns, faster on the outside.
  const turning = visual ? GRAVITY * Math.tan(target!.bank ?? 0) / pace : 0;
  const excess = Math.sign(behind) * Math.min(behind > 4000 ? DASH - pace : 60, behind < 0 || !together ? 30 : 110, 0.05 * Math.abs(behind), Math.sqrt(3 * Math.abs(behind)));
  const ahead = x + clamp(2.5 * off, 1500, 9000);
  steer(state, { north: n + un * ahead - ue * lateral, east: e + ue * ahead + un * lateral, altitude: Math.max(MINIMUM_HEIGHT, height) + mission.stack },
    Math.max(110, pace + excess - turning * lateral), dt, mission, mission.climb, turning);
  return false;
}

/** Cut off a moving place in the sky, then slide into it along its own track. */
function chase(state: AutonomousAircraft, slot: Place, vn: number, ve: number, top: number, dt: number) {
  const pace = Math.max(1, Math.hypot(vn, ve)), un = vn / pace, ue = ve / pace, { altitude } = slot;
  const away = Math.hypot(slot.north - state.north, slot.east - state.east);
  const behind = (slot.north - state.north) * un + (slot.east - state.east) * ue;
  if (away < 8000 && Math.cos(state.heading) * un + Math.sin(state.heading) * ue > 0.5) {
    const excess = Math.sign(behind) * Math.min(Math.max(20, top - pace), 0.06 * Math.abs(behind), Math.sqrt(4 * Math.abs(behind)));
    const ahead = clamp(away, 1200, 4000);
    // Aim down its track, so the aircraft slides alongside instead of crossing it.
    const aim = behind > 4000 ? slot : { north: slot.north + un * (ahead - behind), east: slot.east + ue * (ahead - behind) };
    steer(state, { ...aim, altitude }, Math.max(110, pace + excess), dt);
    return;
  }
  let t = 0;
  for (let i = 0; i < 4; i++) t = Math.min(600, Math.hypot(slot.north + vn * t - state.north, slot.east + ve * t - state.east) / top);
  steer(state, { north: slot.north + vn * t, east: slot.east + ve * t, altitude }, away < 8000 ? Math.max(170, pace) : top, dt);
}

function flyHome(state: AutonomousAircraft, sortie: Sortie, dt: number, together: boolean): boolean {
  const { air } = sortie.plan, mission = sortie.mission, gate = poseAt(air.track, air.rejoin);
  const s = Math.sin(gate.heading), c = Math.cos(gate.heading), x = state.north - gate.north, z = state.east - gate.east;
  const along = x * c + z * s, across = z * c - x * s;
  const on = (distance: number, altitude: number) => ({ north: gate.north + c * distance, east: gate.east + s * distance, altitude });
  const height = air.heights[Math.round(air.rejoin / air.track.spacing)];
  if (!mission?.inbound) {
    if (mission && Math.hypot(along + FINAL_RUN, across) < 4000) mission.inbound = true;
    steer(state, on(-FINAL_RUN, TRANSIT_HEIGHT), Math.hypot(along + FINAL_RUN, across) < 9000 || !together ? RUN_IN : HOME, dt, mission);
    return false;
  }
  steer(state, on(along + 3000, height), RUN_IN, dt, mission);
  if (along < 0) return false;
  if (together && Math.abs(across) < 150 && Math.abs(wrap(state.heading - gate.heading)) < 0.05 && Math.abs(state.altitude - height) < 150) return true;
  // A pair still settling on the centreline can join farther along the same straight leg.
  if (along >= (air.rejoinRoom ?? 0)) mission.inbound = false;
  return false;
}

/** Fly to the slot beside the leader, then hold it. */
export function flyInFormation(state: AutonomousAircraft, sortie: Sortie, leader: AutonomousAircraft, dt: number) {
  const s = Math.sin(leader.heading), c = Math.cos(leader.heading), slot = sortie.formation!;
  const x = state.north - leader.north, z = state.east - leader.east, bank = leader.bank ?? 0;
  const wanted = { right: slot.right * Math.cos(bank) - slot.down * Math.sin(bank), back: slot.back, down: slot.right * Math.sin(bank) + slot.down * Math.cos(bank) };
  const now = { right: z * c - x * s, back: -(x * c + z * s), down: leader.altitude - state.altitude };
  if (!sortie.beside) {
    const off = Math.hypot(now.right - wanted.right, now.back - wanted.back, now.down - wanted.down);
    if (off > 200 || Math.abs(wrap(state.heading - leader.heading)) > 0.35 || Math.abs(state.speed - leader.speed) > 40) {
      sortie.joined = 0;
      const place = { north: leader.north - wanted.back * c - wanted.right * s, east: leader.east - wanted.back * s + wanted.right * c, altitude: leader.altitude - wanted.down };
      return chase(state, place, c * leader.speed, s * leader.speed, leader.speed + 55, dt);
    }
    const turn = wrap(state.heading - leader.heading);
    // The leader has already moved this step; the wingman has not.
    sortie.beside = { ...now, right: now.right + Math.sin(turn) * state.speed * dt, back: now.back - Math.cos(turn) * state.speed * dt, rate: { right: Math.sin(turn) * state.speed, back: leader.speed - Math.cos(turn) * state.speed, down: 0 } };
  }
  sortie.joined = 1;
  // From here the wingman flies in the leader's frame, settling into the slot without a jerk.
  const at = sortie.beside;
  for (const axis of ["right", "back", "down"] as const) {
    at.rate[axis] += clamp((wanted[axis] - at[axis]) * 0.09 - at.rate[axis] * 0.6, -8, 8) * dt;
    at[axis] += at.rate[axis] * dt;
  }
  state.north = leader.north - at.right * s - at.back * c;
  state.east = leader.east + at.right * c - at.back * s;
  state.altitude = leader.altitude - at.down;
  state.heading = wrap(state.heading + wrap(leader.heading - state.heading) * Math.min(1, 3 * dt));
  state.speed = approach(state.speed, leader.speed, 8 * dt);
  state.bank = approach(state.bank ?? 0, bank, ROLL_RATE * dt);
  state.pitch = approach(state.pitch ?? 0, leader.pitch ?? 0, PITCH_RATE * dt);
}
