/**
 * When the flight is over: the aircraft has hit the sea, or the ground too hard or the wrong way up.
 * Every limit is a provisional game value. A wheels-up landing on level ground is still survivable.
 */
import { rotate, SIMULATION_STEP_SECONDS, type FlightEnvironment, type FlightState, type Vec3 } from "./simulation.ts";

export type Lost = "sea" | "ground" | "ship";

/** Metres from the centre of gravity: nose, tail cone, fin, wing tips, canopy and belly. Rough, from the model's outline. */
const OUTLINE: readonly Vec3[] = [{ x: 9, y: 0, z: 0 }, { x: -9, y: 0, z: 0 }, { x: -7, y: 0, z: -3 },
  { x: -1, y: 6.5, z: 0 }, { x: -1, y: -6.5, z: 0 }, { x: 3, y: 0, z: -1.5 }, { x: 0, y: 0, z: 1.4 }];
/** Meeting the ground faster than this is not a landing. Damage starts at 7. */
const FATAL_CLOSING_MPS = 15;
/** Beyond this lean, nothing that touches the ground is a wheel. */
const FATAL_TILT = Math.cos(60 * Math.PI / 180);

/** Call after each flight step. `before` is the state it started from. */
export function crashed(state: FlightState, before: FlightState, { groundHeightMetres: ground = () => 0, isSea }: FlightEnvironment): Lost | undefined {
  const phase = state.carrier?.phase;
  if (phase === "miss") return "ship";
  // On or held by the ship, she looks after herself.
  if (phase && phase !== "flying" && phase !== "bolter") return;
  const { x, y, z } = state.positionNed, here = ground(x, y);
  if (-z - here > 12) return;
  const touching = state.onGround || OUTLINE.some(point => {
    const at = rotate(state.orientation, point);
    return z + at.z >= -ground(x + at.x, y + at.y);
  });
  if (!touching) return;
  if (isSea?.(x, y)) return "sea";
  if (rotate(state.orientation, { x: 0, y: 0, z: 1 }).z < FATAL_TILT) return "ground";
  // Judged on the step before, because touching the ground has already taken the speed off. Rising ground counts too.
  const { positionNed: p, velocityNed: v } = before, step = SIMULATION_STEP_SECONDS;
  const rise = (ground(p.x + v.x * step, p.y + v.y * step) - ground(p.x, p.y)) / step;
  if (!before.onGround && v.z + rise > FATAL_CLOSING_MPS) return "ground";
}

export const lostText = (lost: Lost): string => ({
  sea: "You hit the sea. The aircraft is lost.",
  ground: "You hit the ground. The aircraft is lost.",
  ship: "You hit Ark Royal or the sea beside her. The aircraft is lost.",
})[lost];
