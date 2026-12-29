import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector.js";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode.js";
import type { FlightState } from "./simulation.ts";

const DEG = Math.PI / 180;

// AP 101B-1202-1A, cover 2, section 3, chapter 4A, table 2. The selector
// markings in FLAP_SETTINGS differ slightly from the actual rigging angles.
const mainFlap = [0, 16, 31, 44.25, 44.25];
const droop = [0, 10, 20, 10, 24.5];
const tailFlap = [0, 11, 22, 11, 26];

function atDetent(values: number[], position: number): number {
  const i = Math.floor(position);
  return values[i] + (values[Math.ceil(position)] - values[i]) * (position - i);
}

function travel(t: number): number {
  const u = Math.max(0, Math.min(1, t));
  return u * u * (3 - 2 * u);
}

/** The parts of a flight that move the airframe, so other aircraft can use it too. */
export type AirframePose = Pick<FlightState, "simulationTime" | "engineSpool" | "elevator" | "aileron" | "rudder" | "airbrakePosition"
  | "flapPosition" | "gearPosition" | "wheels" | "carrier">;

/** Bind only the live hierarchy, after the parked aircraft have been cloned. */
export function bindAirframe(nodes: TransformNode[]): (state: AirframePose, bayPosition?: number) => void {
  const byName = new Map(nodes.map(node => [node.name, node]));
  function part(name: string) {
    const node = byName.get(name);
    if (!node) throw new Error(`Missing Buccaneer hinge: ${name}`);
    return node;
  }
  function hinge(name: string, x: number, y: number, z: number) {
    const node = part(name);
    // Hinge axes are specified in right/up/forward. The glTF root mirrors X,
    // so the axial vector for a local rotation has its Y and Z signs reversed.
    const axis = new Vector3(x, -y, -z).normalize();
    const rotation = node.rotationQuaternion = Quaternion.Identity();
    const restY = node.position.y;
    return (degrees: number, lift = 0) => {
      Quaternion.RotationAxisToRef(axis, degrees * DEG, rotation);
      node.position.y = restY + lift;
    };
  }

  const bay = hinge("bombBay", 0, 0, 1);
  const pitch = hinge("tailplane", 1, 0, 0);
  const rudder = hinge("rudder", 0, 1, -.39);
  const jack = part("crosshead");
  const jackRestZ = jack.position.z;
  const noseLeg = hinge("noseLeg", 1, 0, 0);
  const noseDoor = hinge("noseDoor", 0, .04, 1);
  const noseFork = hinge("noseFork", 0, 1, 0);
  const noseWheel = hinge("noseWheel", 1, 0, 0);
  let fanDegrees = 0, lastTime = 0;
  const sides = (["L", "R"] as const).map((side, i) => {
    const s = i === 0 ? -1 : 1;
    // Move the blur from behind the parked blades to just ahead of them.
    part("fan" + side).position.z = 2.613;
    return {
      s, index: i + 1,
      fan: hinge("fan" + side, 0, 0, 1),
      fold: hinge("wingFold" + side, 0, 0, 1),
      flap: hinge("flap" + side, 1, .013 * s, -.325 * s),
      outerFlap: hinge("outerFlap" + side, 1, .013 * s, -.325 * s),
      aileron: hinge("aileron" + side, 1, .013 * s, -.325 * s),
      tail: hinge("tailFlap" + side, 1, .056 * s, -.302 * s),
      brake: hinge("brake" + side, 0, 1, 0),
      link: hinge("link" + side, 0, 1, 0),
      rod: part("link" + side),
      piston: part("piston" + side),
      leg: hinge("leg" + side, 0, 0, 1),
      fork: hinge("fork" + side, 1, 0, 0),
      wheel: hinge("wheel" + side, 1, 0, 0),
      door: hinge("door" + side, .02 * s, .081, 1),
    };
  });

  return (state, bayPosition = 0) => {
    bay(180 * travel(bayPosition));
    // Integrate a visual alias of shaft speed. Idle is still running.
    const dt = state.simulationTime - lastTime;
    fanDegrees = dt < 0 ? 0 : (fanDegrees + dt * (48 + 225 * state.engineSpool)) % 360;
    lastTime = state.simulationTime;
    // Positive pitch raises the trailing edge. Trim is already in elevator.
    pitch(state.elevator * (state.elevator >= 0 ? 19 : 8));
    rudder(-30 * state.rudder);
    // The single jack drives both petals. Solve each telescoping link from
    // the moving crosshead to its clevis, 805 mm aft of the open end.
    const opening = 72 * state.airbrakePosition;
    const sin = Math.sin(opening * DEG), cos = Math.cos(opening * DEG);
    jack.position.z = jackRestZ - .32 * state.airbrakePosition;
    const reach = .39 * (1 - cos) + .805 * sin;
    const aft = 8.345 + .39 * sin + .805 * cos + jack.position.z;
    const linkAngle = Math.atan2(reach, aft) / DEG;
    const f = state.flapPosition;
    const retract = 1 - state.gearPosition;
    const main = travel(retract / .97);
    const nose = travel(retract / .83);
    const front = state.wheels[0];
    noseLeg(87 * nose);
    noseDoor(-99 * travel((retract - .66) / .34));
    noseFork(front.steer / DEG, (front.compression - .101) * (1 - nose));
    noseWheel(front.rollingMetres / (.326 * DEG));
    for (const side of sides) {
      const { s, index } = side;
      side.fan(fanDegrees);
      side.fold(s * 120 * travel(state.carrier?.wingFold?.position ?? 0));
      const flap = -atDetent(mainFlap, f);
      side.flap(flap);
      side.outerFlap(flap);
      side.aileron(s * 12.5 * state.aileron - atDetent(droop, f));
      side.tail(atDetent(tailFlap, f));
      side.brake(-s * opening);
      side.link(-s * linkAngle);
      side.rod.scaling.z = Math.hypot(reach, aft) / .5;
      // Chapter 5, paras 20, 28, 46–47. The fork folds aft as the leg
      // swings inboard. Linkage curves are fitted to this mesh, reversible
      // from any position. Only the nose door moves ahead of its leg.
      const wheel = state.wheels[index];
      side.leg(-62 * s * main, .064 * main);
      // Shortening linkage pulls the fork up the leg to clear the inboard
      // lip. The source port and starboard struts sit 4 cm off symmetry.
      const stroke = (s < 0 ? .66 : .62) * main + .18 * Math.sin(Math.PI * main);
      const lift = stroke + .135 * main + (wheel.compression - .10) * (1 - main);
      side.piston.scaling.y = (.82 - lift) / .82;
      side.fork(38 * main, lift);
      side.wheel(wheel.rollingMetres / (.476 * DEG));
      side.door(-s * (76 * main + 14 * travel((retract - .72) / .28)));
    }
  };
}
