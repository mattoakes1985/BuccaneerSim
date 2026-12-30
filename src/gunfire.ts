/**
 * What being shot at looks and feels like. Tracer from her light guns, which is for show and never hits,
 * and how hard and how loud each real burst from `shipGuns.ts` is at the aircraft. Changes no damage.
 * Sourced: she carried many 37 mm guns (see shipGuns.ts). Provisional: every figure here.
 */
import type { FlightState } from "./simulation.ts";
import type { ShipGuns } from "./shipGuns.ts";

export interface Round { north: number; east: number; altitude: number; northMps: number; eastMps: number; climbMps: number; at: number; until: number }
const ROUND_MPS = 850, ROUNDS_PER_SECOND = 13, RANGE_METRES = 7000;
/** How long the puff lasts where a tracer round destroys itself. */
export const PUFF_SECONDS = 2.5;
const FELT_METRES = 260, HEARD_METRES = 900, SOUND_MPS = 340;

export function createGunfire(random: () => number = Math.random) {
  let rounds: Round[] = [], due = 0, last = NaN;
  const state = { rounds: rounds as readonly Round[], /** 0 to 1, for shaking the view. */ jolt: 0, /** This frame's bursts: how loud, 0 to 1, and how long until the sound arrives. */ heard: [] as { loudness: number; delay: number }[] };
  return {
    state,
    /** Once a frame. `now` is the flight clock, so nothing moves while paused. */
    step(guns: readonly ShipGuns[], flight: FlightState, now: number) {
      const seconds = Math.max(0, Math.min(0.25, now - last || 0)), from = last;
      last = now;
      state.heard = [];
      state.jolt *= Math.exp(-seconds / 0.3);
      rounds = rounds.filter(r => now < r.until + PUFF_SECONDS);
      state.rounds = rounds;
      if (!seconds || flight.lost) return state;
      const { x: north, y: east } = flight.positionNed, altitude = -flight.positionNed.z, v = flight.velocityNed;
      for (const { bursts, engaging, muzzle } of guns) {
        for (const b of bursts) if (b.at > from && b.at <= now) {
          const range = Math.hypot(b.north - north, b.east - east, b.altitude - altitude);
          if (range < FELT_METRES && !b.splash) state.jolt = Math.min(1, state.jolt + (1 - range / FELT_METRES) ** 1.5);
          if (range < HEARD_METRES) state.heard.push({ loudness: (1 - range / HEARD_METRES) ** 2, delay: range / SOUND_MPS });
        }
        const gun = muzzle(), range = Math.hypot(gun.north - north, gun.east - east, gun.altitude - altitude);
        if (!engaging(now) || flight.onGround || range > RANGE_METRES || range < 100) { due = 0; continue; }
        for (due += seconds * ROUNDS_PER_SECOND; due >= 1; due--) {
          // Laid to pass 15 to 60 m from the aircraft, then destroyed somewhere short of it or beyond.
          const flightTime = range / ROUND_MPS, turn = 2 * Math.PI * random(), miss = 15 + 45 * random();
          const aim = [north + v.x * flightTime + miss * Math.cos(turn), east + v.y * flightTime + miss * Math.sin(turn), Math.max(3, altitude - v.z * flightTime + miss * (random() - 0.5))];
          const [n, e, up] = [aim[0] - gun.north, aim[1] - gun.east, aim[2] - gun.altitude], length = Math.hypot(n, e, up);
          rounds.push({ ...gun, northMps: n / length * ROUND_MPS, eastMps: e / length * ROUND_MPS, climbMps: up / length * ROUND_MPS,
            at: now, until: now + Math.max(0.2, (length - 300 + 1100 * random()) / ROUND_MPS) });
        }
      }
      return state;
    },
  };
}

/** Where a round is, or where it ended. */
export function roundAt(r: Round, now: number) {
  const t = Math.min(now, r.until) - r.at;
  return { north: r.north + r.northMps * t, east: r.east + r.eastMps * t, altitude: r.altitude + r.climbMps * t };
}
