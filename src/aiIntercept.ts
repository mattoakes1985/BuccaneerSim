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
  /** Break off and go home. */
  recall: boolean;
  /** Going home, established on the straight run in. */
  inbound: boolean;
}

type Place = { north: number; east: number; altitude: number };
const GRAVITY = 9.81, MAX_BANK = 50 * Math.PI / 180, ROLL_RATE = 0.7, PITCH_RATE = 0.09;
const DASH = 260, JOINING = 200, HOME = 230, RUN_IN = 185, CLIMB = 45, ACCELERATION = 4;
/** Steering by eye, and close enough to say what it is (the same distance the player needs). */
const VISUAL = 3000, RECOGNISE = 1852;
const ABEAM = 300, ASTERN = 60, MINIMUM_HEIGHT = 250, TRANSIT_HEIGHT = 1500;
/** Length of the straight run that lines the pair up with the circuit. */
const FINAL_RUN = 14_000;
const clamp = (x: number, low: number, high: number) => Math.max(low, Math.min(high, x));
const approach = (from: number, to: number, step: number) => from + clamp(to - from, -step, step);
const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));
/** Nose-up attitude in level flight, as on the planned tracks. */
export const levelPitch = (speed: number) => 0.02 + 0.15 * Math.min(1, (75 / Math.max(75, speed)) ** 2);

function steer(state: AutonomousAircraft, aim: Place, speed: number, dt: number) {
  const error = wrap(Math.atan2(aim.east - state.east, aim.north - state.north) - state.heading);
  const bank = clamp(Math.atan(state.speed * 0.25 * error / GRAVITY), -MAX_BANK, MAX_BANK);
  state.bank = approach(state.bank ?? 0, bank, ROLL_RATE * dt);
  state.heading = wrap(state.heading + GRAVITY * Math.tan(state.bank) / Math.max(70, state.speed) * dt);
  state.speed = approach(state.speed, speed, ACCELERATION * dt);
  const climb = clamp((aim.altitude - state.altitude) * 0.12, -CLIMB, CLIMB) / state.speed, level = levelPitch(state.speed);
  state.pitch = approach(state.pitch ?? level, climb + level, PITCH_RATE * dt);
  state.altitude += (state.pitch - level) * state.speed * dt;
  state.north += Math.cos(state.heading) * state.speed * dt;
  state.east += Math.sin(state.heading) * state.speed * dt;
}

/** One step away from the planned track. True once lined up to rejoin it. */
export function flyMission(state: AutonomousAircraft, sortie: Sortie, dt: number, target: AutonomousAircraft | undefined, player: Place | undefined, together: boolean): boolean {
  const mission = sortie.mission;
  if (!mission || mission.recall) return flyHome(state, sortie, dt, together);
  mission.north += mission.northMps * dt;
  mission.east += mission.eastMps * dt;
  const range = target ? Math.hypot(target.north - state.north, target.east - state.east, target.altitude - state.altitude) : Infinity;
  mission.seen = range < RECOGNISE ? mission.seen + dt : mission.seen >= 5 ? mission.seen : 0;
  const visual = range < VISUAL;
  const n = visual ? target!.north : mission.north, e = visual ? target!.east : mission.east;
  const vn = visual ? Math.cos(target!.heading) * target!.speed : mission.northMps, ve = visual ? Math.sin(target!.heading) * target!.speed : mission.eastMps;
  const pace = Math.max(1, Math.hypot(vn, ve)), un = vn / pace, ue = ve / pace;
  if (visual && !mission.side) {
    // Leave the player's side of the target to the player.
    const x = player ? player.north - n : Infinity, z = player ? player.east - e : Infinity;
    mission.side = Math.hypot(x, z) < 5000 && z * un - x * ue < 0 ? 1 : -1;
  }
  const side = (mission.side ?? -1) * ABEAM;
  const slot = { north: n - ue * side - un * ASTERN, east: e + un * side - ue * ASTERN };
  chase(state, { ...slot, altitude: Math.max(MINIMUM_HEIGHT, visual ? target!.altitude : mission.altitude) }, vn, ve, together ? DASH : JOINING, dt);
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
    steer(state, on(-FINAL_RUN, TRANSIT_HEIGHT), Math.hypot(along + FINAL_RUN, across) < 9000 || !together ? RUN_IN : HOME, dt);
    return false;
  }
  steer(state, on(along + 3000, height), RUN_IN, dt);
  if (along < 0) return false;
  if (together && Math.abs(across) < 150 && Math.abs(wrap(state.heading - gate.heading)) < 0.05 && Math.abs(state.altitude - height) < 150) return true;
  mission.inbound = false;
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
    if (off > 60 || Math.abs(wrap(state.heading - leader.heading)) > 0.1 || Math.abs(state.speed - leader.speed) > 8) {
      sortie.joined = 0;
      const place = { north: leader.north - wanted.back * c - wanted.right * s, east: leader.east - wanted.back * s + wanted.right * c, altitude: leader.altitude - wanted.down };
      return chase(state, place, c * leader.speed, s * leader.speed, leader.speed + 50, dt);
    }
    sortie.beside = now;
  }
  sortie.joined = 1;
  const at = sortie.beside;
  for (const axis of ["right", "back", "down"] as const) at[axis] += clamp((wanted[axis] - at[axis]) * 0.5, -8, 8) * dt;
  state.north = leader.north - at.right * s - at.back * c;
  state.east = leader.east + at.right * c - at.back * s;
  state.altitude = leader.altitude - at.down;
  state.heading = wrap(state.heading + wrap(leader.heading - state.heading) * Math.min(1, 3 * dt));
  state.speed = approach(state.speed, leader.speed, 8 * dt);
  state.bank = approach(state.bank ?? 0, bank, ROLL_RATE * dt);
  state.pitch = approach(state.pitch ?? 0, leader.pitch ?? 0, PITCH_RATE * dt);
}
