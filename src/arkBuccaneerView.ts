import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { bindAirframe } from "./airframe";
import { hookDown, wingFold } from "./arkBuccaneer";
import type { AutonomousAircraft } from "./autonomousAircraft";
import { createTailhook } from "./carrierView";
import { STAND_HEIGHT } from "./parked";
import { createAircraftShadow } from "./shadow";
import { SUN_TOWARD } from "./sun";

const VISIBLE_METRES = 12_000, SHADOW_METRES = 3000;
/** Main wheels sit this far behind the body origin, so a raised nose lifts it. */
const WHEELS_AFT = 1.24;
const STEADY = { elevator: 0, aileron: 0, rudder: 0, airbrakePosition: 0 };

/** Ark Royal's own Buccaneer, or one that is only flying past, drawn with the player's model. Call before the player's copy is animated. */
export function createArkBuccaneerView(scene: Scene, container: AssetContainer, mountYaw: number, mountOffset: Vector3, ground: (x: number, z: number) => number) {
  const body = new TransformNode("ark-buccaneer", scene), mount = new TransformNode("ark-buccaneer-mount", scene);
  for (const root of container.rootNodes) root.clone("ark-buccaneer-model", mount);
  mount.rotation.y = mountYaw;
  mount.position.copyFrom(mountOffset);
  mount.parent = body;
  const parts = body.getChildTransformNodes();
  // Cloning prefixes each part with its parent's name.
  for (const node of parts) node.name = node.name.split(".").pop()!;
  const animate = bindAirframe(parts), hook = createTailhook(scene, body);
  const shade = new TransformNode("ark-buccaneer-shade", scene);
  shade.parent = body;
  body.setEnabled(false);
  let drawShadow: ((aircraft: TransformNode) => void) | undefined, rolled = 0, drawnAt: number | undefined;

  return (state: AutonomousAircraft | undefined, eye: Vector3, seconds: number) => {
    const distance = state ? Math.hypot(state.east - eye.x, state.north - eye.z, state.altitude - eye.y) : Infinity;
    body.setEnabled(distance < VISIBLE_METRES);
    if (!state || distance >= VISIBLE_METRES) return;
    const { sortie } = state, fold = sortie ? wingFold(sortie) : 0, pitch = state.pitch ?? 0, standing = !!sortie && (sortie.leg !== "air" || sortie.wait > 0);
    rolled += standing || state.gear === 1 ? state.speed * Math.max(0, Math.min(0.1, seconds - (drawnAt ?? seconds))) : 0;
    drawnAt = seconds;
    body.position.copyFromFloats(state.east, state.altitude + STAND_HEIGHT + WHEELS_AFT * Math.sin(Math.max(0, pitch)), state.north);
    body.rotationQuaternion = Quaternion.RotationYawPitchRoll(state.heading, -pitch, -(state.bank ?? 0));
    const slow = state.phase === "takeoff" ? 2 : state.phase === "approach" || state.phase === "landing" ? 4 : 0;
    const wheel = { compression: 0.1, rollingMetres: rolled, steer: 0 };
    animate({
      ...STEADY, simulationTime: seconds, engineSpool: sortie?.leg === "parked" ? 0 : standing ? 0.2 : 0.8, flapPosition: slow,
      // Wheels are simply there or not; nobody is close enough to watch them fold.
      gearPosition: (state.gear ?? 1) > 0.5 ? 1 : 0, wheels: [wheel, wheel, wheel],
      carrier: { phase: "flying", hook: false, hookPosition: 0, elapsed: 0, wingFold: { selected: fold > 0, position: fold } },
    });
    hook(sortie && hookDown(sortie) ? 1 : 0);
    if (distance < SHADOW_METRES) {
      drawShadow ??= createAircraftShadow(scene, ground, new Vector3(-SUN_TOWARD[0], -SUN_TOWARD[1], -SUN_TOWARD[2]));
      // The shared outline has spread wings.
      shade.scaling.x = 1 - 0.55 * fold;
      drawShadow(shade);
    }
  };
}
