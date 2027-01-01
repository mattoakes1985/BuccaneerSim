/**
 * Reusable AI sortie cycle: parked, taxi, take-off, climb, patrol, approach, landing, taxi in, turn round, repeat.
 * Aircraft follow precomputed tracks, so a sortie is deterministic and has no rendering dependency. A wingman flies the
 * same tracks as its leader at a formation offset, and separates for take-off and landing.
 * Plans hold base-local positions only. A ship's plan is measured on her moving deck, and its `deck` says where that is (E25.3).
 */
import type { LandingRun } from "./sortie.ts";
import { flyInFormation, flyMission, levelPitch, type Mission } from "./aiIntercept.ts";
import { configurationForPhase } from "./aiAircraftConfiguration.ts";
import { type Point, type Runway, offset } from "./airfieldGeometry.ts";
import type { AutonomousAircraft } from "./autonomousAircraft.ts";
import type { ShipMotion } from "./fleet.ts";
import { type Track, nearestAlong, poseAt, sample } from "./sortiePath.ts";

export interface SortieLeg { track: Track; limits: number[];
  /** Seconds standing still at the start, as on a catapult or in the wires. */
  pause?: number }
/** A base that moves. Track east and north are then metres to starboard and forward of the ship's centre. */
export interface MovingDeck {
  pose: (seconds: number) => ShipMotion;
  /** Velocity of the deck itself at a place in the world. */
  velocity: (ship: ShipMotion, north: number, east: number) => { north: number; east: number };
  /** May the aircraft leave its stand, enter the catapult or land, with the player where they are? */
  clear: (step: "leave" | "launch" | "land", player?: OtherTraffic) => boolean;
  /** Metres kept between aircraft while taxiing, and how far ahead to look. */
  room: number; lookAhead: number;
  /** Whether another aircraft on the approach is too close to carry on, `toRun` metres from touchdown. */
  crowded?: (me: { north: number; east: number; altitude: number }, other: OtherTraffic | undefined, toRun: number) => boolean;
}
export interface SortiePlan {
  elevation: number;
  runway: Runway;
  crossingRunways: readonly Runway[];
  taxiOut: SortieLeg & { holds: number[]; runwayHold: number };
  air: SortieLeg & {
    heights: number[];
    liftoff: number;
    /** Overhead the runway at circuit height, where a go-around rejoins. */
    overhead: number;
    breakTurn: number;
    downwind: number;
    /** Last point at which a blocked runway sends the aircraft round again. */
    decision: number;
    touchdown: number;
    /** Last point at which the pair can still be sent after a contact. */
    divert: number;
    /** Start of the straight run towards the runway, where a pair coming home rejoins. */
    rejoin: number;
    /** Extra usable straight past the rejoin point. */
    rejoinRoom?: number;
    /** Catapult and arrester wires. Unset, the aircraft rolls and brakes on its wheels. */
    acceleration?: number;
    brakes?: number;
  };
  taxiIn: SortieLeg & { holds: number[] };
  turnaroundSeconds: number;
  deck?: MovingDeck;
}
export interface FormationSlot { right: number; back: number; down: number }
export interface Sortie {
  readonly plan: SortiePlan;
  /** "away" is free flight on a mission; `along` then keeps its last value. */
  leg: "parked" | "taxiOut" | "air" | "away" | "taxiIn";
  /** Metres along the current leg's track. */
  along: number;
  wait: number;
  /** Height above the planned profile, worked off after a go-around. */
  heightError: number;
  /** The other aircraft of the pair: a leader waits for it to be parked before the next sortie. */
  partnerId?: string;
  /** Set on the wingman only. */
  formation?: FormationSlot;
  /** 0 on the track, 1 in the formation slot. */
  joined: number;
  sorties: number;
  goArounds: number;
  /** Leader only: stay on the stand until released. Unset, the pair repeats its patrol by itself. */
  hold?: boolean;
  /** Leader only: a contact to intercept once both aircraft are clear of the runway. */
  mission?: Mission;
  /** Wingman's place in the leader's frame while away. */
  beside?: { right: number; back: number; down: number; rate: { right: number; back: number; down: number } };
  /** Offset from the planned track after rejoining, worked off smoothly. */
  residual?: { north: number; east: number; altitude: number };
}
export interface OtherTraffic { north: number; east: number; altitude: number; speed: number;
  /** Movement, for keeping clear in the air. */
  northMps?: number; eastMps?: number; climbMps?: number;
  /** The runway it has been given and is lined up with. */
  landing?: LandingRun }

