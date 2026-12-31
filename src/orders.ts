/**
 * What the controller wants from the player. One order at a time, about the Soviet ship the Nimrod has found:
 * say what she is, then stay with her until relieved. Doing it calms the theatre. Turning it down costs information, not tension:
 * nobody is watching her, so the station loses her and she has to be found and named again. State is plain data. When the next order may come is saved with the theatre; an unfinished order is not.
 * How close the player is comes from true positions, standing in for what the Nimrod can see.
 * Times, ranges and tension are provisional game values.
 */
export type OrderKind = "identify" | "shadow";
export interface Order {
  kind: OrderKind;
  target: string;
  /** The player has said they will do it. */
  accepted: boolean;
  /** Seconds spent with the ship so far. */
  held: number;
  /** Seconds in the air without being near her since the order, or since last being there. */
  idle: number;
}
export interface OrderBook { order?: Order; /** No new order before this time. */ nextOrder: number; /** Nobody holds the ship on radar until this time. */ lostUntil?: number; tension: number }
export type OrderEvent = { type: "order"; kind: OrderKind; target: string } | { type: "relieved" | "unwatched"; target: string };
export interface OrderInput {
  time: number;
  /** Since the last step. */
  seconds: number;
  /** The ship to watch, if she is afloat and under way. */
  ship?: { id: string; /** The Nimrod has her on radar. */ held: boolean; /** The player has been told of her on this flight. */ told: boolean; named: boolean; rangeNm: number };
  airborne: boolean;
  /** The player is not busy with another mission. */
  free: boolean;
  /** The player can hear the controller. */
  inTouch: boolean;
  /** What the player has said about the order since the last step. */
  answer?: "accept" | "decline";
  /** The Nimrod is lost, so there is nobody else to stay with her and the player is asked again sooner. */
  shortHanded?: boolean;
  /** Someone has just attacked a ship. */
  attack: boolean;
}

/**
 * How long a crew on an exercise is left alone on average, by alert state. It is only a chance that they are asked: there must also be something to
 * ask about. Most exercises should run to the end (Matt, 2026-12-31: "get interrupted almost immediately").
 */
export const UNDISTURBED_SECONDS = { normal: 3600, raised: 2700, high: 2100 };
/** Near enough to shadow, and for how long. */
export const SHADOW_NM = 5, SHADOW_SECONDS = 240;
/** How long an order waits: for an answer, for the player to get there, and for them to come back after leaving. */
const ANSWER_SECONDS = 300, REACH_SECONDS = 1200, RETURN_SECONDS = 180;
/** Time to the next order: after the ship is named, after relief, after an order nobody answered, and after an attack. */
const NAMED_WAIT = 10, RELIEVED_WAIT = 1800, UNANSWERED_WAIT = 480, ATTACK_WAIT = 900;
/** How long an order may be late before nobody expects it. */
const DUE_SECONDS = 30;
/** How long she stays lost, and how much tension is left after relief. */
const LOST_SECONDS = 900, RELIEVED_SHARE = 0.5;

/** Changes only the orders and the tension. */
export function stepOrders(book: OrderBook, input: OrderInput): OrderEvent[] {
  const { time, seconds, ship, answer } = input, { order } = book;
  const close = (wait: number) => { book.order = undefined; book.nextOrder = time + wait; };
  if (input.attack) { close(ATTACK_WAIT); return []; }
  if (!ship || (order && order.target !== ship.id)) { book.order = undefined; return []; }
  // Nothing is asked, and no time runs out, while the player is on the ground.
  if (!input.airborne) return [];
  if (!order) {
    if (time < book.nextOrder || !input.free || !input.inTouch || !ship.held || (!ship.named && !ship.told)) return [];
    const kind = ship.named ? "shadow" : "identify";
    book.order = { kind, target: ship.id, accepted: false, held: 0, idle: 0 };
    return [{ type: "order", kind, target: ship.id }];
  }
  if (order.kind === "identify" && ship.named) { close(NAMED_WAIT); return []; }
  const unwatched = (): OrderEvent[] => {
    close(LOST_SECONDS);
    book.lostUntil = book.nextOrder;
    return [{ type: "unwatched", target: ship.id }];
  };
  // The answer to a refusal already says that she goes unwatched.
  if (answer === "decline") { unwatched(); return []; }
  if (answer === "accept") { order.accepted = true; order.idle = 0; }
  if (order.kind === "shadow" && ship.rangeNm <= SHADOW_NM) {
    order.held += seconds;
    order.idle = 0;
    if (order.held < SHADOW_SECONDS) return [];
    close(input.shortHanded ? RELIEVED_WAIT / 2 : RELIEVED_WAIT);
    book.tension *= RELIEVED_SHARE;
    return [{ type: "relieved", target: ship.id }];
  }
  order.idle += seconds;
  // A call that nobody answered may never have been heard, so it costs nothing and is made again later.
  if (!order.accepted) { if (order.idle > ANSWER_SECONDS) close(UNANSWERED_WAIT); return []; }
  return order.idle > (order.held ? RETURN_SECONDS : REACH_SECONDS) ? unwatched() : [];
}

/** The player has just named the ship, and the next order about her is due. It follows at once if they can hear it. */
export const orderDue = ({ order, nextOrder }: OrderBook, time: number): boolean => !order && time > nextOrder - NAMED_WAIT - 1 && time < nextOrder + DUE_SECONDS;

/** Whether the player is still on a call they agreed to, given the contact they are heading for. `over` once, when the controller is done with them. */
export function followCall(call: string | undefined, heading: string | undefined, { accepted, engaged }: { accepted: (id: string) => boolean; engaged: (id: string) => boolean }): { call?: string; over: boolean } {
  if (call && call === heading && !engaged(call)) return { over: true };
  return { call: heading && (heading === call || accepted(heading)) ? heading : undefined, over: false };
}
