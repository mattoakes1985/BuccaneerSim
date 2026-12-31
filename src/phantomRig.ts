import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector.js";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { AIConfiguration } from "./aiAircraftConfiguration";

export interface PhantomControls {
  roll: number;
  pitch: number;
  yaw: number;
  hookDown: boolean;
  speedBrake: boolean;
  wingsFolded: boolean;
}

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const approach = (current: number, target: number, travel: number) =>
  current + Math.sign(target - current) * Math.min(Math.abs(target - current), travel);

export function bindPhantomRig(nodes: readonly TransformNode[]) {
  const byName = new Map(nodes.map(node => [node.name.split(".").pop()!, node]));
  const hinge = (name: string, x: number, y: number, z: number) => {
    const node = byName.get(name);
    const axis = new Vector3(x, y, z).normalize();
    const rotation = Quaternion.Identity();
    if (!node) throw new Error(`Phantom rig is missing ${name}`);
    node.rotationQuaternion = rotation;
    return (angle: number) => Quaternion.RotationAxisToRef(axis, angle * Math.PI / 180, rotation);
  };

  const rudder = hinge("rudder", 0, 1, -.18);
  const stabilator = hinge("stabilator", 1, 0, 0);
  const tailhook = hinge("hook", 1, 0, 0);
  const noseGear = hinge("noseGear", 1, 0, 0);
  const wings = ([["L", 1], ["R", -1]] as const).map(([side, sign]) => ({
    sign,
    flap: hinge("flap" + side, sign, -.02, -.275),
    leading: hinge("leadingFlap" + side, sign, -.01, -1.27),
    tip: hinge("tipFlap" + side, sign, .22, -1.36),
    aileron: hinge("aileron" + side, sign, -.02, -.275),
    spoiler: hinge("spoiler" + side, sign, -.02, -.275),
    brake: hinge("brake" + side, sign, .03, 0),
    fold: hinge("fold" + side, 0, 0, 1),
    gear: hinge("mainGear" + side, 0, 0, 1),
    innerDoor: hinge("mainDoorInner" + side, 0, 0, 1),
    outerDoor: hinge("mainDoorOuter" + side, 0, 0, 1),
    noseDoor: hinge("noseDoor" + side, 0, 0, 1),
  }));

  let rollPosition = 0, pitchPosition = 0, yawPosition = 0;
  let travel: { gear: number; flap: number; hook: number; brake: number; fold: number } | undefined;
  return (config: AIConfiguration, controls: PhantomControls, dt: number, gearPosition?: number) => {
    const gearTarget = Number(config.gearDown);
    const flapTarget = config.flapSetting === "landing" ? 1 : config.flapSetting === "takeoff" ? .5 : 0;
    const hookTarget = Number(controls.hookDown);
    const brakeTarget = Number(controls.speedBrake);
    const foldTarget = Number(controls.wingsFolded);
    travel ??= { gear: gearTarget, flap: flapTarget, hook: hookTarget, brake: brakeTarget, fold: foldTarget };
    travel.gear = gearPosition ?? approach(travel.gear, gearTarget, dt / 3.2);
    travel.flap = approach(travel.flap, flapTarget, dt / 2);
    travel.hook = approach(travel.hook, hookTarget, dt / 1.4);
    travel.brake = approach(travel.brake, brakeTarget, dt / 1.2);
    travel.fold = approach(travel.fold, foldTarget, dt / 3.5);

    // The doors clear the wells before the legs start moving, in either direction.
    const gear = clamp((travel.gear - .23) / .77);
    const doors = clamp(travel.gear / .23);
    noseGear(90 * (1 - gear));
    rollPosition = approach(rollPosition, controls.roll, dt * 4);
    pitchPosition = approach(pitchPosition, controls.pitch, dt * 4);
    yawPosition = approach(yawPosition, controls.yaw, dt * 4);
    stabilator(pitchPosition * 16);
    rudder(yawPosition * 24);
    tailhook(-65 * travel.hook);
    for (const wing of wings) {
      const { sign } = wing;
      const roll = rollPosition * sign;
      wing.gear(-sign * 90 * (1 - gear));
      wing.innerDoor(-sign * 90 * doors);
      wing.outerDoor(sign * 98 * doors);
      wing.noseDoor(sign * 92 * doors);
      wing.flap(-sign * 50 * travel.flap);
      wing.leading(sign * 30 * travel.flap);
      wing.tip(sign * 30 * travel.flap);
      wing.aileron(-sign * clamp((16.5 * travel.flap + 20 * roll) / 30) * 30);
      wing.spoiler(sign * 42 * clamp(-roll));
      wing.brake(-sign * 48 * travel.brake);
      wing.fold(sign * 100 * travel.fold);
    }
  };
}
