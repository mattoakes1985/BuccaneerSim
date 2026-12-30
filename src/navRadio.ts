import { runwayApproach, legName } from "./sortie.ts";
import { fieldName } from "./landing.ts";
import type { Airfield } from "./airfieldGeometry.ts";
import { carrierPose, overDeck } from "./carrier.ts";
import { createVariety, lineText, speechSeconds, type Line } from "./navSpeech.ts";
import { createNavigator, headingText, relativeDirection, type Destination, type Call } from "./navigator.ts";
import { contacts, strikeName, type Contact, type StrikeId } from "./fleet.ts";
import type { FlightState } from "./simulation.ts";
import { byPlot, selectedShip, targetName, type Stores, type StrikeGuide } from "./stores.ts";

export type FollowUp = "turn" | "eta" | "clock";
export type NavCommand = Destination | FollowUp | "damage" | "nextShip" | "status" | "repeat" | "guide" | "quiet";
type NavMode = "normal" | "guided" | "quiet";
export interface Reply {
  keys: Call[];
  caption: string;
}
const phrase = (key: Call): Reply => ({ keys: [key], caption: lineText(key) });
const digits: Call[] = [
  "digit0",
  "digit1",
  "digit2",
  "digit3",
  "digit4",
  "digit5",
  "digit6",
  "digit7",
  "digit8",
  "digit9",
];
const readNumber = (value: string) => [...value].map((c) => (c === "." ? ("point" as const) : digits[Number(c)]));

// One position fix for both the spoken digits and caption, even if the
// aircraft or ship moves during playback. No changes to the selected route.
function vector(name: string, intro: Call, bearing: number, nm: number): Reply {
  if (nm < 0.05) return { ...phrase("overhead"), caption: name + " · Overhead" };
  const course = headingText(bearing),
    distance = nm.toFixed(1);
  return {
    keys: [
      intro,
      ...(intro in contacts ? ["bearing" as const] : []),
      ...readNumber(course),
      ...readNumber(distance),
      "miles",
    ],
    caption: `${name} · ${course}° · ${distance} NM`,
  };
}

function followUp(
  question: FollowUp,
  name: string,
  bearing: number,
  nm: number,
  state: FlightState,
  northMps: number,
  eastMps: number,
): Reply {
  if (nm < 0.05) return phrase("overhead");
  const { turn, clock } = relativeDirection(bearing, state.headingRadians);
  const course = headingText(bearing);
  if (question === "clock")
    return {
      keys: [`clock${clock}` as Call, "bearing", ...readNumber(course)],
      caption: `${name} · ${clock} o’clock · ${course}°`,
    };
  if (question === "turn") {
    if (Math.abs(turn) < 0.09) return { ...phrase("onCourse"), caption: `${name} · On course · ${course}°` };
    const side = turn > 0 ? "Right" : "Left";
    return {
      keys: [turn > 0 ? "comeRight" : "comeLeft", ...readNumber(course)],
      caption: `${name} · ${side} onto ${course}°`,
    };
  }
  if (state.onGround || Math.hypot(state.velocityNed.x, state.velocityNed.y) < 1) return phrase("stationary");
  const closing =
    (state.velocityNed.x - northMps) * Math.cos(bearing) + (state.velocityNed.y - eastMps) * Math.sin(bearing);
  if (closing <= 1) return phrase("opening");
  const seconds = (nm * 1852) / closing;
  if (seconds < 10) return phrase("closeBy");
  if (seconds >= 58 && seconds < 90) return phrase("minute");
  const mins = seconds >= 90;
  const value = String(mins ? Math.round(seconds / 60) : Math.round(seconds / 5) * 5);
  return {
    keys: ["closing", ...readNumber(value), mins ? "minutes" : "seconds"],
    caption: `${name} · About ${value} ${mins ? "min" : "sec"} at this rate`,
  };
}

function status(state: FlightState, stores: Stores): Reply {
  const gear = state.gearPosition;
  const keys: Call[] = [gear >= 0.98 ? "gearDown" : gear <= 0.02 ? "gearUp" : "moving"];
  const carrier = state.carrier;
  if (carrier) {
    keys.push(carrier.hookPosition >= 0.98 ? "hookDown" : carrier.hookPosition <= 0.02 ? "hookUp" : "hookMoving");
  }
  const counts: Call[] = ["clean", "one", "two", "three", "four", "five", "six", "seven", "eight"];
  keys.push(counts[stores.remaining]);
  const detail = ` · ${stores.ripple ? "Ripple" : "Single"}`;
  return {
    keys,
    caption: keys.map((k) => lineText(k).replace(/\.$/, "")).join(" · ") + ` · Flap ${state.flapSetting}${detail}`,
  };
}

