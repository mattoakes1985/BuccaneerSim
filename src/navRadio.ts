import { baseVector, type Airfield } from "./airfieldGeometry.ts";
import { carrierPose, overDeck } from "./carrier.ts";
import clips from "./intercom.json" with { type: "json" };
import { createNavigator, headingText, type Call } from "./navigator.ts";
import { STRIKE_TARGET } from "./strikeMission.ts";
import type { FlightState } from "./simulation.ts";
import type { Stores, StrikeGuide } from "./stores.ts";

export type NavCommand = "target" | "ark" | "lossiemouth" | "kinloss" | "status" | "repeat" | "guide" | "quiet";
type NavMode = "normal" | "guided" | "quiet";
export interface Reply {
  keys: Call[];
  caption: string;
}
const phrase = (key: Call): Reply => ({ keys: [key], caption: clips[key].text });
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
    keys: [intro, ...readNumber(course), ...readNumber(distance), "miles"],
    caption: `${name} · ${course}° · ${distance} NM`,
  };
}

function status(state: FlightState, stores: Stores): Reply {
  const gear = state.gearPosition;
  const keys: Call[] = [gear >= 0.98 ? "gearDown" : gear <= 0.02 ? "gearUp" : "moving"];
  const carrier = state.carrier;
  if (carrier) {
    keys.push(carrier.hookPosition >= 0.98 ? "hookDown" : carrier.hookPosition <= 0.02 ? "hookUp" : "hookMoving");
  }
  const counts: Call[] = ["clean", "one", "two", "three", "four"];
  keys.push(counts[stores.remaining]);
  const detail = ` · ${stores.ripple ? "Ripple" : "Single"}`;
  return {
    keys,
    caption: keys.map((k) => clips[k].text.replace(/\.$/, "")).join(" · ") + ` · Flap ${state.flapSetting}${detail}`,
  };
}

export const replyDuration = (reply: Reply) => reply.keys.reduce((s, key) => s + clips[key].seconds, 0) + 0.45;

export function createNavRadio(fields: readonly Airfield[], base?: Airfield, initialMode: NavMode = "normal") {
  const automatic = createNavigator();
  let last: Reply | undefined,
    mode: NavMode = initialMode,
    busyUntil = -1;
  const acknowledge = (reply: Reply, now: number, remember = true) => {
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
      const fix = (name: string, key: Call, north: number, east: number) => {
        const n = north - state.positionNed.x,
          e = east - state.positionNed.y;
        return acknowledge(vector(name, key, Math.atan2(e, n), Math.hypot(n, e) / 1852), now);
      };
      switch (command) {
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
          return fix("Ark Royal", "toArk", carrier.north, carrier.east);
        }
        case "target":
          if (stores.hit) return acknowledge(phrase(stores.hit ? "hit" : "nothing"), now, false);
          return fix("Target", "toTarget", STRIKE_TARGET.northMetres, STRIKE_TARGET.eastMetres);
        case "lossiemouth":
        case "kinloss": {
          const field = fields.find((f) => f.id === command);
          if (!field) return acknowledge(phrase("nothing"), now, false);
          const { bearing, nauticalMiles } = baseVector(field, state.positionNed.x, state.positionNed.y);
          const kinloss = command === "kinloss";
          return acknowledge(
            vector(kinloss ? "Kinloss" : "Lossiemouth", kinloss ? "toKinloss" : "toLossie", bearing, nauticalMiles),
            now,
          );
        }
      }
    },
    update(state: FlightState, stores: Stores, guide: StrikeGuide | null): Reply | null {
      // Continue tracking releases and impacts even during silence, so a
      // later request never causes a previous event to be announced.
      const message = automatic(state, stores, guide, base, mode === "guided", busyUntil);
      if (!message || mode === "quiet") return null;
      last = { keys: [message.key], caption: message.caption };
      if (mode === "guided" && guide && (message.key === "run" || message.key === "runAlt")) {
        const miles = (guide.range / 1852).toFixed(1);
        last.keys.push(...readNumber(miles), "miles");
        last.caption += "  " + miles + " NM";
        busyUntil = state.simulationTime + replyDuration(last);
      }
      return last;
    },
  };
}
