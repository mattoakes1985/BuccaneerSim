import type { Scene } from "@babylonjs/core/scene";
import { createPuffs } from "./puffs";
import { PUFF_SECONDS, roundAt, type Round } from "./gunfire";
import { BURST_SECONDS, type Burst } from "./shipGuns";
import type { FlightState } from "./simulation";

const BURSTS = 40, ROUNDS = 150;
/** Tracer, dark puffs where shells have gone off, each with a brief flash, and the splash or fire of a crash. */
export function createFlakView(scene: Scene) {
  let puffs: ReturnType<typeof createPuffs> | undefined, lostAt = NaN;
  return (bursts: readonly Burst[], rounds: readonly Round[], flight: FlightState, now: number) => {
    const seen = bursts.filter(b => now >= b.at && now - b.at < BURST_SECONDS).slice(-BURSTS);
    if (!flight.lost) lostAt = NaN;
    else if (isNaN(lostAt)) lostAt = now;
    const any = seen.length > 0 || rounds.length > 0 || !!flight.lost;
    puffs?.mesh.setEnabled(any);
    if (!any || !scene.activeCamera) return;
    puffs ??= createPuffs(scene, "flak", BURSTS * 2 + ROUNDS + 24);
    const { x, y, z } = scene.activeCamera.globalPosition, puff = puffs.begin(x, z);
    for (const b of seen) {
      const age = now - b.at, r = 7 + 5 * Math.sqrt(age);
      if (b.splash) {
        // A white column that rises and falls back.
        if (age < 2.5) puff(b.east - x, 9 * Math.sin(Math.PI * age / 2.5), b.north - z, 3 + age, 11 * Math.sin(Math.PI * Math.min(1, age / 2.5 + 0.1)) + 1, 0.88, 0.92, 0.95, 0.8 * (1 - age / 2.5));
        continue;
      }
      puff(b.east - x, b.altitude, b.north - z, r, r, 0.12, 0.12, 0.13, 0.85 * (1 - age / BURST_SECONDS));
      if (age < 0.12) puff(b.east - x, b.altitude, b.north - z, 14, 14, 1, 0.75, 0.35, 1);
    }
    for (const r of rounds.slice(-ROUNDS)) {
      const p = roundAt(r, now), age = now - r.until;
      if (age > 0) {
        const size = 2.5 + 3 * Math.sqrt(age);
        puff(p.east - x, p.altitude, p.north - z, size, size, 0.2, 0.2, 0.21, 0.7 * (1 - age / PUFF_SECONDS));
        continue;
      }
      const tail = roundAt(r, Math.max(r.at, now - 0.05));
      // Never thinner than a couple of pixels, or distant tracer would vanish.
      const width = Math.max(0.35, 0.002 * Math.hypot(p.east - x, p.altitude - y, p.north - z));
      puffs.streak([tail.east - x, tail.altitude, tail.north - z], [p.east - x, p.altitude, p.north - z], y, width, 1, 0.55, 0.3, 1);
    }
    if (flight.lost) {
      const age = now - lostAt, sea = flight.lost !== "ground", { x: north, y: east } = flight.positionNed, base = flight.altitudeMeters;
      for (let i = 0; i < 24; i++) {
        const out = (1.5 + (i * 7) % 8) * Math.min(1.5, age + 0.3), turn = i * 2.4, r = (1.6 + 0.4 * ((i * 5) % 7)) * (0.7 + age * 0.45);
        const up = Math.max(0, (5 + (i * 11) % 17) * age - (sea ? 5 : 1) * age * age), shade = sea ? 0.9 : 0.12 + 0.03 * (i % 4), hot = !sea && i % 3 === 0 && age < 1.4;
        puff(east - x + out * Math.cos(turn), base + up, north - z + out * Math.sin(turn), r, r * 1.2, hot ? 1 : shade, hot ? 0.5 : shade, hot ? 0.12 : shade * 1.03, 0.75 * Math.max(0, 1 - age / 6));
      }
    }
    puffs.end();
  };
}