/** Only the practice ships have names the navigator can say. */
const spoken = (id: StrikeId): Contact | undefined => id in contacts ? id as Contact : undefined;
const callsign = (id: StrikeId): Contact[] => { const name = spoken(id); return name ? [name] : []; };
export const replyDuration = (reply: Reply) => speechSeconds(reply.keys) + 0.45;

export function createNavRadio(fields: readonly Airfield[], base?: Airfield, initialMode: NavMode = "normal") {
  const automatic = createNavigator();
  let automaticUntil = -1,
    lastShip: StrikeId | undefined,
    lastObjective: Stores["objective"] | undefined,
    lastContact: string | undefined,
    lastLanding: Stores["landing"];
  let subject: Destination | undefined,
    previousFix: Destination | undefined,
    useClock = false;
  let last: Reply | undefined,
    mode: NavMode = initialMode,
    busyUntil = -1;
  const vary = createVariety();
  const acknowledge = (reply: Reply, now: number, remember = true) => {
    // The same answer twice running gets different words.
    if (remember && reply.keys.length === 1 && reply.caption === lineText(reply.keys[0])) reply = phrase(vary(reply.keys[0] as Line));
    if (remember) last = reply;
    busyUntil = now + Math.max(2.5, replyDuration(reply));
    return reply;
  };
  return {
    get mode() {
      return mode;
    },
    ask(command: NavCommand, state: FlightState, stores: Stores): Reply {
      const now = state.simulationTime;
      const question = command === "eta" || command === "turn" || command === "clock" ? command : undefined;
      if (question && !subject) return acknowledge(phrase("nothing"), now, false);
      if (command === "ark" || command === "target" || command === "lossiemouth" || command === "kinloss" || command === "inverness")
        subject = command;
      const fix = (name: string, key: Call, north: number, east: number, northMps = 0, eastMps = 0) => {
        const n = north - state.positionNed.x,
          e = east - state.positionNed.y,
          bearing = Math.atan2(e, n),
          nm = Math.hypot(n, e) / 1852;
        return acknowledge(
          question ? followUp(question, name, bearing, nm, state, northMps, eastMps) : vector(name, key, bearing, nm),
          now,
        );
      };
      const shipFix = () => {
        if (byPlot(stores, state)) {
          const { mark } = stores;
          if (!mark) return acknowledge(phrase("nothing"), now, false);
          return acknowledge(question ? followUp(question, mark.name, mark.bearing, mark.nm, state, 0, 0) : vector(mark.name, "toTarget", mark.bearing, mark.nm), now);
        }
        const { id, motion } = selectedShip(stores);
        return fix(strikeName(id), spoken(id) ?? "toTarget", motion.north, motion.east, motion.northMps, motion.eastMps);
      };
      const request = command === "turn" || command === "eta" || command === "clock" ? subject! : command;
      switch (request) {
        case "repeat":
          return acknowledge(last ?? phrase("nothing"), now, false);
        case "quiet":
          mode = mode === "quiet" ? "normal" : "quiet";
          return acknowledge(phrase(mode === "quiet" ? "quiet" : "routine"), now, false);
        case "guide":
          mode = mode === "guided" ? "normal" : "guided";
          return acknowledge(
            phrase(
              mode === "normal"
                ? "routine"
                : stores.objective === "ark"
                  ? "guideDeck"
                  : stores.objective === "lossiemouth"
                    ? "guideHome"
                    : "guideRun",
            ),
            now,
            false,
          );
        case "status":
          return acknowledge(status(state, stores), now);
        case "ark": {
          if (!state.carrier) return acknowledge(phrase("nothing"), now, false);
          const carrier = carrierPose(now);
          if (state.onGround && overDeck(carrier, state.positionNed.x, state.positionNed.y))
            return acknowledge(phrase("aboard"), now);
          return fix("Ark Royal", "toArk", carrier.north, carrier.east, carrier.northMps, carrier.eastMps);
        }
        case "damage": {
          if (!stores.training && stores.objective !== "target") return acknowledge(phrase("nothing"), now, false);
          const ship = selectedShip(stores);
          if (isFinite(ship.sunkAt)) return acknowledge({ keys: [...callsign(ship.id), "sunk"], caption: strikeName(ship.id) + " · Sunk" }, now);
          const key = isFinite(ship.disabledAt) ? "disabled" : isFinite(ship.hitAt) ? "smoke" : "afloat";
          return acknowledge({ keys: [...callsign(ship.id), key], caption: strikeName(ship.id) + " · " + lineText(key) }, now);
        }
        case "nextShip": {
          if (!stores.training) return acknowledge(phrase("nothing"), now, false);
          if (stores.ships.every((ship) => isFinite(ship.disabledAt))) return acknowledge(phrase("allOut"), now);
          if (!stores.remaining)
            return acknowledge(phrase(stores.ships.every((ship) => isFinite(ship.hitAt)) ? "allHit" : "noStores"), now);
          const index = stores.ships.findIndex((ship) => ship.id === stores.selected);
          const others = [...stores.ships.slice(index + 1), ...stores.ships.slice(0, index)];
          const next =
            others.find((ship) => !isFinite(ship.hitAt)) ?? others.find((ship) => !isFinite(ship.disabledAt));
          if (next) stores.selected = next.id;
          stores.objective = "target";
          subject = "target";
          return shipFix();
        }
        case "target":
          return shipFix();
        case "lossiemouth":
        case "kinloss":
        case "inverness": {
          const field = fields.find((f) => f.id === request);
          if (!field) return acknowledge(phrase("nothing"), now, false);
          const intro = ({ lossiemouth: "toLossie", kinloss: "toKinloss", inverness: "toInverness" } as const)[request];
          if (stores.objective === "lossiemouth" && request === (stores.landing?.field.id ?? "lossiemouth") && !state.onGround) {
            const a = runwayApproach(state, field, stores.landing?.runway), runway = "RWY " + a.number;
            if (a.goAround) return acknowledge(phrase("around"), now);
            if (a.flare) return acknowledge(phrase("roundOut"), now);
            if (a.final) {
              if (question)
                return acknowledge(followUp(question, runway, a.course, a.range / 1852, state, 0, 0), now);
              return acknowledge(vector(runway, intro, a.course, a.range / 1852), now);
            }
            return fix(legName(a), "toJoin", a.join[1], a.join[0]);
          }
          const [east, north] = field.runways[0].centre;
          return fix(fieldName(field), intro, north, east);
        }
      }
    },
    /** Something that cannot wait, even when the navigator was told to be quiet. */
    interrupt: (reply: Reply, now: number) => acknowledge(reply, now),
    update(state: FlightState, stores: Stores, guide: StrikeGuide | null): Reply | null {
      // Continue tracking releases and impacts even during silence, so a
      // later request never causes a previous event to be announced.
      if (lastObjective !== stores.objective || lastShip !== stores.selected || lastContact !== stores.contact || lastLanding !== stores.landing) {
        lastLanding = stores.landing;
        lastShip = stores.selected;
        lastContact = stores.contact;
        automaticUntil = -1;
        lastObjective = stores.objective;
        previousFix = undefined;
      }
      const message = automatic(state, stores, guide, base, mode === "guided", Math.max(busyUntil, automaticUntil));
      if (!message || mode === "quiet") return null;
      last = { keys: [message.key, ...(message.runway ? [`runway${message.runway}` as Call] : [])], caption: message.caption };
      if (message.course !== undefined) {
        last.keys.push("bearing", ...readNumber(headingText(message.course)));
        automaticUntil = state.simulationTime + replyDuration(last);
      }
      if (message.ship) {
        last.keys.unshift(...callsign(message.ship));
        if (
          message.ship === stores.selected &&
          spoken(message.ship) &&
          stores.objective === "target" &&
          stores.ships.some((ship) => ship.id !== message.ship && !isFinite(ship.disabledAt)) &&
          stores.remaining
        ) {
          last.keys.push("nextShip");
          last.caption += " " + lineText("nextShip");
        }
        automaticUntil = state.simulationTime + replyDuration(last);
      }
      if (message.fix) {
        const { destination, bearing, clock } = message.fix;
        if (destination === "target") last.caption = targetName(stores, state) + " · " + last.caption;
        useClock = destination === previousFix && !useClock;
        previousFix = destination;
        if (useClock) {
          last.keys.push(`clock${clock}` as Call);
          last.caption += ` · ${clock} o’clock`;
        }
        last.keys.push("bearing", ...readNumber(headingText(bearing)));
        automaticUntil = state.simulationTime + replyDuration(last);
      }
      if (mode === "guided" && guide && (message.key === "run" || message.key === "runAlt")) {
        const miles = (guide.range / 1852).toFixed(1);
        last.keys.push(...readNumber(miles), "miles");
        last.caption += "  " + miles + " NM";
        automaticUntil = state.simulationTime + replyDuration(last);
      }
      return last;
    },
  };
}
