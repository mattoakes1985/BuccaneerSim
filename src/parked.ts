/** Static aircraft on the selected manifests’ apron stands. */
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import type { Airfield } from "./airfieldGeometry";
import { standType } from "./visitorTypes";

/** Height of the body origin above the ground when standing on the gear. */
export const STAND_HEIGHT = 2.48;

export function createParkedBuccaneers(
  scene: Scene, field: Airfield, container: AssetContainer, mountYaw: number, mountOffset: Vector3, ground: (x: number, z: number) => number,
): TransformNode[] {
  const parked: TransformNode[] = [];
  field.stands.forEach(({ position: [x, z], heading, type }, n) => {
    if (standType(field.id, n, type) !== "buccaneer") return;
    const body = new TransformNode(`parked-${field.id}-buccaneer-${n}`, scene);
    const mount = new TransformNode(`parked-${field.id}-buccaneer-mount-${n}`, scene);
    // Clones share the geometry; the whole hierarchy comes with each root.
    for (const root of container.rootNodes) root.clone(`${root.name}-parked-${n}`, mount);
    mount.rotation.y = mountYaw;
    mount.position.copyFrom(mountOffset);
    mount.parent = body;
    body.position.copyFromFloats(x, ground(x, z) + STAND_HEIGHT, z);
    const forward = new Vector3(Math.sin(heading), 0, Math.cos(heading));
    body.rotationQuaternion = Quaternion.FromLookDirectionLH(forward.scale(-1), Vector3.Up());
    parked.push(body);
  });
  return parked;
}