const TAXI_ACCELERATION = 1.2, TAKEOFF_ACCELERATION = 3.6, AIR_ACCELERATION = 2.5, BRAKES = 3;
const LEADER_ROLL_GAP = 250, TAXI_GAP = 60, JOIN_OVERTAKE = 45;
const clamp = (x: number, low: number, high: number) => Math.max(low, Math.min(high, x));
const approach = (from: number, to: number, step: number) => from + clamp(to - from, -step, step);
const SECONDS_GEAR_TRAVEL = 6;
const GRAVITY = 9.81;

export function createSortie(plan: SortiePlan, wait: number, partnerId?: string, formation?: FormationSlot): Sortie {
  return { plan, leg: "parked", along: 0, wait, heightError: 0, partnerId, formation, joined: 0, sorties: 0, goArounds: 0 };
}

export function createSortieAircraft(aircraftId: string, sortie: Sortie): AutonomousAircraft {
  const { plan } = sortie, stand = poseAt(plan.taxiOut.track, 0);
  return { aircraftId, phase: "parked", north: stand.north, east: stand.east, heading: stand.heading, altitude: plan.elevation,
    speed: 0, pitch: 0, bank: 0, gear: 1, route: [], waypoint: 0, sortie };
}

/** Runway-relative position: metres from the centre along the heading, and to its right. */
function relative(r: Runway, east: number, north: number) {
  const x = east - r.centre[0], z = north - r.centre[1], s = Math.sin(r.heading), c = Math.cos(r.heading);
  return { along: x * s + z * c, across: x * c - z * s };
}
/** Something is on this runway, or moving fast along it or its approaches. */
export function runwayBusy(r: Runway, elevation: number, other: OtherTraffic | undefined, movingOnly = false): boolean {
  if (!other || other.altitude > elevation + 250) return false;
  const { along, across } = relative(r, other.east, other.north), beyond = Math.abs(along) - r.length / 2;
  if (Math.abs(across) > r.width / 2 + 40) return false;
  return other.speed > 15 ? beyond < 3000 : !movingOnly && beyond < 60 && other.altitude < elevation + 30;
}
/** Metres of the player's final within which AI aircraft stay off that runway: time to take off or land and get clear. Provisional. */
const LAUNCH_ROOM = 6000, LAUNCH_ROOM_OPPOSED = 10_000, LAND_ROOM = 5000, RUN_IN_LIFT = 300;
/** The player is about to land on the runway this sortie uses, perhaps from the other end. */
function promised({ runway, air }: SortiePlan, other: OtherTraffic | undefined, step?: "launch" | "land"): boolean {
  const run = other?.landing;
  if (!run || Math.hypot(run.centre[0] - runway.centre[0], run.centre[1] - runway.centre[1]) > 1) return false;
  if (!step) return true;
  const opposed = Math.cos(run.heading - air.track.heading[0]) < 0;
  return run.range < (step === "land" ? LAND_ROOM : opposed ? LAUNCH_ROOM_OPPOSED : LAUNCH_ROOM);
}
const runwayClear = (plan: SortiePlan, other: OtherTraffic | undefined, step: "launch" | "land") =>
  plan.deck ? plan.deck.clear(step, other) : !promised(plan, other, step) && !runwayBusy(plan.runway, plan.elevation, other) && !plan.crossingRunways.some(r => runwayBusy(r, plan.elevation, other, true));

const stoppedOnRunway = (partner?: AutonomousAircraft) => Boolean(partner?.sortie?.leg === "air"
  && partner.sortie.along > partner.sortie.plan.air.touchdown && partner.speed < 10);

/** True when the other aircraft is on the ground on the next `reach` metres of the route. */
function inTheWay(state: AutonomousAircraft, sortie: Sortie, track: Track, other: OtherTraffic | undefined, reach: number, room = 18): boolean {
  if (!other || other.altitude > sortie.plan.elevation + 15) return false;
  const x = other.east - state.east, z = other.north - state.north;
  if (Math.hypot(x, z) > reach + 20 || x * Math.sin(state.heading) + z * Math.cos(state.heading) < 0) return false;
  for (let d = 5; d <= reach; d += 10) {
    const s = sortie.along + d;
    if (s > track.length) break;
    if (Math.hypot(other.east - sample(track.east, track.spacing, s), other.north - sample(track.north, track.spacing, s)) < room) return true;
  }
  return false;
}

