/**
 * What the crew is told when they are shot at or damaged: warning lights, tones and the navigator's calls.
 * Sourced: the Buccaneer carried the ARI 18228 radar warning receiver in the rear cockpit; its single-seat version
 * sounded an "attention getter" and showed direction (https://on-target-aviation.com/harrier.html). So the navigator
 * hears the gun radar first and calls it. Provisional: every sound, light, caption, limit and the wording.
 * The cruiser's aim is not affected by any of this.
 */
import { damagedParts, overstrained, type DamagedPart } from "./airframeDamage.ts";
import { relativeDirection } from "./navigator.ts";
import { lineText, type Call, type Line } from "./navSpeech.ts";
import type { ShipGuns } from "./shipGuns.ts";
import type { FlightState } from "./simulation.ts";

export type Tone = "radar" | "chirp" | "hit";
export interface Alerts {
  /** The red attention lights are flashing. */
  attention: boolean;
  parts: readonly DamagedPart[];
  /** Always on show in the cockpit while there is something to say. */
  banner: string;
  /** Sounds and calls that start on this frame. */
  tone?: Tone;
  call?: { keys: Call[]; caption: string };
}

const words: Record<DamagedPart, Line> = { portWing: "portWing", starboardWing: "starboardWing", engine: "engineHurt",
  fuel: "losingFuel", controls: "stiffControls", skin: "skinHoles" };
const REPEAT_SECONDS = 20, CHIRP_SECONDS = 4, HIT_FLASH_SECONDS = 8, LOCK_FLASH_SECONDS = 4;

export function createCockpitAlerts(start: FlightState) {
  let last = start, known = new Set(damagedParts(start)), flashUntil = -Infinity, calledAt = -Infinity, chirpAt = Infinity, saidClock = 0, hitCalledAt = -Infinity;
  let was: "quiet" | "tracked" | "fired" = "quiet";
  return (guns: readonly ShipGuns[], flight: FlightState): Alerts => {
    const now = flight.simulationTime, parts = damagedParts(flight), before = last.airframe, d = flight.airframe;
    last = flight;
    const gun = flight.lost ? undefined : guns.find(g => g.tracking(now));
    const clock = gun ? relativeDirection(Math.atan2(gun.muzzle().east - flight.positionNed.y, gun.muzzle().north - flight.positionNed.x), flight.headingRadians).clock : 0;
    const where = `clock${clock}` as Line;
    const is = !gun ? "quiet" : gun.bursts.length ? "fired" : "tracked";
    const result: Alerts = { attention: false, parts, banner: "" };
    const say = (...keys: Line[]) => {
      result.call = { keys, caption: keys.map(key => /^clock\d/.test(key) ? `${key.slice(5)} o'clock.` : lineText(key)).join(" ") };
      calledAt = now;
      if (gun) saidClock = clock;
    };

    if (gun && was === "quiet") {
      result.tone = "radar"; flashUntil = Math.max(flashUntil, now + LOCK_FLASH_SECONDS); chirpAt = now + CHIRP_SECONDS;
      say("gunRadar", where);
    } else if (is === "fired" && was === "tracked") say("shooting", where, "keepTurning");
    else if (!gun && was !== "quiet" && !flight.lost) say("radarGone");
    else if (gun && (now - calledAt > REPEAT_SECONDS || (now - calledAt > 6 && saidClock && Math.min((clock - saidClock + 12) % 12, (saidClock - clock + 12) % 12) >= 3)))
      say("stillOnUs", where);
    // Once fired on, stay "fired" until she loses us: the gap between bursts is not news.
    was = !gun ? "quiet" : was === "fired" ? "fired" : is;
    if (gun && !result.tone && now >= chirpAt) { result.tone = "chirp"; chirpAt = now + CHIRP_SECONDS; }

    // A jump is a hit. Bending her in a hard turn creeps up instead, and is called once for each new fault.
    const jump = d && Math.max(Math.abs(d.wing - (before?.wing ?? 0)), d.drag - (before?.drag ?? 0), d.engine - (before?.engine ?? 0), d.controls - (before?.controls ?? 0), (d.leak - (before?.leak ?? 0)) / 6) > 0.02;
    const fresh = parts.filter(p => !known.has(p));
    known = new Set(parts);
    if (!flight.lost && (jump || fresh.length)) {
      result.tone = "hit"; flashUntil = now + HIT_FLASH_SECONDS;
      if (fresh.length || now - hitCalledAt > 8) {
        const news = (fresh.length ? fresh : parts).slice(0, 2).map(p => words[p]);
        say(jump ? fresh.length ? "weAreHit" : "hitAgain" : "bentHer", ...news);
        hitCalledAt = now;
      }
    }
    const over = !flight.lost && overstrained(flight);
    result.attention = over || (!flight.lost && now < flashUntil);
    result.banner = flight.lost ? "" : gun ? `${was === "fired" ? "UNDER FIRE" : "GUN RADAR"} · ${clock} O'CLOCK` : "";
    if (over) result.banner = ["OVER-G · EASE OFF", result.banner].filter(Boolean).join("\n");
    return result;
  };
}
