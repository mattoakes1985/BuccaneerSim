/** Pure mapping for the phone controls, kept free of the DOM so it can be tested. */
export const STICK_RADIUS = 50;
const DEAD_ZONE = 0.08;

/** One stick axis from -1 to 1, with a dead zone and finer movement near the centre. */
export function shapeAxis(value: number): number {
  const beyond = (Math.min(1, Math.abs(value)) - DEAD_ZONE) / (1 - DEAD_ZONE);
  return beyond > 0 ? Math.sign(value) * beyond ** 1.5 : 0;
}

/** Thumb offset in screen pixels (y down) to pilot demands: pulling the thumb down raises the nose. */
export function stickDemand(dx: number, dy: number): { pitch: number; roll: number } {
  const scale = STICK_RADIUS * Math.max(1, Math.hypot(dx, dy) / STICK_RADIUS);
  return { pitch: shapeAxis(dy / scale), roll: shapeAxis(dx / scale) };
}

/** The flight model takes a throttle rate; this drives it towards the lever position. */
export function throttleRate(target: number, current: number): number {
  return Math.max(-1, Math.min(1, (target - current) * 40));
}

// A quick tap can start and finish between renders. Queue a small trim
// pulse, then use the normal trim rate for as long as the button stays down.
export function trimSwitch() {
  let held = false, remaining = 0;
  return {
    press() { held = true; remaining = .06; },
    release() { held = false; },
    cancel() { held = false; remaining = 0; },
    read(seconds: number) {
      if (seconds <= 0) return 0;
      const demand = held ? 1 : Math.min(1, remaining / seconds);
      remaining = Math.max(0, remaining - seconds);
      return demand;
    },
  };
}
