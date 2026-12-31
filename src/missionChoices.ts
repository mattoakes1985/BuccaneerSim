/**
 * What the player can be sent to do, in one list for the map, the radio menu and orders from the world.
 * Contacts come from the navigator's plot, so nothing here gives away where one really is. Pure functions over plain data.
 */
import { CHARGES, onPatrol, PATROL_POINT, type Charge } from "./airPatrol.ts";
import { ARK_DRILL, CRUISER_TARGET, HULK, RANGE_TARGET, strikeName, type StrikeId } from "./fleet.ts";
import { fieldName, type LandingRunway } from "./landing.ts";
import type { Order } from "./orders.ts";
import { CARRIED_SECONDS, NM, type PlottedContact } from "./navigation.ts";
import { outOfReach } from "./playerIntercept.ts";
import { strikeShips, type Stores } from "./stores.ts";
import { CRUISER_ID } from "./sovietCruiser.ts";

/** `contact` is anything on the plot: a ship to investigate, or an aircraft the navigator should give bearings to. */
export type Task = { kind: "contact"; contact: string } | { kind: "strike"; ship: StrikeId } | { kind: "land"; runway: string } | { kind: "ark" } | { kind: "patrol"; charge: Charge } | { kind: "free" };
export interface Choice {
  key: string;
  label: string;
  /** The mark on the chart it belongs to. */
  point?: string;
  /** Left out when picking it only leads to more choices. */
  task?: Task;
  current: boolean;
  /** Picking it takes up the controller's order. */
  ordered?: boolean;
}
export const ARK_POINT = "ark-royal";
/** Where an attack on Ark Royal begins. */
export const START_POINT = "exercise-start";
/** Where a fighter waits for the raiders in an exercise, and the raiders themselves on the plot. */
export const RAID_STATION = "exercise-station";
export const raiderId = (n: number) => `raider-${n}`;
export const isRaider = (id: string | undefined): boolean => /^raider-\d+$/.test(id ?? "");

/** The mark on the chart that the present task is about. */
export function taskPoint(stores: Stores): string | undefined {
  switch (stores.objective) {
    case "contact": return stores.contact;
    case "target": return stores.selected === ARK_DRILL ? ARK_POINT : stores.selected === CRUISER_TARGET ? CRUISER_ID : stores.selected;
    case "ark": return ARK_POINT;
    case "lossiemouth": return stores.landing?.field.id;
    default: return undefined;
  }
}

export interface Situation {
  stores: Stores;
  /** Reports still fresh enough to act on, with the distance from where the navigator thinks we are. */
  contacts: readonly (PlottedContact & { rangeNm: number; /** Seconds since the last report. */ age?: number })[];
  runways: readonly LandingRunway[];
  carrier: boolean;
  /** Those a fighter can be asked to cover. */
  charges?: readonly Charge[];
  /** What the controller has told the player to do. */
  order?: Order;
}

function contactChoice({ stores, order }: Situation, c: Situation["contacts"][number]): Choice {
  // Ships are the Buccaneer's work and unknown aircraft the Phantom's. The other kind is only somewhere to steer to.
  if (c.id === HULK) return { key: "contact:" + c.id, label: `EXERCISE: FIND THE SHIP · ${Math.round(c.rangeNm)} NM`, point: c.id, task: { kind: "contact", contact: c.id },
    current: stores.objective === "contact" && stores.contact === c.id };
  if (isRaider(c.id)) return { key: "contact:" + c.id, label: `EXERCISE: STOP ${c.name.toUpperCase()} · ${Math.round(c.rangeNm)} NM`, point: c.id, task: { kind: "contact", contact: c.id },
    current: stores.objective === "contact" && stores.contact === c.id };
  const ordered = order?.target === c.id;
  const verb = ordered ? `ORDER: ${order.kind === "shadow" ? "SHADOW" : "INVESTIGATE"}` : !c.friendly && !!c.surface === stores.striker ? stores.striker ? "INVESTIGATE" : "INTERCEPT" : "STEER TO";
  return { key: "contact:" + c.id, label: `${verb} ${c.name.toUpperCase()} · ${Math.round(c.rangeNm)} NM`, point: c.id, task: { kind: "contact", contact: c.id },
    current: stores.objective === "contact" && stores.contact === c.id && (!ordered || order.accepted), ...(ordered ? { ordered } : {}) };
}

/** The exercise target has been recognised, so she is no longer something to look for. */
const sighted = (stores: Stores) => stores.others.some(ship => ship.id === HULK && ship.named);

/** A fighter is not sent after an aircraft that nobody has seen lately, or that is already well on its way home. Lossiemouth is the chart's origin. */
function worthChasing({ north, east, track, age = 0 }: Situation["contacts"][number]): boolean {
  const range = Math.hypot(north, east), closing = track ? -(north * track.northMps + east * track.eastMps) / Math.max(1, range) : 0;
  return age <= CARRIED_SECONDS && !outOfReach({ rangeNm: range / NM, closing });
}
/** What is on the plot, without what there is no longer any point in going to. The present task is always kept. */
const offeredContacts = ({ stores, contacts }: Situation) => contacts.filter(c => (c.id !== HULK || !sighted(stores))
  && (stores.striker || c.friendly || c.surface || isRaider(c.id) || (stores.objective === "contact" && stores.contact === c.id) || worthChasing(c)));

