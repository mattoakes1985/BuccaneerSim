/** Pilot-facing keyboard contract. Positive pitch is stick aft in the FDM. */
export function keyboardAxisTargets(pressed: ReadonlySet<string>): { pitch: number; roll: number; yaw: number; throttle: number; brakes: number; pitchTrim: number } {
  const axis = (positive: string, negative: string): number => Number(pressed.has(positive)) - Number(pressed.has(negative));
  return {
    pitch: axis("ArrowDown", "ArrowUp"),
    roll: axis("ArrowRight", "ArrowLeft"),
    yaw: axis("Period", "Comma") || axis("KeyD", "KeyA"),
    throttle: axis("Equal", "Minus") || axis("NumpadAdd", "NumpadSubtract"),
    brakes: Number(pressed.has("KeyW")),
    pitchTrim: axis("BracketRight", "BracketLeft"),
  };
}
