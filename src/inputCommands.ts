import type { FlightControls } from "./simulation.ts";
export const commandCodes = { release:"Space", airbrake:"KeyX", gear:"KeyG", blow:"KeyB", view:"KeyC", pause:"KeyP", flapDown:"KeyF", flapUp:"KeyV", wingFold:"KeyZ", hook:"KeyO", deck:"KeyU", approach:"KeyL", map:"KeyT", nextPoint:"KeyE", onTop:"Digit0", stopwatch:"KeyS", runway:"Digit9" } as const;
export type InputCommand = keyof typeof commandCodes;
export function commandForCode(code: string): InputCommand | undefined {
  return (Object.keys(commandCodes) as InputCommand[]).find(id => commandCodes[id] === code);
}
export type CommandSink = (command: InputCommand) => void;
export function heldDemands(brake: boolean, trimDown: boolean, trimUp: boolean): Partial<FlightControls> {
  const pitchTrim = Number(trimUp) - Number(trimDown);
  return { ...(brake ? { brakes: 1 } : {}), ...(trimDown || trimUp ? { pitchTrim } : {}) };
}
export function combineControls(keyboard: FlightControls, touch: Partial<FlightControls> = {}, pad: Partial<FlightControls> = {}): FlightControls {
  return { ...keyboard, ...touch, ...pad, brakes: Math.max(keyboard.brakes ?? 0, touch.brakes ?? 0, pad.brakes ?? 0) };
}
