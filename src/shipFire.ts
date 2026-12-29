import type { Scene } from "@babylonjs/core/scene";
import type { ShipMotion } from "./fleet";
import type { ShipDamage } from "./shipDamage";
import { createPuffs } from "./puffs";

export function createShipFire(scene: Scene) {
  const { mesh, begin, end } = createPuffs(scene, "ship-fire", 80);
  return (ship: (ShipDamage & { motion: ShipMotion }) | undefined, now: number, size: number) => {
    mesh.setEnabled(!!ship && ship.fire > 0);
    if (!ship || !mesh.isEnabled() || !scene.activeCamera) return;
    const { east, north, heading, northMps, eastMps } = ship.motion;
    const puff = begin(east, north);
    for (const second of [false, true]) {
      const elapsed = now - (second ? ship.disabledAt : ship.hitAt);
      if (elapsed < 0) continue;
      const offset = (second ? -16 : 9) * size;
      const ox = Math.sin(heading) * offset,
        oz = Math.cos(heading) * offset;
      const intensity = (second ? 1.25 : 1) * Math.sqrt(size) * Math.min(1, 0.25 + ship.fire);
      const deck = 5 * size;
      for (let i = 0; i < 24; i++) {
        const age = (elapsed + i * 0.53) % 12.72;
        if (age > elapsed) continue;
        const x = ox + (5 - eastMps) * age + Math.sin(i * 9 + age) * (0.95 * age + 2);
        const z = oz + (1 - northMps) * age + Math.cos(i * 5 + age) * (0.95 * age + 2);
        const r = (9 + age * 2.2 + Math.sin(i * 47) * 4) * intensity;
        const c = 0.11 + 0.018 * age + 0.065 * Math.sin(i * 321);
        puff(x, deck + age * 7.8, z, r, r * 0.86, c * 1.1, c, c * 0.98, (1 - age / 12.72) * 0.93);
      }
      for (let i = 0; i < 13; i++) {
        const age = (elapsed * 1.07 + i * 0.29) % 1;
        const x = ox + Math.cos(i * 9) * 5 * intensity + age * 3,
          z = oz + Math.sin(i * 9) * 5 * intensity;
        const r = (1 - age) * intensity;
        puff(x, deck + age * 15 * intensity, z, 5 * r, 9 * r, 1, 0.16 + 0.58 * r * r, 0.026, Math.min(1, r));
      }
      if (elapsed < 1.2) {
        const r = (7 + elapsed * 22) * intensity;
        puff(ox, deck + elapsed * 11, oz, r, r, 1, 0.47, 0.09, 1 - elapsed / 1.2);
        puff(ox, deck + elapsed * 10, oz, r * 0.65, r * 0.65, 1, 1, 0.78, Math.max(0, 1 - elapsed * 2));
      }
    }
    end();
  };
}