/** Ships that may be attacked: the cruiser once someone has said what she is, and practice ships only on a training flight. */
function strikeChoices({ stores, contacts }: Situation): Choice[] {
  if (!stores.striker) return [];
  return strikeShips(stores).flatMap((ship): Choice[] => {
    // Seen and recognised, she is attacked by name; until then she is only a report.
    if (ship.id === HULK) return "named" in ship && ship.named && !isFinite(ship.disabledAt) ? [{ key: "strike:" + HULK, label: "EXERCISE: ATTACK THE TARGET", point: HULK, task: { kind: "strike", ship: HULK } as const,
      current: stores.objective === "target" && stores.selected === HULK }] : [];
    // The attack on Ark Royal begins at the start point, and she is not on offer until then.
    if (ship.id === ARK_DRILL && !("named" in ship && ship.named)) return [{ key: "contact:" + START_POINT, label: "EXERCISE: GO TO THE START", point: START_POINT,
      task: { kind: "contact", contact: START_POINT } as const, current: stores.objective === "contact" && stores.contact === START_POINT }];
    if (ship.id === ARK_DRILL || ship.id === RANGE_TARGET) return [{ key: "strike:" + ship.id, label: ship.id === ARK_DRILL ? "EXERCISE: ATTACK ARK ROYAL" : "EXERCISE: BOMB THE RANGE",
      point: ship.id === ARK_DRILL ? ARK_POINT : ship.id, task: { kind: "strike", ship: ship.id } as const, current: stores.objective === "target" && stores.selected === ship.id }];
    const cruiser = ship.id === CRUISER_TARGET, point = cruiser ? CRUISER_ID : ship.id;
    const offered = cruiser ? ("named" in ship && !!ship.named && contacts.some(c => c.id === CRUISER_ID)) || stores.selected === ship.id : stores.training;
    if (!offered) return [];
    const state = isFinite(ship.sunkAt) ? " · SUNK" : isFinite(ship.disabledAt) ? " · OUT" : isFinite(ship.hitAt) ? " · HIT" : "";
    return [{ key: "strike:" + ship.id, label: `${cruiser ? "STRIKE" : "PRACTISE ON"} ${strikeName(ship.id).toUpperCase()}${state}`, point, task: { kind: "strike", ship: ship.id } as const,
      current: stores.objective === "target" && stores.selected === ship.id }];
  });
}

const arkChoice = (stores: Stores): Choice => ({ key: "ark", label: "LAND ON ARK ROYAL", point: ARK_POINT, task: { kind: "ark" }, current: stores.objective === "ark" });

/** Combat air patrols, which are the Phantom's work. */
const patrolChoices = ({ stores, charges = [] }: Situation): Choice[] => stores.striker ? [] : charges.map(charge => ({ key: "patrol:" + charge, label: `${stores.patrol === charge && !onPatrol(stores) ? "BACK TO PATROL" : "PATROL"} · COVER ${CHARGES[charge].toUpperCase()}`,
  point: PATROL_POINT, task: { kind: "patrol", charge }, current: stores.patrol === charge && onPatrol(stores) }));

const raidChoice = (stores: Stores): Choice[] => stores.raid ? [{ key: "contact:" + RAID_STATION, label: "EXERCISE: GO TO YOUR STATION", point: RAID_STATION,
  task: { kind: "contact", contact: RAID_STATION }, current: stores.objective === "contact" && stores.contact === RAID_STATION }] : [];

/** Everything on offer: ships to find first, then attacks, places to land, and aircraft last. */
export function allChoices(now: Situation): Choice[] {
  const { stores, runways } = now, carrier = now.carrier && stores.striker, contacts = offeredContacts(now);
  // In a fixed order, so that a button never moves from under a finger as distances change.
  const strangers = [...contacts].filter(c => !c.friendly).sort((a, b) => a.id < b.id ? -1 : 1);
  const fields = [...new Map(runways.map(r => [r.field.id, r.field])).values()];
  return [
    ...strangers.filter(c => !!c.surface === stores.striker).map(c => contactChoice(now, c)),
    ...strikeChoices(now),
    ...raidChoice(stores),
    ...patrolChoices(now),
    ...(carrier ? [arkChoice(stores)] : []),
    ...fields.map(f => ({ key: "field:" + f.id, label: `LAND AT ${fieldName(f).toUpperCase()}`, point: f.id, current: stores.objective === "lossiemouth" && stores.landing?.field.id === f.id })),
    ...strangers.filter(c => !!c.surface !== stores.striker).map(c => contactChoice(now, c)),
    ...(stores.objective === "free" ? [] : [{ key: "free", label: "FREE FLIGHT", task: { kind: "free" } as const, current: false }]),
  ];
}

/** What can be done about one mark on the chart. */
export function pointChoices(now: Situation, point: string): Choice[] {
  const { stores, runways } = now, carrier = now.carrier && stores.striker, contacts = offeredContacts(now);
  return [
    ...contacts.filter(c => c.id === point).map(c => contactChoice(now, c)),
    ...strikeChoices(now).filter(c => c.point === point),
    ...patrolChoices(now).filter(({ task }) => point === PATROL_POINT || (task?.kind === "patrol" && point === (task.charge === "ark" ? ARK_POINT : "aircraft:nimrod-patrol-1"))),
    ...raidChoice(stores).filter(c => c.point === point),
    ...(carrier && point === ARK_POINT ? [arkChoice(stores)] : []),
    ...runways.filter(r => r.field.id === point).map((r, i) => ({ key: "land:" + r.id, label: `LAND ${r.number}${i ? "" : " · INTO WIND"}`, point, task: { kind: "land", runway: r.id } as const,
      current: stores.objective === "lossiemouth" && stores.landing?.id === r.id })),
  ];
}