/** Follow a leg at up to its speed limit, holding short of `stop` when given. */
function roll(state: AutonomousAircraft, sortie: Sortie, leg: SortieLeg, acceleration: number, dt: number, stop = Infinity, halted = false, brakes = BRAKES) {
  const room = Math.max(0, stop - sortie.along);
  const wanted = halted ? 0 : Math.min(sample(leg.limits, leg.track.spacing, sortie.along), Math.sqrt(2 * 1.2 * room));
  state.speed = wanted > state.speed ? Math.min(wanted, state.speed + acceleration * dt) : Math.max(wanted, state.speed - brakes * dt);
  sortie.along = Math.min(sortie.along + state.speed * dt, leg.track.length, Math.max(stop, sortie.along));
}

function place(state: AutonomousAircraft, sortie: Sortie, track: Track, dt: number, airborne: boolean) {
  const pose = poseAt(track, sortie.along);
  const bank = airborne ? Math.atan(state.speed ** 2 * pose.curvature / GRAVITY) : 0;
  state.bank = approach(state.bank ?? 0, bank, 0.7 * dt);
  state.heading = pose.heading;
  state.east = pose.east;
  state.north = pose.north;
}

/** `seconds` is world time, which places a moving base. */
export function stepSortie(state: AutonomousAircraft, dt: number, other?: OtherTraffic, find: (id: string) => AutonomousAircraft | undefined = () => undefined,
  seconds = 0): void {
  const { sortie } = state, deck = sortie?.plan.deck;
  if (!sortie || !deck) return stepFixed(state, dt, other, find);
  if (!Number.isFinite(dt) || dt <= 0) return;
  // Fly the step in the ship's own frame, then put the aircraft back in the world. The speed stays relative to the ship.
  const ship = deck.pose(seconds), s = Math.sin(ship.heading), c = Math.cos(ship.heading);
  const inward = (north: number, east: number) => ({ north: north * c + east * s, east: east * c - north * s });
  Object.assign(state, poseOnLeg(sortie));
  let player: OtherTraffic | undefined;
  if (other) {
    const moving = deck.velocity(ship, other.north, other.east);
    const v = inward((other.northMps ?? 0) - moving.north, (other.eastMps ?? 0) - moving.east);
    player = { ...inward(other.north - ship.north, other.east - ship.east), altitude: other.altitude, speed: Math.hypot(v.north, v.east),
      northMps: v.north, eastMps: v.east, climbMps: other.climbMps };
  }
  stepFixed(state, dt, player, find);
  const { north, east, heading } = state, { air } = sortie.plan;
  state.north = ship.north + north * c - east * s;
  state.east = ship.east + north * s + east * c;
  state.heading = Math.atan2(Math.sin(heading + ship.heading), Math.cos(heading + ship.heading));
  if (sortie.leg !== "air" || sortie.along <= air.liftoff || sortie.along >= air.touchdown) return;
  // In the air the nose follows the path through the air, not the path over the moving deck.
  const moving = deck.velocity(ship, state.north, state.east);
  const drift = Math.atan2(moving.east + Math.sin(state.heading) * state.speed, moving.north + Math.cos(state.heading) * state.speed) - state.heading;
  state.heading += Math.atan2(Math.sin(drift), Math.cos(drift)) * Math.min(1, (sortie.along - air.liftoff) / 400, (air.touchdown - sortie.along) / 200);
}

function poseOnLeg(sortie: Sortie) {
  const { plan, leg, along } = sortie, track = leg === "taxiIn" ? plan.taxiIn.track : leg === "air" ? plan.air.track : plan.taxiOut.track;
  const { north, east, heading } = poseAt(track, leg === "parked" ? 0 : along);
  return { north, east, heading };
}

