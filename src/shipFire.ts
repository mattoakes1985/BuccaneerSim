import type { Scene } from "@babylonjs/core/scene";
import type { ShipMotion } from "./fleet";
import type { ShipDamage } from "./shipDamage";
import { createPuffs } from "./puffs";

export function createShipFire(scene: Scene) {
  const { mesh, begin, end } = createPuffs(scene, "ship-fire", 110);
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
      // Many small, thin tongues that overlap: pale at the foot, then orange, then a dull red that fades into the smoke.
      for (let i = 0; i < 28; i++) {
        const age = (elapsed * (1.1 + 0.5 * ((i * 0.618) % 1)) + i * 0.29) % 1;
        const reach = 5.5 * ((i * 0.37) % 1) * (1 - 0.6 * age) * intensity;
        const x = ox + Math.cos(i * 9) * reach + age * 3 + Math.sin(elapsed * 7 + i * 5) * age * 1.2,
          z = oz + Math.sin(i * 9) * reach;
        const r = (1.1 + 1.5 * Math.sin(Math.PI * Math.min(1, age * 1.1 + 0.2))) * intensity * (0.8 + 0.2 * Math.sin(elapsed * 19 + i * 7));
        puff(x, deck + age * (9 + 7 * ((i * 0.71) % 1)) * intensity, z, r, 2.1 * r, 1 - 0.35 * age, 0.72 * (1 - age) ** 1.4 + 0.1, 0.3 * (1 - age) ** 4 + 0.02, 0.6 * (1 - age * age));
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
