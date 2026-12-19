/** Buccaneers parked on the Lossiemouth apron (invented layout), noses towards the runway, gear down. */
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { runwayPoint, runwayHeading } from "./airfield";

/** Height of the body origin above the ground when standing on the gear. */
const STAND_HEIGHT = 2.5;
const SPOTS: ReadonlyArray<{ along: number; across: number; turn: number }> = [
  { along: -190, across: 205, turn: 0.12 }, { along: -140, across: 232, turn: -0.2 }, { along: -95, across: 208, turn: 0.3 },
  { along: -40, across: 236, turn: 0.05 }, { along: 55, across: 206, turn: -0.15 }, { along: 105, across: 234, turn: 0.22 },
  { along: 155, across: 207, turn: -0.3 }, { along: 195, across: 238, turn: 0.1 },
];

export function createParkedBuccaneers(
  scene: Scene, container: AssetContainer, mountYaw: number, mountOffset: Vector3, ground: (x: number, z: number) => number,
): TransformNode[] {
  const parked: TransformNode[] = [];
  SPOTS.forEach((spot, n) => {
    const body = new TransformNode(`parked-buccaneer-${n}`, scene);
    const mount = new TransformNode(`parked-buccaneer-mount-${n}`, scene);
    // Clones share the geometry; the whole hierarchy comes with each root.
    for (const root of container.rootNodes) root.clone(`${root.name}-parked-${n}`, mount);
    mount.rotation.y = mountYaw;
    mount.position.copyFrom(mountOffset);
    mount.parent = body;
    const p = runwayPoint(spot.along, spot.across);
    body.position.copyFromFloats(p.x, ground(p.x, p.z) + STAND_HEIGHT, p.z);
    // Nose towards the runway, which is the -across direction of the runway frame.
    const heading = runwayHeading() - Math.PI / 2 + spot.turn;
    const forward = new Vector3(Math.sin(heading), 0, Math.cos(heading));
    body.rotationQuaternion = Quaternion.FromLookDirectionLH(forward.scale(-1), Vector3.Up());
    parked.push(body);
  });
  return parked;
}