function stepFixed(state: AutonomousAircraft, dt: number, other: OtherTraffic | undefined, find: (id: string) => AutonomousAircraft | undefined): void {
  const sortie = state.sortie;
  if (!sortie || !Number.isFinite(dt) || dt <= 0) return;
  const { plan } = sortie;
  const partner = sortie.partnerId ? find(sortie.partnerId) : undefined;
  const lead = sortie.formation && partner?.sortie;
  if (sortie.leg === "parked") parked(state, sortie, dt, partner?.sortie, other);
  else if (sortie.leg !== "away" && plan[sortie.leg].pause && sortie.wait > 0) {
    sortie.wait = Math.max(0, sortie.wait - dt);
    state.speed = 0;
  }
  else if (sortie.leg === "away") away(state, sortie, dt, partner, other, find);
  else if (sortie.leg === "air") {
    if (leavesCircuit(sortie, partner)) { sortie.leg = "away"; away(state, sortie, dt, partner, other, find); }
    else fly(state, sortie, dt, partner, other);
  }
  else {
    const out = sortie.leg === "taxiOut", leg = out ? plan.taxiOut : plan.taxiIn;
    const halted = inTheWay(state, sortie, leg.track, other, plan.deck?.lookAhead ?? 45, plan.deck?.room) || inTheWay(state, sortie, leg.track, partner, TAXI_GAP);
    let stop = leg.holds.find(s => s > sortie.along && plan.crossingRunways.some(r => runwayBusy(r, plan.elevation, other, true))) ?? Infinity;
    if (out && sortie.along <= plan.taxiOut.runwayHold) {
      const leaderGone = !lead || (lead.leg === "air" && lead.along > LEADER_ROLL_GAP);
      if (!leaderGone || !runwayClear(plan, other, "launch")) stop = Math.min(stop, plan.taxiOut.runwayHold);
    }
    roll(state, sortie, leg, TAXI_ACCELERATION, dt, stop, halted);
    place(state, sortie, leg.track, dt, false);
    state.altitude = plan.elevation;
    state.pitch = approach(state.pitch ?? 0, 0, 0.1 * dt);
    if (sortie.along >= leg.track.length - 0.05) {
      sortie.along = 0;
      if (out) { sortie.leg = "air"; sortie.wait = plan.air.pause ?? 0; state.phase = "takeoff"; }
      else { sortie.leg = "parked"; sortie.wait = plan.turnaroundSeconds; sortie.sorties++; state.phase = "parked"; state.speed = 0; }
    }
  }
  const gear = configurationForPhase(state.phase ?? "patrol").gearDown ? 1 : 0;
  state.gear = approach(state.gear ?? gear, gear, dt / SECONDS_GEAR_TRAVEL);
}

function parked(state: AutonomousAircraft, sortie: Sortie, dt: number, partner?: Sortie, other?: OtherTraffic) {
  sortie.wait = Math.max(0, sortie.wait - dt);
  const ready = !partner || (sortie.formation ? partner.leg === "taxiOut" && partner.along > TAXI_GAP
    : partner.leg === "parked" && partner.wait === 0);
  if (sortie.wait > 0 || sortie.hold || !ready || sortie.plan.deck?.clear("leave", other) === false) return;
  sortie.leg = "taxiOut";
  sortie.wait = sortie.plan.taxiOut.pause ?? 0;
  sortie.along = 0;
  sortie.goArounds = 0;
  state.phase = "taxi";
}

/** The leader waits until its wingman is climbing away; the wingman follows it out and joins up on the way. */
function leavesCircuit(sortie: Sortie, partner?: AutonomousAircraft): boolean {
  if (sortie.formation) return partner?.sortie?.leg === "away";
  const wing = partner?.sortie;
  return Boolean(sortie.mission && !sortie.mission.recall && sortie.goArounds === 0 && wing?.leg === "air" && wing.goArounds === 0
    && wing.along > wing.plan.air.liftoff + 2500 && sortie.along < sortie.plan.air.divert);
}

function away(state: AutonomousAircraft, sortie: Sortie, dt: number, partner: AutonomousAircraft | undefined, other: OtherTraffic | undefined,
  find: (id: string) => AutonomousAircraft | undefined) {
  const { air } = sortie.plan;
  state.phase = "patrol";
  if (sortie.formation && partner?.sortie?.leg === "away") return flyInFormation(state, sortie, partner, dt);
  if (!sortie.formation && !flyMission(state, sortie, dt, sortie.mission && find(sortie.mission.target), other, partner?.sortie?.joined === 1)) return;
  // Back on the planned track. Whatever is left of the difference is carried as a residual, so nothing jumps.
  // The leader has already moved this step; the wingman has not.
  const step = sortie.formation ? state.speed * dt : 0;
  const from = { north: state.north + Math.cos(state.heading) * step, east: state.east + Math.sin(state.heading) * step, altitude: state.altitude };
  sortie.leg = "air";
  sortie.along = sortie.formation && partner?.sortie ? partner.sortie.along - sortie.formation.back
    : nearestAlong(air.track, [state.east, state.north], air.rejoin - 500, air.overhead);
  sortie.mission = sortie.beside = sortie.residual = undefined;
  fly(state, sortie, dt, partner, other);
  sortie.residual = { north: from.north - state.north, east: from.east - state.east, altitude: from.altitude - state.altitude };
  Object.assign(state, from);
}

