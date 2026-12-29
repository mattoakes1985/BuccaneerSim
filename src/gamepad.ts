/** Game controllers through the browser's Gamepad API: PS5 DualSense and Xbox pads out of the box, HOTAS and other devices by binding (press K). */
import { PAD_ACTIONS, PAD_LEGEND, bindButton, emptyProfile, movedAxis, padDemands, parseProfile, pressedEdges, standardProfile } from "./gamepadMap";
import type { AxisBinding, PadProfile } from "./gamepadMap";
import { heldDemands, type CommandSink, type InputCommand } from "./inputCommands";
import { throttleRate } from "./touchMap";

export interface GamepadControls {
  /** Analogue demands for this frame; empty when nothing is bound or moving so the keyboard still works. */
  read: (throttle: number) => { pitch?: number; roll?: number; yaw?: number; throttle?: number; brakes?: number; pitchTrim?: number; look?: { yaw: number; pitch: number } };
  connected: () => boolean;
  legend: string;
}

const storageKey = (id: string): string => `buccaneer.pad.v2.${id}`;
const AXES = [["pitch", "Pitch"], ["roll", "Roll"], ["yaw", "Rudder"]] as const;

export function createGamepadControls(command: CommandSink): GamepadControls {
  let active: number | undefined;
  let deviceId = "";
  let standard = false;
  let profile: PadProfile = emptyProfile();
  let previous: boolean[] = [];
  const invertPitch = new URLSearchParams(location.search).has("invertpitch");
  /** What the setup panel is waiting for. */
  let learning: { target: string; baseline: number[] } | undefined;
  let panelOpen = false;
  let throttleEngaged = false;
  let lastGap: number | undefined;
  let warnedLever = false;

  const notice = document.createElement("div");
  notice.className = "pad-notice is-hidden";
  document.body.appendChild(notice);
  const say = (text: string): void => {
    notice.textContent = text;
    notice.classList.remove("is-hidden");
    window.setTimeout(() => notice.classList.add("is-hidden"), 4000);
  };

  const panel = document.createElement("div");
  panel.className = "pad-panel is-hidden";
  document.body.appendChild(panel);
  const save = (): void => { try { localStorage.setItem(storageKey(deviceId), JSON.stringify(profile)); } catch { /* private mode: lasts this session */ } };

  const axisLabel = (b: AxisBinding | null): string => (b ? `axis ${b.index}${b.invert ? " (inverted)" : ""}` : "not set");
  const render = (): void => {
    if (active === undefined) {
      panel.innerHTML = `<h3>Controller setup</h3><p>No controller detected yet. Browsers only show a controller after you press a button or move a stick on it. Try that now, with the device plugged in (HOTAS: PC mode).</p><div class="r"><button data-close>Close</button></div>`;
      return;
    }
    const rows = ['<h3>Controller setup</h3><p data-pad-device></p><pre class="live" id="pad-live"></pre>'];
    const learningRow = (target: string): string => (learning?.target === target ? "Move it…" : "Bind");
    for (const [id, label] of AXES) {
      const b = profile[id];
      rows.push(`<div class="r"><span>${label}</span><i>${axisLabel(b)}</i><button data-bind="${id}">${learningRow(id)}</button><button data-invert="${id}">Invert</button></div>`);
    }
    const t = profile.throttle;
    rows.push(`<div class="r"><span>Throttle</span><i>${t ? (t.kind === "triggers" ? "R2 / L2" : `lever, axis ${t.index}${t.invert ? " (inverted)" : ""}`) : "not set"}</i><button data-bind="throttle">${learningRow("throttle")}</button><button data-invert="throttle">Invert</button></div>`);
    for (const a of PAD_ACTIONS) {
      const index = profile.buttons[a.id];
      rows.push(`<div class="r"><span>${a.label}</span><i>${index === null || index === undefined ? "not set" : `button ${index}`}</i><button data-bind="btn:${a.id}">${learningRow(`btn:${a.id}`)}</button></div>`);
    }
    rows.push(`<div class="r"><button data-reset>${standard ? "Reset to default" : "Clear all"}</button><button data-close>Done</button></div>`);
    panel.innerHTML = rows.join("");
    panel.querySelector("[data-pad-device]")!.textContent =
      deviceId.slice(0, 60) + (standard ? " (standard layout)" : " (not a standard layout: bind each control)");
  };
  const open = (): void => { panelOpen = true; panel.classList.remove("is-hidden"); render(); };
  const close = (): void => { panelOpen = false; learning = undefined; panel.classList.add("is-hidden"); };

  panel.addEventListener("click", (event) => {
    const el = (event.target as HTMLElement).closest("button");
    if (!el) return;
    if (el.dataset.close !== undefined) { close(); return; }
    if (el.dataset.reset !== undefined) { profile = standard ? standardProfile() : emptyProfile(); save(); render(); return; }
    if (el.dataset.invert) {
      const id = el.dataset.invert as "pitch" | "roll" | "yaw" | "throttle";
      const b = profile[id];
      if (b && "invert" in b) { (b as AxisBinding).invert = !b.invert; save(); render(); }
      return;
    }
    if (el.dataset.bind) {
      const p = refreshPad();
      if (!p) return;
      learning = { target: el.dataset.bind, baseline: Array.from(p.axes) };
      render();
    }
  });
  const selectPad = (p: Gamepad): void => {
    active = p.index;
    deviceId = p.id;
    standard = p.mapping === "standard";
    const saved = parseProfile((() => { try { return localStorage.getItem(storageKey(p.id)); } catch { return null; } })());
    profile = saved ?? (standard ? standardProfile() : emptyProfile());
    document.body.classList.add("has-gamepad");
    // A press that made the controller visible is not a new flight command.
    previous = p.buttons.map(button => button.pressed);
    throttleEngaged = false; lastGap = undefined; warnedLever = false;
    if (panelOpen) render();
    else if (!standard && !saved) open();
    if (standard) say("Controller connected — press K to remap");
    else say("Controller found — press K to bind its axes and buttons");
  };

  const clearPad = (): void => {
    if (active === undefined) return;
    active = undefined;
    learning = undefined;
    document.body.classList.remove("has-gamepad");
    if (panelOpen) render();
    say("Controller disconnected");
  };

  // The browser can report an existing pad without emitting a connection event
  // after the game has installed its listeners.
  const refreshPad = (): Gamepad | undefined => {
    let devices: readonly (Gamepad | null)[];
    try { devices = navigator.getGamepads?.() ?? []; }
    catch { devices = []; } // Controller access may be unavailable in an embedded view.
    const current = active === undefined ? null : devices[active];
    if (current?.connected && current.id === deviceId) return current;
    clearPad();
    for (const candidate of devices) {
      if (!candidate?.connected) continue;
      selectPad(candidate);
      return candidate;
    }
  };

  // While setup is open, the pad does not fly or trigger actions.
  window.addEventListener("keydown", (event) => {
    if (event.code !== "KeyK" || event.repeat) return;
    if (panelOpen) close();
    else {
      open();
      refreshPad();
    }
  });
  window.addEventListener("gamepadconnected", refreshPad);
  window.addEventListener("gamepaddisconnected", (event) => {
    if (event.gamepad.index === active && event.gamepad.id === deviceId) clearPad();
  });
  refreshPad();

  const learn = (p: Gamepad, down: boolean[]): void => {
    if (!learning) return;
    const { target, baseline } = learning;
    if (target.startsWith("btn:")) {
      const index = down.findIndex((d, i) => d && !previous[i]);
      if (index < 0) return;
      profile = bindButton(profile, target.slice(4), index);
    } else {
      const index = movedAxis(baseline, p.axes);
      if (index === undefined) return;
      const binding = { index, invert: false };
      if (target === "throttle") profile = { ...profile, throttle: { kind: "axis", ...binding } };
      else profile = { ...profile, [target]: binding };
    }
    learning = undefined;
    throttleEngaged = false; lastGap = undefined; warnedLever = false;
    save();
    render();
  };

  return {
    legend: PAD_LEGEND,
    connected: () => active !== undefined,
    read: (throttle) => {
      const p = refreshPad();
      if (!p) return {};
      const down = p.buttons.map(b => b.pressed);
      if (panelOpen) {
        learn(p, down);
        previous = down;
        const live = document.getElementById("pad-live");
        if (live) live.textContent = `axes   ${Array.from(p.axes, (v, i) => `${i}:${v.toFixed(2)}`).join("  ")}\nbuttons ${p.buttons.map((b, i) => (b.pressed ? String(i) : "")).filter(Boolean).join(" ") || "none pressed"}`;
        return {};
      }
      const byIndex = new Map<number, (typeof PAD_ACTIONS)[number]>();
      for (const a of PAD_ACTIONS) { const i = profile.buttons[a.id]; if (i !== null && i !== undefined) byIndex.set(i, a); }
      for (const index of pressedEdges(previous, down)) {
        const a = byIndex.get(index);
        if (a?.mode === "tap") command(a.id as InputCommand);
      }
      const held = (id: string) => {
        const index = profile.buttons[id];
        return index != null && byIndex.get(index)?.id === id && !!down[index];
      };
      previous = down;
      const d = padDemands(p, profile, invertPitch);
      const out: ReturnType<GamepadControls["read"]> = heldDemands(held("brake"), held("trimDown"), held("trimUp"));
      if (d.lookYaw || d.lookPitch) out.look = { yaw: d.lookYaw, pitch: d.lookPitch };
      if (d.pitch) out.pitch = d.pitch;
      if (d.roll) out.roll = d.roll;
      if (d.yaw) out.yaw = d.yaw;
      if (d.throttleRate) out.throttle = d.throttleRate;
      if (d.throttleTarget !== undefined) {
        // An absolute lever only takes over once it has been moved, so plugging in does not slam the engine to idle.
        // It engages when it matches the engine setting or sweeps across it, so a quick move cannot skip the match.
        const gap = d.throttleTarget - throttle;
        if (!throttleEngaged && (Math.abs(gap) < 0.05 || (lastGap !== undefined && Math.sign(gap) !== Math.sign(lastGap)))) throttleEngaged = true;
        lastGap = gap;
        if (!throttleEngaged && !warnedLever && Math.abs(gap) > 0.15) { warnedLever = true; say("Move the throttle lever through the engine setting to take control"); }
        if (throttleEngaged) out.throttle = throttleRate(d.throttleTarget, throttle);
      }
      return out;
    },
  };
}
