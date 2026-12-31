import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector.js";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { AIConfiguration } from "./aiAircraftConfiguration";
import type { FlightState } from "./simulation";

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

/** Where every moving part stands. Travels are 0 to 1. Stick and rudder are -1 to 1: right, nose up and right are positive. */
export interface PhantomPose {
  gear: number; flap: number; hook: number; brake: number; fold: number;
  roll: number; pitch: number; yaw: number;
}

/** The player's own controls. The simulation already moves the parts at their own speeds. */
export const phantomPose = (state: Pick<FlightState, "gearPosition" | "flapPosition" | "airbrakePosition" | "aileron" | "elevator" | "rudder">): PhantomPose => ({
  gear: state.gearPosition, flap: state.flapPosition / 2, hook: 0, brake: state.airbrakePosition, fold: 0,
  roll: state.aileron, pitch: state.elevator, yaw: state.rudder,
});

export function bindPhantomPose(nodes: readonly TransformNode[]) {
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

  return ({ gear: gearTravel, flap, hook, brake, fold, roll: stick, pitch, yaw }: PhantomPose) => {
    // The doors clear the wells before the legs start moving, in either direction.
    const gear = clamp((gearTravel - .23) / .77);
    const doors = clamp(gearTravel / .23);
    noseGear(90 * (1 - gear));
    stabilator(Math.max(-9, Math.min(21, pitch * (pitch > 0 ? 21 : 9))));
    rudder(yaw * 24);
    tailhook(-65 * hook);
    for (const wing of wings) {
      const { sign } = wing;
      const roll = stick * sign;
      wing.gear(-sign * 90 * (1 - gear));
      wing.innerDoor(-sign * 90 * doors);
      wing.outerDoor(sign * 98 * doors);
      wing.noseDoor(sign * 92 * doors);
      wing.flap(-sign * 50 * flap);
      wing.leading(sign * 30 * flap);
      wing.tip(sign * 30 * flap);
      wing.aileron(-sign * clamp((16.5 * flap + 20 * roll) / 30) * 30);
      wing.spoiler(sign * 42 * clamp(-roll));
      wing.brake(-sign * 48 * brake);
      wing.fold(sign * 100 * fold);
    }
  };
}

/** Computer-flown aircraft know only their phase of flight, so this gives their parts speeds of their own. */
export function bindPhantomRig(nodes: readonly TransformNode[]) {
  const pose = bindPhantomPose(nodes);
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
    rollPosition = approach(rollPosition, controls.roll, dt * 4);
    pitchPosition = approach(pitchPosition, controls.pitch, dt * 4);
    yawPosition = approach(yawPosition, controls.yaw, dt * 4);
    pose({ ...travel, roll: rollPosition, pitch: pitchPosition, yaw: yawPosition });
  };
}
