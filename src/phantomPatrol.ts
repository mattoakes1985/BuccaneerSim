import type { AutonomousAircraft } from "./autonomousAircraft.ts";
import { createSortie, createSortieAircraft, stepSortie } from "./aiSortie.ts";
import { createLossiemouthSortie } from "./lossiemouthSortie.ts";
export const PHANTOM_PATROL_ID = "aircraft:phantom-patrol-1";
export const PHANTOM_WINGMAN_ID = "aircraft:phantom-patrol-2";
/** Left echelon: clear of the leader's break to the right. Spacing is a provisional visual choice. */
const LEFT_ECHELON = { right: -17, back: 20, down: 1.5 };

/** Leader and wingman, parked at Lossiemouth. `elapsedSeconds` starts them that far into the sortie. */
export function createPhantomPair(elapsedSeconds = 0): [AutonomousAircraft, AutonomousAircraft] {
  const leader = createSortieAircraft("phantom-fgr2", createSortie(createLossiemouthSortie(0), 20, PHANTOM_WINGMAN_ID));
  // The wingman breaks later, which puts it about a mile behind on final.
  const wingman = createSortieAircraft("phantom-fgr2", createSortie(createLossiemouthSortie(1, 1100), 20, PHANTOM_PATROL_ID, LEFT_ECHELON));
  const find = (id: string) => id === PHANTOM_PATROL_ID ? leader : wingman;
  const step = 1 / 30;
  for (let t = 0; t < Math.min(elapsedSeconds, 3600); t += step) {
    stepSortie(leader, step, undefined, find);
    stepSortie(wingman, step, undefined, find);
  }
  return [leader, wingman];
}
