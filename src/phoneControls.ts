/** Which buttons are worth their space right now. On a phone everything else stays behind the ••• button; on a computer the keys always work. */
export interface PhoneFlight {
  onGround: boolean;
  knots: number;
  gearDown: boolean;
  flapSetting: number;
  hookDown: boolean;
  /** Metres to the carrier, or undefined where there is none. */
  carrierMetres?: number;
  landingOnCarrier: boolean;
}

// Provisional: above the approach and well below cruise, with a gap so the buttons never flicker at one speed.
const SHOW_BELOW = 270, HIDE_ABOVE = 310;
const HOOK_SHOW = 10 * 1852, HOOK_HIDE = 12 * 1852;

/** Gear and flaps: on the ground, while slow, and for as long as any of them is out. `shown` is the last answer. */
export const showConfiguration = (f: PhoneFlight, shown: boolean) =>
  f.onGround || f.gearDown || f.flapSetting > 0 || f.knots < (shown ? HIDE_ABOVE : SHOW_BELOW);

/** The hook: near the ship, when going back to her, and always while it is down. */
export const showHook = (f: PhoneFlight, shown: boolean) =>
  f.hookDown || f.landingOnCarrier || (f.carrierMetres !== undefined && f.carrierMetres < (shown ? HOOK_HIDE : HOOK_SHOW));

/** Weapons: when there is something to attack or go and look at, and for as long as the bay is open or bombs are falling. */
export const showWeapons = (objective: string, busy: boolean) => busy || objective === "target" || objective === "contact";
