/** Ark Royal training deck. Local x is starboard, z is forward. All distances in metres.
 * See docs/carrier.md for the reference layout and game tuning. */
import { shipMotion, type ShipMotion } from "./fleet.ts";
import type { FlightState, Vec3 } from "./simulation.ts";

export const SCALE = 1.2;
export const DECK = 17 * SCALE;
export const ANGLE = (8.5 * Math.PI) / 180;
export const GLIDE = Math.tan((3.5 * Math.PI) / 180);
export const CAT_X = 6 * SCALE,
  CAT_START = 16 * SCALE,
  CAT_END = 103 * SCALE;
export const ISLAND = { x: 22, z: 6, width: 9, length: 55 };
export const CLOSURE = 55;
export const EXIT_SPEED = 69; // relative to deck
export const WIRE_HALF = 14 * SCALE;
export const WIRES = [-24, -12, 0, 12].map((z) => z * SCALE);
export const AIM = { x: 2 * SCALE, z: -65 * SCALE }; // third wire
export const FOOTPRINT = [
  [-9, -122],
  [18, -122],
  [21, -112],
  [21, -65],
  [24, -60],
  [24, 42],
  [19, 50],
  [16, 93],
  [12, 123],
  [-10, 123],
  [-13, 110],
  [-15, 70],
  [-32, 63],
  [-32, 34],
  [-27, 21],
  [-27, -23],
  [-20, -34],
  [-19, -90],
  [-13, -116],
].map(([x, z]) => [x * SCALE, z * SCALE]);

const route = { north0: 23_000, east0: 1000, heading0: 0, speedMps: 12, radiusMetres: 12000 };
export const yawRate = route.speedMps / route.radiusMetres;
export const carrierPose = (seconds: number) => shipMotion(route, seconds);
const sin = Math.sin(ANGLE),
  cos = Math.cos(ANGLE);

export function deckPoint(ship: ShipMotion, x: number, z: number) {
  return {
    x: ship.north + z * Math.cos(ship.heading) - x * Math.sin(ship.heading),
    y: ship.east + z * Math.sin(ship.heading) + x * Math.cos(ship.heading),
  };
}

export function localPoint(ship: ShipMotion, p: Pick<Vec3, "x" | "y">) {
  const n = p.x - ship.north,
    e = p.y - ship.east;
  return {
    x: e * Math.cos(ship.heading) - n * Math.sin(ship.heading),
    z: n * Math.cos(ship.heading) + e * Math.sin(ship.heading),
  };
}

export function deckVelocity(ship: ShipMotion, p: Pick<Vec3, "x" | "y">) {
  return { x: ship.northMps - yawRate * (p.y - ship.east), y: ship.eastMps + yawRate * (p.x - ship.north) };
}

export function overDeck(ship: ShipMotion, north: number, east: number): boolean {
  if (Math.abs(north - ship.north) > 160 || Math.abs(east - ship.east) > 160) return false;
  const { x, z } = localPoint(ship, { x: north, y: east });
  let inside = false;
  let [ax, az] = FOOTPRINT.at(-1)!;
  for (const [bx, bz] of FOOTPRINT) {
    if (az > z !== bz > z && x < ax + ((bx - ax) * (z - az)) / (bz - az)) inside = !inside;
    ax = bx;
    az = bz;
  }
  return inside;
}

export function landingPoint(across: number, along: number) {
  return { x: AIM.x + across * cos - along * sin, z: AIM.z + along * cos + across * sin };
}

export function landingOffset(ship: ShipMotion, p: Pick<Vec3, "x" | "y">) {
  const { x, z } = localPoint(ship, p);
  return { across: (x - AIM.x) * cos + (z - AIM.z) * sin, along: (z - AIM.z) * cos - (x - AIM.x) * sin };
}

export type CarrierStart = "deck" | "approach";
type Phase = "ready" | "power" | "launch" | "flying" | "bolter" | "arrest" | "stopped" | "miss";
export interface CarrierState {
  phase: Phase;
  hook: boolean;
  hookPosition: number;
  run?: {
    wire: number;
    across: number;
    along: number;
    speed: number;
    height: number;
    pitch: number;
    yaw: number;
    roll: number;
  };
  elapsed: number;
}

