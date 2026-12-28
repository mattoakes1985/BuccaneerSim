import { AIM, ANGLE, CLOSURE, DECK, GLIDE, carrierPose, deckPoint, deckTaxiStatus, landingOffset, wingsExtended } from "./carrier.ts";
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
      return wingsExtended(c) ? "CAT READY" : "WING FOLD";
    case "power":
      return "POWER";
    case "launch":
      return "LAUNCH";
    case "miss":
    case "bolter":
      return "GO AROUND";
    case "taxi":
      return deckTaxiStatus(state).atCat ? "ATTACH CAT" : "TAXI";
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

export function guidance(state: FlightState): string {
  const c = state.carrier!;
  const fold = c.wingFold;
  if (fold && fold.position !== Number(fold.selected)) {
    return (fold.selected ? "FOLDING WINGS · " : "EXTENDING WINGS · ") + Math.round(100 * fold.position) + "% FOLDED";
  }
  switch (c.phase) {
    case "ready":
      return wingsExtended(c) ? "BOW CATAPULT · READY" : "EXTEND WINGS WITH Z TO LAUNCH";
    case "power":
      return "POWER · " + Math.round(state.engineSpool * 100) + "%";
    case "launch":
      return "LAUNCH";
    case "bolter":
      return "BOLTER · GO AROUND";
    case "miss":
      return "MISSED DECK · PAUSE TO RETRY";
    case "arrest":
      return "WIRE " + c.run!.wire + " · ARRESTING";
    case "stopped":
      return "WIRE " + c.run!.wire + " · RELEASE WITH O";
    case "taxi": {
      const taxi = deckTaxiStatus(state);
      if (taxi.atCat) return "BOW CATAPULT · ATTACH WITH SPACE";
      if (taxi.distance < 3) {
        if (!wingsExtended(c)) return "BOW CATAPULT · EXTEND WINGS WITH Z";
        if (taxi.speed >= 2) return "BOW CATAPULT · BRAKE";
        if (Math.abs(taxi.headingError) >= 12 * Math.PI / 180) return "BOW CATAPULT · FACE THE BOW";
        return "BOW CATAPULT · CENTRE ON THE TRACK";
      }
      const degrees = Math.round(Math.abs(taxi.bearing) * 180 / Math.PI);
      const direction = degrees < 5 ? "AHEAD" : degrees + "° " + (taxi.bearing < 0 ? "LEFT" : "RIGHT");
      const landingArea = taxi.clear ? "CLEAR OF LANDING AREA" : "TAXI · CLEAR THE LANDING AREA";
      return landingArea + " · CAT " + Math.round(taxi.distance) + " M " + direction;
    }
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
