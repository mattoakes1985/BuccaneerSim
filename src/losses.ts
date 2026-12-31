/**
 * What Britain has lost in fights, who covers for it, and how long it stays lost.
 * A loss lasts whole flights: it is made good only between flights, never in the middle of one.
 * Kept free of the simulator, because the start menu reads it. Every length of time is a provisional game value.
 */
export const LOSABLE = ["buccaneer", "nimrod"] as const;
export type Losable = (typeof LOSABLE)[number];
/** `at` is on the Soviets' clock, which also runs between flights. */
export interface Loss { who: Losable; at: number }

const HOUR = 3600;
/** One flight and the gap after it take about four hours, so roughly three flights for a Buccaneer (Matt, 2026-12-31) and four for the Nimrod. */
export const GONE_SECONDS: Record<Losable, number> = { buccaneer: 12 * HOUR, nimrod: 16 * HOUR };
const NIMROD = "aircraft:nimrod-patrol-1", ARK_BUCCANEER = "aircraft:ark-buccaneer-1";

const lasting = (age: number) => ({ who, at }: Loss) => age - at < GONE_SECONDS[who];
/** Between flights: replacements arrive for what was lost long enough ago. */
export const madeGood = (losses: readonly Loss[], age: number): Loss[] => losses.filter(lasting(age));
export const isLost = (losses: readonly Loss[] | undefined, who: Losable): boolean => !!losses?.some(l => l.who === who);

/** Aircraft that are not flying: the Nimrod herself, and Ark Royal's Buccaneer while the player's squadron has it. */
export const missing = (losses: readonly Loss[] | undefined): ReadonlySet<string> =>
  new Set([...(isLost(losses, "nimrod") ? [NIMROD] : []), ...(isLost(losses, "buccaneer") ? [ARK_BUCCANEER] : [])]);

const NUMBERS = ["no", "one", "two", "three", "four"];
/** For the start menu: who is short, who is covering, and once, that they are back. */
export function lossSignals(losses: readonly Loss[], age: number, cruiserGone = false): string[] {
  const still = madeGood(losses, age), planes = still.filter(l => l.who === "buccaneer").length;
  const back = (who: Losable) => isLost(losses, who) && !isLost(still, who);
  return [
    planes ? `Your squadron is ${NUMBERS[planes] ?? planes} Buccaneer${planes > 1 ? "s" : ""} short. Ark Royal has lent you hers.` : back("buccaneer") ? "Your squadron is back to strength. Ark Royal has her Buccaneer again." : "",
    isLost(still, "nimrod") ? "We have lost our Nimrod. A Shackleton is looking for ships instead, and sees less far." : back("nimrod") ? "A new Nimrod has arrived and is out on patrol." : "",
    cruiserGone ? "The Soviets have not replaced their cruiser." : "",
  ].filter(Boolean);
}

/** Takes saved or typed data, which may be damaged: anything unusable is left off. */
export const readLosses = (value: unknown, now: number): Loss[] => (Array.isArray(value) ? value : []).flatMap((l): Loss[] =>
  l && LOSABLE.includes(l.who) && typeof l.at === "number" && l.at >= 0 && l.at <= now ? [{ who: l.who, at: l.at }] : []).slice(-20);
/** `?lost=nimrod,buccaneer` begins with these gone. */
export const lossesFromLink = (text: string | null): Loss[] => (text ?? "").split(",").flatMap(who => LOSABLE.includes(who as Losable) ? [{ who: who as Losable, at: 0 }] : []);