export function carrierAction(state: FlightState): FlightState {
  const c = state.carrier;
  if (!c) return state;
  if (c.phase === "ready") return { ...state, throttle: 1, carrier: { ...c, phase: "power" } };
  if (c.phase === "flying" || c.phase === "bolter") return { ...state, carrier: { ...c, hook: !c.hook } };
  return state;
}

// Aim ahead of the moving ship. Fly a constant inertial heading during the initial descent.
export function finalApproach() {
  const seconds = 24;
  const ship = carrierPose(seconds);
  const target = deckPoint(ship, AIM.x, AIM.z);
  const heading = ship.heading - ANGLE;
  const vx = ship.northMps + CLOSURE * Math.cos(heading),
    vy = ship.eastMps + CLOSURE * Math.sin(heading);
  const sink = CLOSURE * GLIDE;
  return {
    northMetres: target.x - vx * seconds,
    eastMetres: target.y - vy * seconds,
    altitudeMetres: DECK + 2.58 + seconds * sink,
    headingRadians: Math.atan2(vy, vx),
    speedMps: Math.hypot(vx, vy, sink),
    descent: Math.atan2(sink, Math.hypot(vx, vy)),
  };
}

export function hookTip(state: FlightState) {
  const ship = carrierPose(state.simulationTime);
  const pitch = state.pitchRadians,
    yaw = state.headingRadians;
  const reach = 6.7 * Math.cos(pitch) + 2.7 * Math.sin(pitch);
  const offset = landingOffset(ship, {
    x: state.positionNed.x - reach * Math.cos(yaw),
    y: state.positionNed.y - reach * Math.sin(yaw),
  });
  return { ...offset, height: state.altitudeMeters - DECK - 6.7 * Math.sin(pitch) - 2.7 * Math.cos(pitch) };
}

/** Detect crossing, including when a wire falls between two ticks. Never catch on an overflight or in reverse. */
export function recovery(previous: FlightState, next: FlightState, c: CarrierState): CarrierState {
  const ship = carrierPose(next.simulationTime);
  const { across, along } = landingOffset(ship, next.positionNed);
  // Conservative hull and bridge volumes, including clearance for a wing.
  // Use the previous height at the ramp before the gear backstop can lift the aircraft onto the deck.
  const point = localPoint(ship, next.positionNed);
  const inIsland =
    Math.abs(point.x - ISLAND.x) < ISLAND.width / 2 + 6 &&
    Math.abs(point.z - ISLAND.z) < ISLAND.length / 2 + 4 &&
    next.altitudeMeters < DECK + 16;
  const belowRamp = previous.altitudeMeters < DECK + 1.4 && overDeck(ship, next.positionNed.x, next.positionNed.y);
  if (inIsland || belowRamp || (next.onGround && next.altitudeMeters < 4 && Math.abs(point.x) < 150 && Math.abs(point.z) < 350)) return { ...c, phase: "miss" };
  if (c.phase === "bolter" && (along < -80 || along > 450)) return { ...c, phase: "flying" };
  if (c.phase !== "flying" || Math.abs(across) > 45 || Math.abs(along) > 60 || next.altitudeMeters > DECK + 10)
    return c;
  const before = hookTip(previous),
    tip = hookTip(next);
  const speed = (tip.along - before.along) / (next.simulationTime - previous.simulationTime);
  if (speed < 5) return c;
  const relative = next.headingRadians - ship.heading + ANGLE;
  const yaw = Math.atan2(Math.sin(relative), Math.cos(relative));
  const wire = WIRES.findIndex((w) => before.along < w && tip.along >= w);
  if (
    wire >= 0 &&
    c.hook &&
    c.hookPosition >= 0.98 &&
    next.gearPosition > 0.95 &&
    Math.abs(tip.across) <= WIRE_HALF &&
    tip.height <= 0.16 &&
    tip.height >= -1.6 &&
    previous.verticalSpeedMps > -8 &&
    next.verticalSpeedMps < 1 &&
    Math.cos(yaw) > 0.94 &&
    Math.abs(next.rollRadians) < 0.25 &&
    next.altitudeMeters > DECK + 1.8
  ) {
    return {
      ...c,
      phase: "arrest",
      elapsed: 0,
      run: {
        wire: wire + 1,
        across,
        along,
        speed,
        height: next.altitudeMeters - DECK,
        pitch: next.pitchRadians,
        roll: next.rollRadians,
        yaw,
      },
    };
  }
  if (before.along < WIRES[3] && tip.along >= WIRES[3]) return { ...c, phase: "bolter" };
  return c;
}
