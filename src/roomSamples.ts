/** `?room=quiet` and `?room=incident` open the start menu on two made-up worlds, to compare how it looks. Neither touches the saved world. */
const HOUR = 3600, BEAR = "aircraft:bear-patrol-1", CRUISER = "ship:sverdlov-1";
const base = { version: 1, ships: { alpha: 0, bravo: 0, charlie: 0 }, stocks: { fuelKg: 20_000, stores: 24 } };
const samples = {
  quiet: { ...base, time: 3 * HOUR, theatre: { alert: "normal", readiness: "ready" },
    soviet: { age: 20 * HOUR, leftAt: 16 * HOUR, notes: [{ at: 11 * HOUR, note: "shipShadowed" }, { at: 15 * HOUR, note: "arkTurned" }, { at: 18 * HOUR, note: "passed" }] },
    measures: { encounters: [{ who: CRUISER, verdict: "calm", player: true, at: 11 * HOUR }, { who: BEAR, verdict: "calm", player: true, at: 15.5 * HOUR }] },
    exercises: [{ kind: "ship", time: 1900, met: 2, of: 4 }, { kind: "range", time: 4100, met: 3, of: 3, figure: 38 }, { kind: "red", time: 7400, met: 3, of: 4, figure: 74 }, { kind: "ship", time: 10_300, met: 4, of: 4 }] },
  incident: { ...base, time: 4 * HOUR, stocks: { fuelKg: 9000, stores: 3 }, theatre: { alert: "high", readiness: "turnround", losses: [{ who: "nimrod", at: 23 * HOUR }, { who: "buccaneer", at: 23.2 * HOUR }] },
    soviet: { age: 28 * HOUR, leftAt: 24 * HOUR, notes: [{ at: 19 * HOUR, note: "probeUnmet" }, { at: 21 * HOUR, note: "shipTrail" }, { at: 23 * HOUR, note: "nimrodDowned" }, { at: 23.2 * HOUR, note: "shipDowned" }, { at: 25 * HOUR, note: "arkStayed", after: "unanswered" }, { at: 27 * HOUR, note: "shipCoast" }] },
    measures: { encounters: [{ who: BEAR, verdict: "aggressive", player: true, at: 15 * HOUR }, { who: CRUISER, verdict: "provoked", player: true, at: 23.2 * HOUR }] },
    exercises: [{ kind: "ship", time: 1900, met: 2, of: 4 }, { kind: "range", time: 4100, met: 2, of: 3, figure: 61 }, { kind: "red", time: 7400, met: 0, of: 4, lost: true }] },
};
export const roomSample = (name: string | null): string | undefined => name && Object.hasOwn(samples, name) ? JSON.stringify(samples[name as keyof typeof samples]) : undefined;
