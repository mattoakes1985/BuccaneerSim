import { onPatrol, STATION_NM } from "./airPatrol.ts";
import { RAID_STATION } from "./missionChoices.ts";
import { approachKnots, definitionOf, landingFlap } from "./aircraftRegistry.ts";
import type { Airfield } from "./airfieldGeometry.ts";
import { runwayApproach } from "./sortie.ts";
import { deckApproach } from "./carrierUi.ts";
import type { FlightState } from "./simulation.ts";
import { strikeName, type StrikeId } from "./fleet.ts";
import { byPlot, shipsHit, SIGHT_NM, strikeShips, type Stores, type StrikeGuide } from "./stores.ts";
import { createVariety, lineText, type Call, type Line } from "./navSpeech.ts";

export type { Call };

export function headingText(angle: number) {
  return String((Math.round((angle * 180) / Math.PI) + 360) % 360).padStart(3, "0");
}

const awayReports: Call[] = ["away0", "away1", "away2", "away3", "away4", "away5", "away6", "away7"];
export type Destination = "ark" | "target" | FieldId;
export type FieldId = "lossiemouth" | "kinloss" | "inverness";

export function relativeDirection(bearing: number, heading: number) {
  const turn = Math.atan2(Math.sin(bearing - heading), Math.cos(bearing - heading));
  const clock = (Math.round((turn * 6) / Math.PI) + 12) % 12 || 12;
  return { turn, clock };
}

type Message = {
  key: Call;
  /** Said after the call, when it is about lining up with a runway. */
  runway?: string;
  ship?: StrikeId;
  course?: number;
  caption: string;
  fix?: { destination: Destination; bearing: number; nm: number; clock: number };
};

