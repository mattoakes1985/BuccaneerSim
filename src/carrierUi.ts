import { AIM, ANGLE, CLOSURE, DECK, GLIDE, carrierPose, deckPoint, landingOffset } from "./carrier.ts";
import type { FlightState } from "./simulation";

export function deckApproach(state: FlightState) {
  const ship = carrierPose(state.simulationTime);
  const { along, across } = landingOffset(ship, state.positionNed);
  const range = Math.hypot(along, across);
  if (along > 0 || Math.abs(across) > 60 + range * 0.3 || range > 4000) {
    const bearing = Math.atan2(ship.east - state.positionNed.y, ship.north - state.positionNed.x);
    return { final: false as const, range, bearing };
  }
  // Project onto the landing line at arrival, accounting for the slow turn under the aircraft.
  const seconds = -along / CLOSURE;
  const future = carrierPose(state.simulationTime + seconds);
  const target = deckPoint(future, AIM.x, AIM.z);
  const heading = future.heading - ANGLE;
  const error =
    (state.positionNed.y + future.eastMps * seconds - target.y) * Math.cos(heading) -
    (state.positionNed.x + future.northMps * seconds - target.x) * Math.sin(heading);
  const height = state.altitudeMeters - DECK - 2.58 + GLIDE * along;
  return { final: true as const, range, error, height };
}

export function carrierCue(state: FlightState): string {
  const c = state.carrier!;
  switch (c.phase) {
    case "ready":
      return "CAT READY";
    case "power":
      return "POWER";
    case "launch":
      return "LAUNCH";
    case "miss":
    case "bolter":
      return "GO AROUND";
    case "stopped":
    case "arrest":
      return "WIRE " + c.run!.wire;
    case "flying": {
      const approach = deckApproach(state);
      if (!approach.final) return "ARK " + (approach.range / 1852).toFixed(1);
      if (!state.gearDown) return "GEAR UP";
      if (!c.hook) return "HOOK UP";
      return Math.round(approach.range) + " M";
    }
  }
}

function guidance(state: FlightState): string {
  const c = state.carrier!;
  switch (c.phase) {
    case "ready":
      return "BOW CATAPULT · READY";
    case "power":
      return "POWER · " + Math.round(state.engineSpool * 100) + "%";
    case "launch":
      return "LAUNCH";
    case "bolter":
      return "BOLTER · GO AROUND";
    case "miss":
      return "MISSED DECK · RETRY FINAL";
    case "arrest":
      return "WIRE " + c.run!.wire + " · ARRESTING";
    case "stopped":
      return "WIRE " + c.run!.wire + " · SECURED";
  }
  const approach = deckApproach(state);
  if (!approach.final) {
    const degrees = Math.round(360 + (approach.bearing * 180) / Math.PI) % 360;
    return "ARK " + String(degrees).padStart(3, "0") + "° · " + (approach.range / 1852).toFixed(1) + " NM";
  }
  const { range, error, height } = approach;
  const line = Math.abs(error) < 4 ? "LINE OK" : Math.round(Math.abs(error)) + (error > 0 ? " M RIGHT" : " M LEFT");
  const slope = Math.abs(height) < 2 ? "ON SLOPE" : Math.round(Math.abs(height)) + (height > 0 ? " M HIGH" : " M LOW");
  return Math.round(range) + " M · " + line + " · " + slope;
}

export function createCarrierUi() {
  document.body.classList.add("at-sea");
  document.querySelector("h1")!.textContent = "HMS ARK ROYAL";
  document.querySelector(".hud__brand p")!.textContent = "MORAY FIRTH · DECK PRACTICE";
  const hint = document.querySelector(".hud__hint")!;
  hint.innerHTML = hint.innerHTML.replace("SPACE RELEASE", "SPACE LAUNCH / HOOK · L FINAL · U DECK · Q NAV MENU");
  const panel = document.createElement("div");
  panel.className = "deck-controls";
  panel.innerHTML =
    '<button data-key="KeyU">DECK</button><button data-key="KeyL">FINAL</button><button data-key="Space">LAUNCH</button>';
  const status = document.createElement("div");
  status.className = "deck-status";
  document.body.append(panel, status);
  const action = panel.querySelectorAll("button")[2];
  for (const button of panel.querySelectorAll("button")) {
    button.addEventListener("click", () => {
      button.blur();
      for (const type of ["keydown", "keyup"])
        window.dispatchEvent(new KeyboardEvent(type, { code: button.dataset.key }));
    });
  }
  return (state: FlightState) => {
    const c = state.carrier!;
    const airborne = c.phase === "flying" || c.phase === "bolter";
    action.hidden = !airborne && c.phase !== "ready";
    action.textContent = airborne ? (c.hook ? "HOOK DN" : "HOOK UP") : "LAUNCH";
    action.classList.toggle("lit", c.hook || c.phase === "ready");
    const message = guidance(state);
    if (status.textContent !== message) status.textContent = message;
    status.classList.toggle("warn", ["bolter", "miss"].includes(c.phase));
  };
}
