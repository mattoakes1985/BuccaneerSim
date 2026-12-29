import type { Scene } from "@babylonjs/core/scene";
import { createPuffs } from "./puffs";
import { BURST_SECONDS, type Burst } from "./shipGuns";

const MOST = 40;
/** Dark puffs where shells have gone off, with a brief flash. */
export function createFlakView(scene: Scene) {
  let puffs: ReturnType<typeof createPuffs> | undefined;
  return (bursts: readonly Burst[], now: number) => {
    const seen = bursts.filter(b => now >= b.at && now - b.at < BURST_SECONDS).slice(-MOST);
    puffs?.mesh.setEnabled(seen.length > 0);
    if (!seen.length || !scene.activeCamera) return;
    puffs ??= createPuffs(scene, "flak", MOST * 2);
    const { x, z } = scene.activeCamera.globalPosition, puff = puffs.begin(x, z);
    for (const b of seen) {
      const age = now - b.at, r = 7 + 5 * Math.sqrt(age);
      puff(b.east - x, b.altitude, b.north - z, r, r, 0.12, 0.12, 0.13, 0.85 * (1 - age / BURST_SECONDS));
      if (age < 0.12) puff(b.east - x, b.altitude, b.north - z, 6, 6, 1, 0.75, 0.35, 1);
    }
    puffs.end();
  };
}
