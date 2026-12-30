/** The two marks on Tain range: an orange pyramid of boards inside a ring of white ones. Built from code; the layout is a game choice. */
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Scene } from "@babylonjs/core/scene";
import { RANGE_MARKS } from "./rangeExercise";
import { Kit } from "./vessels";

const ORANGE = new Color3(0.85, 0.32, 0.05), WHITE = new Color3(0.88, 0.88, 0.84);
const RING_METRES = 60, BOARDS = 20;

/** `ground` takes metres east, then north. */
export function createRangeMarks(scene: Scene, ground: (east: number, north: number) => number): void {
  RANGE_MARKS.forEach(({ north, east }, i) => {
    const kit = new Kit(scene, `range-mark-${i}`), base = ground(east, north);
    for (let step = 0; step < 5; step++) kit.box(14 - 2.6 * step, 2.2, 14 - 2.6 * step, 0, 1.1 + 2.2 * step, 0, step % 2 ? WHITE : ORANGE);
    for (let b = 0; b < BOARDS; b++) {
      const angle = 2 * Math.PI * b / BOARDS, x = RING_METRES * Math.sin(angle), z = RING_METRES * Math.cos(angle);
      // Each board stands on its own piece of ground, and reaches into it so that none floats.
      kit.box(8, 4, 1, x, ground(east + x, north + z) - base + 1, z, WHITE).rotation.y = angle;
    }
    kit.finish();
    kit.root.position.set(east, base, north);
  });
}
