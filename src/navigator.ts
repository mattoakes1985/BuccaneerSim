import { baseVector, type Airfield } from "./airfieldGeometry.ts";
import { deckApproach } from "./carrierUi.ts";
import type { FlightState } from "./simulation.ts";
import { stations, type Stores, type StrikeGuide } from "./stores.ts";
import clips from "./intercom.json" with { type: "json" };

export function headingText(angle: number) {
  return String((Math.round((angle * 180) / Math.PI) + 360) % 360).padStart(3, "0");
}

export type Call = keyof typeof clips;
type Destination = "ark" | "target" | "lossiemouth" | "kinloss";

// Timing and deadbands are game tuning. Re-evaluate the situation instead of queueing old calls.
export function createNavigator() {
  let lastTime = -Infinity,
    remaining = stations.length,
    impacts = 0,
    returning = false;
  const alternate = new Set<Call>();
  const said = new Map<string, number>();
  return (
    state: FlightState,
    stores: Stores,
    guide: StrikeGuide | null,
    base?: Airfield,
    guided = false,
    busyUntil = -1,
  ) => {
    const now = state.simulationTime;
    const call = (key: Call, repeat = 12, priority = false, detail = "", group: string = key) => {
      if (!priority && (now < busyUntil || now - lastTime < (guided ? 2.5 : 4))) return null;
      const interval =
        guided && !priority && Number.isFinite(repeat) ? Math.min(repeat, group === key ? 5 : 8) : repeat;
      if (now - (said.get(group) ?? -Infinity) < interval) return null;
      lastTime = now;
      said.set(group, now);
      const other = (key + "Alt") as Call;
      if (other in clips) {
        if (alternate.delete(key)) key = other;
        else alternate.add(key);
      }
      return { key, caption: clips[key].text + detail };
    };
    const vector = (destination: Destination, bearing: number, nm: number, changed = false) => {
      const d = bearing - state.headingRadians;
      const angle = Math.atan2(Math.sin(d), Math.cos(d));
      const direction = Math.abs(angle) < 0.09 ? "Ahead" : angle > 0 ? "Right" : "Left";
      return call(
        `${destination}${direction}`,
        changed ? 0 : 18,
        changed,
        `  ${headingText(bearing)}° · ${nm.toFixed(1)} NM`,
        destination,
      );
    };
    const c = state.carrier;
    if (c) {
      if (c.phase === "ready") return call("cat", Infinity);
      if (c.phase === "bolter" || c.phase === "miss") return call("bolter", 12, true);
      if (c.phase === "arrest" || c.phase === "stopped") {
        const wire = c.run!.wire;
        return call(wire === 1 ? "trap1" : wire === 2 ? "trap2" : wire === 3 ? "trap3" : "trap4", Infinity, true);
      }
      if (c.phase !== "flying") return null;
      const deck = deckApproach(state);
      if (!deck.final) return deck.range < 700 ? null : vector("ark", deck.bearing, deck.range / 1852);
      if (!state.gearDown || !c.hook)
        return call(!state.gearDown && !c.hook ? "both" : !c.hook ? "hook" : "gear", 6, true);
      if (deck.range < 65) return null;
      if (Math.abs(deck.height) > 3) return call(deck.height > 0 ? "high" : "low", 7);
      if (Math.abs(deck.error) > 5) return call(deck.error > 0 ? "left" : "right", 7);
      if (guided) {
        // Leave a gap for each range call and drop it if a correction
        // or a requested readback took us past the mark.
        for (const [range, marker] of [
          [1000, "km"],
          [500, "halfKm"],
          [200, "shortFinal"],
        ] as const) {
          const distance = deck.range - range;
          if (distance < -35 || distance > 150 || said.has(marker)) continue;
          if (distance > 0) return null;
          return call(marker, Infinity);
        }
      }
      return call("stable", 15);
    }
    if (!guide) return null;
    const away = stores.remaining < remaining;
    remaining = stores.remaining;
    const landed = stores.rounds.length - remaining - guide.falling;
    const result = landed > impacts;
    impacts = landed;
    const changed = returning !== stores.home;
    returning = stores.home;
    if (stores.hit && !said.has("hit")) return call("hit", Infinity, true);
    if (away && !stores.next)
      return call(
        remaining === 3 ? "away3" : remaining === 2 ? "away2" : remaining === 1 ? "away1" : "away0",
        Infinity,
        true,
      );
    if (result && !guide.falling && !stores.hit) return call(remaining ? "miss" : "empty", 0, true);
    if (state.onGround) return null;
    if (stores.home && base) {
      const home = baseVector(base, state.positionNed.x, state.positionNed.y);
      if (home.nauticalMiles < 0.55) return call("field", 25);
      if (home.nauticalMiles < 2 && !state.gearDown && state.heightAboveGroundMeters < 300)
        return call("fieldGear", 20);
      return vector(base.id === "kinloss" ? "kinloss" : "lossiemouth", home.bearing, home.nauticalMiles, changed);
    }
    if (guide.falling || !remaining) return null;
    if (guide.onTarget) return call("release", 5, true);
    const { range, along, across } = guide;
    if (along < 0 && range < 1200) return call("past", 15);
    const bearing = state.headingRadians + Math.atan2(across, along);
    if (range > 3200 || along < 0) return vector("target", bearing, range / 1852, changed);
    if (Math.abs(across) > 50) return call(across > 0 ? "easeRight" : "easeLeft", 7);
    if (guide.impact && along < 520) return call("standby", 9);
    return call("run", 16);
  };
}
