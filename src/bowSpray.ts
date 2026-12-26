import type { Scene } from "@babylonjs/core/scene";
import type { Atmosphere } from "./atmosphere";
import { createPuffs } from "./puffs";
import { bowHeight, seas } from "./sea";

// Lift two fans of mist from the stem. Spray travels aft relative to the ship,
// falls under gravity and fades as the vessel slows or recedes.
export function createBowSpray(scene: Scene, air: Atmosphere, length: number, beam: number) {
  let batch: ReturnType<typeof createPuffs> | undefined;
  return (east: number, north: number, heading: number, speed: number) => {
    const eye = scene.activeCamera?.position;
    const d = eye ? Math.hypot(eye.x - east, eye.y, eye.z - north) : Infinity;
    if (d > 1300 || speed < .1) {
      batch?.mesh.setEnabled(false);
      return;
    }
    const s = Math.sin(heading), c = Math.cos(heading);
    const x = east + s * length * .49, z = north + c * length * .49;
    const now = air.seconds, state = seas[air.sea];
    const y = bowHeight(x, z, now, air.sea);
    const pressure = Math.min(1.5, speed / 8) * state.spray;
    const strength = pressure * Math.max(.25, 1 + y * .35);
    const fade = Math.min(1, (1300 - d) / 650) * Math.min(1, strength);
    batch ??= createPuffs(scene, "bow-spray", 64);
    batch.mesh.setEnabled(true);
    const puff = batch.begin(x, z);
    for (let i = 0; i < 64; i++) {
      const side = i % 2 ? 1 : -1;
      const launch = (3.5 + 1.6 * Math.sin(i * 15)) * Math.sqrt(strength);
      const duration = 2 * launch / 9.81;
      const t = (now / (0.68 + 0.22 * Math.cos(i * 7)) + i * .618) % 1;
      const age = t * duration;
      const back = Math.max(0, speed * age + beam * (.16 + .14 * Math.sin(i * 9)));
      const across = side * (Math.min(beam * .48, back * .77) + age * (3 + Math.sin(i * 37)));
      const h = y + .2 + launch * age - 4.905 * age * age;
      const size = (.6 + t * 1.4) * (.7 + beam * .025);
      puff(across * c - back * s, h, -across * s - back * c, size, size * .76,
        .83, .91, .95, fade * .58 * Math.sin(t * Math.PI));
    }
    batch.end();
  };
}
