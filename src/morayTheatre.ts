import type { Airfield } from "./airfieldGeometry.ts";
import type { AutonomousAircraft } from "./autonomousAircraft.ts";
import { BEAR_ID } from "./bearPatrol.ts";
import { createMorayRadio, morayRadarSpec } from "./morayRadio.ts";
import { PHANTOM_PATROL_ID, PHANTOM_WINGMAN_ID } from "./phantomPatrol.ts";
import type { LandingRunway } from "./landing.ts";
import type { RadioMemory, RadioRequest } from "./radioTraffic.ts";
import type { FlightState } from "./simulation.ts";
import type { SurfaceShip } from "./sovietCruiser.ts";
import { createMeasures, judge, type Measures } from "./measures.ts";
import { onExercise } from "./exercise.ts";
import { isLost } from "./losses.ts";
import { orderDue, UNDISTURBED_SECONDS, type Order } from "./orders.ts";
import type { Stores } from "./stores.ts";
import { CRUISER_ID } from "./sovietCruiser.ts";
import { createTheatreState, stepTheatre, type TheatreOptions, type TheatreState } from "./theatre.ts";
import { createSkirmish, skirmishStatus, stepSkirmish, type SkirmishEvent } from "./skirmish.ts";
import { chance } from "./bearPatrol.ts";
import { createSovietState, noteFight, stepSoviets, type SovietEvent, type SovietState } from "./sovietForces.ts";

const options: TheatreOptions = {
  base: morayRadarSpec.site, leader: PHANTOM_PATROL_ID, wingman: PHANTOM_WINGMAN_ID,
  // Identification equipment is assumed to name every friendly aircraft.
  friendly: id => id !== BEAR_ID,
};

/** What the player has chosen to do. */
export type PlayerTask = Pick<Stores, "objective" | "contact" | "selected" | "training">;

const landing = ({ objective }: PlayerTask) => objective === "lossiemouth" || objective === "ark";
/** Busy with the exercise itself. A real call may interrupt that, but not the way home. */
const exercising = (task: PlayerTask) => onExercise(task) && !landing(task);