function fly(state: AutonomousAircraft, sortie: Sortie, dt: number, partner: AutonomousAircraft | undefined, other?: OtherTraffic) {
  const { plan } = sortie, { air } = plan, slot = sortie.formation;
  const leader = slot && partner, lead = leader?.sortie;
  const before = sortie.along;
  // Formation runs from the climb until the leader reaches the break.
  const together = Boolean(slot && leader && lead && lead.leg === "air" && sortie.goArounds === 0 && lead.goArounds === 0
    && lead.along > air.liftoff + 1500 && sortie.along > air.liftoff + 1500
    && lead.along < lead.plan.air.breakTurn && sortie.along < air.breakTurn);
  if (together) {
    const error = lead!.along - slot!.back - sortie.along;
    const wanted = leader!.speed + clamp(error * 0.08, -25, JOIN_OVERTAKE);
    state.speed = approach(state.speed, wanted, 4 * dt);
    sortie.along += state.speed * dt;
    sortie.joined = approach(sortie.joined, Math.abs(error) < 60 ? 1 : 0, dt / 12);
  } else {
    const halted = !plan.deck && sortie.along > air.touchdown && (inTheWay(state, sortie, air.track, other, 200) || inTheWay(state, sortie, air.track, partner, 90));
    roll(state, sortie, air, sortie.along < air.liftoff ? air.acceleration ?? TAKEOFF_ACCELERATION : AIR_ACCELERATION, dt, Infinity, halted,
      sortie.along > air.touchdown ? air.brakes : undefined);
    // Keep the slot after the leader breaks until there is room to slide onto the track.
    const near = partner && Math.hypot(partner.east - state.east, partner.north - state.north) < 200;
    if (!near) sortie.joined = approach(sortie.joined, 0, dt / 12);
  }
  const breakOff = before < air.decision && (sortie.along >= air.decision ? !runwayClear(plan, other, "land") || stoppedOnRunway(partner)
    : plan.deck?.crowded?.(state, other, air.touchdown - sortie.along));
  if (breakOff) {
    // The circuit starts with a run along this same runway, so only the height differs.
    const low = sample(air.heights, air.track.spacing, sortie.along);
    sortie.along = air.overhead + (sortie.along - air.touchdown);
    sortie.heightError += low - sample(air.heights, air.track.spacing, sortie.along);
    sortie.goArounds++;
  }
  const airborne = sortie.along > air.liftoff && sortie.along < air.touchdown;
  place(state, sortie, air.track, dt, airborne);
  const height = (s: number) => sample(air.heights, air.track.spacing, s);
  // The run in to the break follows the player's final, only faster, so pass well above them.
  const lift = !plan.deck && sortie.along > air.divert && sortie.along < air.breakTurn && promised(plan, other) ? RUN_IN_LIFT : 0;
  sortie.heightError = approach(sortie.heightError, lift, 11 * dt);
  state.altitude = height(sortie.along) + sortie.heightError;
  if (slot && sortie.joined > 0) {
    // Hold the slot in the leader's banked plane, with a little drift so the pair is not locked together.
    const blend = sortie.joined * sortie.joined * (3 - 2 * sortie.joined), bank = state.bank ?? 0;
    const right = slot.right * blend + 0.5 * blend * Math.sin(sortie.along / 900);
    const down = slot.down * blend + 0.4 * blend * Math.sin(sortie.along / 640);
    [state.east, state.north] = offset([state.east, state.north] as Point, state.heading, 0, right * Math.cos(bank) - down * Math.sin(bank));
    state.altitude -= right * Math.sin(bank) + down * Math.cos(bank);
  }
  if (sortie.residual) {
    const { residual } = sortie, left = Math.exp(-dt / 15);
    for (const axis of ["north", "east", "altitude"] as const) state[axis] += residual[axis] *= left;
    if (Math.hypot(residual.north, residual.east, residual.altitude) < 0.01) sortie.residual = undefined;
  }
  let pitch = 0;
  if (airborne) {
    const slope = (height(sortie.along + 20) - height(sortie.along - 20)) / 40 + (sortie.heightError < lift ? 11 / Math.max(70, state.speed) : 0);
    pitch = Math.atan(slope) + levelPitch(state.speed);
  } else if (sortie.along <= air.liftoff && sortie.along > air.liftoff - 170 && !plan.deck) pitch = 0.16;
  state.pitch = approach(state.pitch ?? 0, pitch, 0.09 * dt);
  const above = state.altitude - plan.elevation;
  state.phase = sortie.along >= air.touchdown ? "landing" : sortie.along >= air.downwind ? "approach"
    : sortie.along < air.liftoff || (sortie.goArounds === 0 && sortie.along < air.liftoff + 2000 && above < 12) ? "takeoff"
    : sortie.along < air.track.length / 2 && above < height(air.track.length / 3) - plan.elevation - 60 ? "climb" : "patrol";
  if (sortie.along >= air.track.length - 0.05) {
    sortie.leg = "taxiIn";
    sortie.wait = plan.taxiIn.pause ?? 0;
    sortie.along = 0;
    sortie.joined = 0;
    state.phase = "taxi";
  }
}