// Timing and deadbands are game tuning. Re-evaluate the situation instead of queueing old calls.
/** The speed the recorded reminder names. */
const RECORDED_KNOTS = 130;
export function createNavigator() {
  let lastTime = -Infinity,
    remaining: number | undefined,
    impacts = 0,
    reported = 0,
    selected: StrikeId | undefined,
    contact: string | undefined,
    objective: Stores["objective"] | undefined,
    runway: Stores["landing"],
    landing = false,
    turning = false;
  const vary = createVariety();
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
    const call = (key: Call, repeat = 12, priority = false, detail = "", group: string = key): Message | null => {
      if (!priority && (now < busyUntil || now - lastTime < (guided ? 2.5 : 4))) return null;
      const interval =
        guided && !priority && Number.isFinite(repeat) ? Math.min(repeat, group === key ? 5 : 8) : repeat;
      if (now - (said.get(group) ?? -Infinity) < interval) return null;
      lastTime = now;
      said.set(group, now);
      const line = vary(key as Line);
      return { key: line, caption: lineText(line) + detail };
    };
    const vector = (destination: Destination, bearing: number, nm: number, changed = false, leg?: Call, place = "") => {
      const { turn, clock } = relativeDirection(bearing, state.headingRadians);
      const ahead = Math.abs(turn) < 0.09;
      if (turning && ahead && guided) {
        const steady = call("steady", 8);
        if (steady) turning = false;
        return steady;
      }
      const direction = ahead ? "Ahead" : turn > 0 ? "Right" : "Left";
      const message = call(
        leg ?? `${destination}${direction}`,
        changed ? 0 : 18,
        changed && now >= busyUntil,
        `  ${headingText(bearing)}° · ${nm.toFixed(1)} NM`,
        leg ?? destination,
      );
      if (message) {
        if (leg) message.caption = place + " · " + message.caption;
        message.fix = { destination, bearing, nm, clock };
        turning = !ahead;
      }
      return message;
    };
    const changed = objective !== undefined && (objective !== stores.objective || selected !== stores.selected || contact !== stores.contact || runway !== stores.landing);
    runway = stores.landing;
    selected = stores.selected;
    contact = stores.contact;
    if (changed) {
      landing = false;
      said.clear();
      turning = false;
      lastTime = -Infinity;
    }
    objective = stores.objective;
    const c = state.carrier;
    if (c) {
      if (c.phase === "ready") return call("cat", Infinity);
      if (c.phase === "bolter" || c.phase === "miss") return call("bolter", 12, true);
      if (c.phase === "arrest" || c.phase === "stopped") {
        const wire = c.run!.wire;
        return call(wire === 1 ? "trap1" : wire === 2 ? "trap2" : wire === 3 ? "trap3" : "trap4", Infinity, true);
      }
      if (c.phase !== "flying") return null;
    }
    if (guide) {
      const away = stores.remaining < (remaining ?? stores.rounds.length);
      const rearmed = remaining !== undefined && stores.remaining > remaining;
      remaining = stores.remaining;
      const landed = stores.rounds.length - remaining - guide.falling;
      // Rearming replaces spent rounds, so count impacts afresh from the new load.
      if (rearmed) impacts = reported = landed;
      const result = landed > impacts;
      impacts = landed;

      // Wait for the whole salvo so a trailing miss can't contradict a hit.
      const ship =
        result && !guide.falling ? stores.rounds.slice(reported, landed).find((r) => r.hitId)?.hitId : undefined;
      if (result && !guide.falling) reported = landed;
      if (ship) {
        const disabled = isFinite(strikeShips(stores).find((s) => s.id === ship)!.disabledAt);
        const practice = stores.ships.some((s) => s.id === ship);
        const allStopped = practice && stores.ships.every((s) => isFinite(s.disabledAt));
        const finished = practice && !remaining && shipsHit(stores) === stores.ships.length;
        const hit = call(allStopped ? "allOut" : finished ? "allHit" : disabled ? "disabled" : "hit", 0, true)!;
        return { ...hit, ship, caption: strikeName(ship) + " · " + hit.caption };
      }
      if (away && !stores.next) return call(awayReports[remaining], Infinity, true);
      if (result && !guide.falling) return call(remaining ? "miss" : "empty", 0, true);
    }
    if (objective === "free") return null;
    if (c && objective === "ark") {
      if (stores.talkdown) return null;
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
    const field = stores.landing?.field ?? base;
    if (objective === "lossiemouth" && field) {
      const a = runwayApproach(state, field, stores.landing?.runway), speed = approachKnots(state), knots = speed + " KT", flap = landingFlap(state), { automaticBlow } = definitionOf(state);
      if (state.onGround) {
        if (a.onRunway && landing) {
          landing = false;
          return call("touchdown", Infinity, true);
        }
        if (a.onRunway && guided && said.has("touchdown") && state.indicatedAirspeedKnots > 40)
          return call("rollout", Infinity);
        return null;
      }
      if (a.goAround) return call("around", 10, true);
      if (!a.final && !a.flare) {
        if (landing) {
          said.clear();
          landing = false;
        }
        // The radar controller gives the headings.
        if (stores.talkdown) return null;
        if (
          a.leg !== "downwind" &&
          a.nm < 3 &&
          said.has(a.leg) &&
          state.indicatedAirspeedKnots > speed + 25 &&
          now - (said.get("landingSpeed") ?? -Infinity) > 18
        ) {
          return call(speed === RECORDED_KNOTS ? "landingSpeed" : "tooFast", 18);
        }
        const leg = vector(field.id as FieldId, a.bearing, a.nm, changed, a.leg, `${a.place} ${a.number}`);
        // The runway is named when it is chosen and when turning in for it.
        return leg && (changed || a.leg === "turnIn") ? { ...leg, runway: a.number } : leg;
      }
      if (!landing) {
        landing = true;
        turning = false;
        said.clear();
      }
      if (!state.gearDown) {
        const warning = call("fieldGear", 8, true);
        if (warning) return warning;
      }
      if (a.flare) return state.verticalSpeedMps < -1 ? call("roundOut", Infinity, true) : null;
      if (a.range < 220 || stores.talkdown) return null;
      // Give one correction at a time. Keep less urgent items available while
      // an earlier warning is cooling down, without calling an unstable pass good.
      const corrections: [Call, string][] = [];
      if (a.pace === "slow") corrections.push(["tooSlow", " · " + knots]);
      if (a.slopeCue === "low") corrections.push(["belowPath", ""]);
      if (a.turn !== "steady") corrections.push([a.turn, ""]);
      if (a.slopeCue === "high") corrections.push(["abovePath", ""]);
      if (a.pace === "fast") corrections.push(["tooFast", " · " + knots]);
      else if (state.flapSetting < flap.setting) corrections.push(["flaps", " · " + flap.text]);
      else if (!state.blow && !automaticBlow) corrections.push(["checkBlow", ""]);
      for (const [key, detail] of corrections) {
        const message = call(key, 8, false, detail);
        if (!message) continue;
        if (key === "left" || key === "right") {
          message.course = a.course;
          message.caption += " " + headingText(a.course) + "°";
        }
        return message;
      }
      if (!state.gearDown || corrections.length || a.line !== "centre") return null;
      // Reserve room before each distance mark and drop missed marks.
      for (const [range, key] of [
        [2000, "twoKm"],
        [1000, "km"],
        [500, "halfKm"],
        [300, "threshold"],
      ] as const) {
        if (!guided && (range === 2000 || range === 500)) continue;
        if (said.has(key) || a.range < range - 70) continue;
        if (a.range <= range) return call(key, Infinity);
        if (a.range - range < (guided ? 180 : 290)) return null;
      }
      if (a.range > 2200 && !said.has("onFinal")) {
        const final = call("onFinal", Infinity, false, "  RWY " + a.number);
        return final && { ...final, runway: a.number };
      }
      if (speed === RECORDED_KNOTS && a.range > 2100 && !said.has("landingSpeed")) return call("landingSpeed", Infinity);
      // Keep stable reminders spaced even in talk-down mode.
      if (a.range < 1000 || now - (said.get("stable") ?? said.get("onFinal") ?? -Infinity) < 12) return null;
      return call("stable", 12, false, "  RWY " + a.number);
    }
    if (state.onGround) return null;
    if (objective === "contact" || (guide && !guide.falling && !guide.complete && byPlot(stores, state)))
      // Close to the mark there is more to be seen out of the window than on the plot. Anywhere on a patrol station will do.
      return stores.mark && stores.mark.nm > (onPatrol(stores) || stores.contact === RAID_STATION ? STATION_NM : SIGHT_NM) ? vector("target", stores.mark.bearing, stores.mark.nm, changed) : null;
    if (!guide || objective !== "target" || guide.falling || guide.complete) return null;
    if (guide.onTarget) return call("release", 5, true);
    const { range, along, across } = guide;
    if (along < 0 && range < 1200) return call("past", 15);
    const bearing = guide.bearing;
    if (range > 3200 || along < 0 || (range > 1200 && Math.abs(across) > 250))
      return vector("target", bearing, range / 1852, changed);
    if (Math.abs(across) > 50) return call(across > 0 ? "easeRight" : "easeLeft", 7);
    if (guide.impact && along < 520) return call("standby", 9);
    return call("run", 16);
  };
}