/** The Moray area: its radar and radio, and the controller who sends the Phantoms after contacts. */
export function createMorayTheatre(lossiemouth: Airfield, ground: (north: number, east: number) => number, seed = 0,
  saved?: { theatre: TheatreState; radio: RadioMemory; soviet: SovietState; measures: Measures }) {
  const state = saved?.theatre ?? createTheatreState();
  let soviet = saved?.soviet;
  const measures = saved?.measures ?? createMeasures();
  /** What the Soviets did in the last step, for whoever keeps the tension. */
  let doings: SovietEvent[] = [];
  const radio = createMorayRadio(lossiemouth, ground, saved?.radio, (id, time) => id === CRUISER_ID && time < (state.lostUntil ?? 0));
  let answer: "accept" | "decline" | undefined;
  /**
   * On an exercise the controller leaves the player to it and other crews deal with what turns up, until this many average waits have passed.
   * Drawn afresh for each exercise and after each real call. The chance is the same every minute, so there is no safe spell to learn. Zero or less: the player may be asked.
   */
  let patience: number | undefined, askNow = false, waitingAt = 0, hadOrder = false;
  const skirmish = createSkirmish();
  let reply: "engage" | "decline" | undefined, downed = false;
  /** Counts down to the next time an exercise may be interrupted. Time on the ground does not count. */
  function countDown(flight: FlightState, task: PlayerTask) {
    const seconds = Math.max(0, Math.min(5, flight.simulationTime - waitingAt)), ordered = !!state.order;
    waitingAt = flight.simulationTime;
    // A call that has been dealt with, whatever the answer, is the end of it.
    if (!exercising(task) || (hadOrder && !ordered)) patience = undefined;
    hadOrder = ordered;
    if (!exercising(task) || !soviet) return;
    patience ??= askNow ? 0 : -Math.log(1 - chance(soviet.seed, soviet.choices++, 25));
    askNow = false;
    if (!flight.onGround) patience -= seconds / UNDISTURBED_SECONDS[state.alert];
  }
  const undisturbed = (task: PlayerTask) => exercising(task) && (patience ?? 1) > 0;
  /** What the controller needs to know before giving the player an order. */
  function player(flight: FlightState, task: PlayerTask, ships: readonly { id: string; state: SurfaceShip }[]) {
    const { objective, contact, training } = task, ship = ships.find(s => s.id === CRUISER_ID && !isFinite(s.state.disabledAt) && soviet?.ship.aim !== "away");
    return {
      ship: ship && { id: ship.id, held: radio.watched(ship.id), told: radio.told(ship.id), named: radio.recognised(ship.id),
        rangeNm: Math.hypot(ship.state.motion.north - flight.positionNed.x, ship.state.motion.east - flight.positionNed.y) / 1852 },
      // The controller's jobs are for a Buccaneer. The Phantom has none yet.
      airborne: !flight.onGround, free: !flight.aircraft && !training && (objective === "free" || (objective === "contact" && contact === ship?.id) || (exercising(task) && !undisturbed(task))), inTouch: radio.inTouch(), answer, shortHanded: isLost(state.losses, "nimrod"),
    };
  }
  /** The player may bomb her, or the bombs were already falling when that ended. */
  const released = (time: number) => !!skirmish.fight?.released || time < skirmish.leaveUntil;
  /** The Soviets think once a second, before the people on the ground do. */
  function soviets(flight: FlightState, aircraft: readonly { id: string; state: AutonomousAircraft }[], ships: readonly { id: string; state: SurfaceShip }[]) {
    const time = flight.simulationTime, bear = aircraft.find(a => a.id === BEAR_ID)?.state, ship = ships.find(s => s.id === CRUISER_ID)?.state;
    if (soviet && time - soviet.at < 1) return;
    soviet ??= createSovietState(seed, bear?.route.map(w => ({ ...w })), bear?.waypoint, ship ? ship.hits + ship.nearMisses : 0, time);
    const fighters = aircraft.filter(a => a.id === PHANTOM_PATROL_ID || a.id === PHANTOM_WINGMAN_ID).map(a => a.state);
    const { x: north, y: east } = flight.positionNed;
    doings = stepSoviets(soviet, { time, seconds: Math.min(5, time - soviet.at), bear, ship, fighters, measures, heat: state, cleared: released(time),
      player: flight.onGround || flight.lost ? undefined : { north, east, altitude: flight.altitudeMeters } });
  }
  /** Between the two sides: warnings, fire and Command's leave to attack. Thinks when the Soviets do. */
  function standoff(flight: FlightState, aircraft: readonly { id: string; state: AutonomousAircraft }[], ship: SurfaceShip | undefined, doors: boolean, seconds: number): SkirmishEvent[] {
    if (!soviet) return [];
    const { x: north, y: east } = flight.positionNed, dice = soviet;
    const nimrod = aircraft.find(a => a.id === "aircraft:nimrod-patrol-1")?.state, lost = !!flight.lost && !downed && !flight.aircraft;
    downed = !!flight.lost;
    const events = stepSkirmish(skirmish, { time: flight.simulationTime, seconds, age: soviet.age, ship, lost, inTouch: radio.inTouch(), confidence: measures.confidence, trust: measures.trust, heat: state,
      player: flight.onGround || flight.lost ? undefined : { north, east, altitude: flight.altitudeMeters, northMps: flight.velocityNed.x, eastMps: flight.velocityNed.y, doors },
      nimrod: nimrod?.down ? undefined : nimrod, nerve: soviet.ship.nerve, answer: reply, luck: () => chance(dice.seed, dice.choices++, 24) });
    reply = undefined;
    for (const e of events) {
      noteFight(soviet, e);
      if (e.type === "fightOver" && e.how === "nimrod" && nimrod) nimrod.down = true;
    }
    // Nobody is asked to go and look at a ship that is shooting, or that has just been.
    if (skirmish.fight || skirmish.over) { delete state.order; state.nextOrder = Math.max(state.nextOrder, flight.simulationTime + 900); }
    return events;
  }
  return {
    ...radio,
    state,
    /** A warning or a fight, and what the player should do about it. */
    get danger() { return skirmishStatus(skirmish, state.tension, !radio.unsaid()); },
    /** Shots are being exchanged, or have only just stopped. */
    get fighting(): boolean { return !!skirmish.fight || !!skirmish.over; },
    /** For links that show a fight: she opens fire on the Nimrod after this many seconds, if the player is flying. */
    startFight(at: number): void { skirmish.startAt = at; },
    /** For links that put a contact close by: the first exercise may be interrupted at once. */
    interrupt(): void { askNow = true; },
    /** The next call for a radio. Once a crew on an exercise has been asked to look at an aircraft, they are not asked again for a while. */
    next(...args: Parameters<typeof radio.next>) {
      const sent = radio.next(...args);
      if (sent?.clips?.includes("look")) patience = undefined;
      return sent;
    },
    /** What the Soviets are up to. The British side must not read it. Absent until the first step of a new world. */
    get soviet(): SovietState | undefined { return soviet; },
    /** Confidence, trust and the record of encounters. Read all three measures with `readMeasures`. */
    measures,
    /** What they did in the last second they thought about it. */
    get doings(): readonly SovietEvent[] { return doings; },
    /** Asks a station something for the player. False when nobody will answer. */
    ask(request: RadioRequest, station: string): boolean {
      if (!radio.request(request, station, state.alert)) return false;
      if (typeof request === "object" && "reply" in request && request.to.contact && (skirmish.fight || request.to.contact.id === state.order?.target)) {
        const { clip } = request.reply;
        if (clip === "engaging") reply = "engage";
        if (clip === "breakingOff") reply = "decline";
        if (clip === "unable") answer = "decline";
        else if (clip === "investigating" || clip === "shadowing") answer = "accept";
      }
      return true;
    },
    /** What the player has been ordered to do. */
    get order(): Order | undefined { return state.order; },
    /** The player has agreed to do something real about this contact. */
    accepted: (id: string): boolean => id === state.order?.target ? state.order.accepted : id !== CRUISER_ID && radio.looking(id),
    /** The controller is not finished with the player about this contact. The order to shadow a ship follows shortly after she is named. */
    engaged: (id: string): boolean => id === CRUISER_ID ? state.order?.target === id || (radio.recognised(id) && orderDue(state, state.steppedAt)) : radio.looking(id),
    /** The ship has turned for home, which anyone watching her can see. */
    leaving: (id: string): boolean => id === CRUISER_ID && soviet?.ship.aim === "away",
    /** The player has taken the order up without using the radio. */
    accept(): void { if (state.order) answer = "accept"; },
    /** The air picture, with how nervous the theatre is. */
    picture: () => `Alert state: ${state.alert}.\n${radio.picture()}`,
    observe(flight: FlightState, aircraft: () => readonly { id: string; state: AutonomousAircraft }[], ships?: () => readonly { id: string; state: SurfaceShip }[], runway?: LandingRunway, talkdown = false, task?: PlayerTask & { bay?: Stores["bay"] }) {
      if (task) countDown(flight, task);
      radio.observe(flight, aircraft, ships, runway, talkdown, task && (exercising(task) ? undisturbed(task) ? "undisturbed" : "exercise" : landing(task) || state.order?.accepted ? "engaged" : undefined), talkdown && task?.objective === "ark" && !!flight.carrier);
      const before = soviet?.at;
      soviets(flight, aircraft(), ships?.() ?? []);
      const cleared = released(flight.simulationTime);
      const shots = soviet && soviet.at !== before ? standoff(flight, aircraft(), ships?.().find(s => s.id === CRUISER_ID)?.state, (task?.bay?.ticks ?? 0) > 0, before === undefined ? 0 : Math.min(5, soviet.at - before)) : [];
      const steppedAt = state.steppedAt;
      const events = stepTheatre(state, options, { time: flight.simulationTime, tracks: radio.tracks(), player: task && player(flight, task, ships?.() ?? []),
        aircraft: id => aircraft().find(a => a.id === id)?.state, identified: radio.recognised, cleared,
        attacks: ships?.().reduce((sum, { state: s }) => ({ hits: sum.hits + s.hits, nearMisses: sum.nearMisses + s.nearMisses, sunk: sum.sunk + Number(isFinite(s.sunkAt)) }), { hits: 0, nearMisses: 0, sunk: 0 }) });
      if (state.steppedAt !== steppedAt) answer = undefined;
      // Turning a call down is free. Leaving a job once agreed to is not.
      for (const e of events) if (e.type === "unwatched") judge(measures, state, { who: e.target, verdict: "abandoned", player: true, at: soviet?.age ?? 0 });
      if (shots.length || events.length) radio.report([...shots, ...events]);
    },
  };
}
export type MorayTheatre = ReturnType<typeof createMorayTheatre>;
