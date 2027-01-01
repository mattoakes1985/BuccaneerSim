/**
 * Phone controls: a fixed stick under the right thumb, a throttle lever under the left, and a few
 * buttons at the edges. Trim and stick contacts are independent. Styled after Gremlin Hunter.
 */
import { STICK_RADIUS, stickDemand, throttleRate, trimSwitch } from "./touchMap";
import { commandForCode, type CommandSink } from "./inputCommands";
import { definitionOf, powerText } from "./aircraftRegistry";
import type { FlightState } from "./simulation";
import { showConfiguration } from "./phoneControls";
import "./touch.css";

export interface TouchControls {
  /** Analogue demands that replace the keyboard's while a thumb is using them. */
  read: (throttle: number, seconds: number) => { pitch?: number; roll?: number; throttle?: number; pitchTrim?: number; brakes?: number };
  update: (state: FlightState) => void;
  reset: () => void;
}

export const isTouchDevice = (): boolean =>
  window.matchMedia("(pointer: coarse)").matches || new URLSearchParams(location.search).has("touch");


export function createTouchControls(command: CommandSink): TouchControls {
  document.body.classList.add("is-touch");
  const root = document.createElement("div");
  root.className = "touch";
  root.innerHTML = `
    <div class="t-strip"><span><b data-r="ias">0</b>KT</span><span><b data-r="alt">0</b>FT</span><span><b data-r="hdg">000</b>HDG</span><span hidden><b data-r="g">1.0</b>G</span><span hidden><b data-r="fuel">0</b>% FUEL</span></div>
    <div class="t-top"><button data-tap="KeyC">VIEW</button><button data-menu>•••</button></div>
    <div class="t-menu" hidden>
      <button data-tap="KeyB">BLOW</button>
      <button data-seat>NAV SEAT</button>
      <button data-all aria-pressed="false">ALL CONTROLS</button>
    </div>
    <div class="t-lever" aria-label="Throttle"><div class="t-fill"></div><div class="t-handle"></div><span data-r="thr">0%</span></div>
    <div class="t-config">
      <button data-tap="KeyG" data-r="gear">GEAR</button>
      <button data-tap="KeyF" data-r="flap">FLAP ▼</button>
      <button data-tap="KeyV">FLAP ▲</button>
      <button data-tap="KeyX" data-r="airbrake">AIRBRAKE</button>
    </div>
    <div class="t-trim" role="group" aria-label="Pitch trim">
      <button data-trim="up" aria-label="Trim nose up">TRIM +</button>
      <span data-r="trim" aria-label="Pitch trim setting">0.0%</span>
      <button data-trim="down" aria-label="Trim nose down">TRIM −</button>
    </div>
    <div class="t-ring"><div class="t-knob"></div></div>
    <button class="t-brake" data-hold="KeyW">BRAKE</button>
    <button class="t-release" data-tap="Space">RELEASE</button>
    <p class="t-turn">Turn the phone for a bigger view.</p>`;
  document.body.append(root);
  const get = <T extends HTMLElement>(selector: string): T => root.querySelector<T>(selector)!;
  const readout = (name: string): HTMLElement => get(`[data-r="${name}"]`);

  const menu = get(".t-menu");
  get("[data-menu]").addEventListener("click", () => { menu.hidden = !menu.hidden; });
  for (const button of root.querySelectorAll<HTMLButtonElement>("[data-tap]")) {
    button.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      const action = commandForCode(button.dataset.tap!);
      if (action) command(action);
      if (menu.contains(button)) menu.hidden = true;
    });
  }
  // Everything stays reachable: this shows every button, whatever the moment calls for.
  const all = get<HTMLButtonElement>("[data-all]");
  all.addEventListener("click", () => {
    all.setAttribute("aria-pressed", String(document.body.classList.toggle("all-controls")));
    all.classList.toggle("is-on", document.body.classList.contains("all-controls"));
    menu.hidden = true;
  });
  const config = get(".t-config");
  let configured = true;
  let brakeHeld = false;
  const trim = { up: trimSwitch(), down: trimSwitch() };
  for (const button of root.querySelectorAll<HTMLButtonElement>("[data-hold], [data-trim]")) {
    const control = trim[button.dataset.trim as keyof typeof trim];
    let pointer: number | null = null;
    const release = (cancel: boolean) => {
      if (cancel) control?.cancel();
      if (pointer === null) return;
      pointer = null;
      button.classList.remove("is-held");
      if (control) control.release();
      else brakeHeld = false;
    };
    button.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      if (pointer !== null) return;
      pointer = event.pointerId;
      button.setPointerCapture(pointer);
      button.classList.add("is-held");
      if (control) control.press();
      else brakeHeld = true;
    });
    for (const end of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
      button.addEventListener(end, event => { if (pointer === event.pointerId) release(end !== "pointerup"); });
    }
    window.addEventListener("blur", () => release(true));
    document.addEventListener("visibilitychange", () => { if (document.hidden) release(true); });
  }

  // Start on the ring and use the initial contact as neutral. Touch events
  // stay targeted at the original element even when the finger leaves the ring.
  const ring = get(".t-ring"), knob = get(".t-knob");
  let stick: { source: "touch" | "pointer"; id: number; x: number; y: number; pitch: number; roll: number } | null = null;
  const releaseStick = (): void => { stick = null; knob.style.transform = ""; ring.classList.remove("is-held"); };
  const startStick = (source: "touch" | "pointer", id: number, x: number, y: number): void => {
    stick = { source, id, x, y, pitch: 0, roll: 0 };
    knob.style.transform = "";
    ring.classList.add("is-held");
  };
  const moveStick = (x: number, y: number): void => {
    if (!stick) return;
    const dx = x - stick.x, dy = y - stick.y;
    const over = Math.max(1, Math.hypot(dx, dy) / STICK_RADIUS);
    knob.style.transform = `translate(${dx / over}px, ${dy / over}px)`;
    Object.assign(stick, stickDemand(dx, dy));
  };

  const checkStickTouch = (event: TouchEvent): void => {
    if (stick?.source !== "touch") return;
    const id = stick.id;
    if (!Array.from(event.touches).some(touch => touch.identifier === id)) releaseStick();
  };
  // Reconcile against the browser's active contacts on any touch event. A new
  // contact can recover the stick even if Safari never delivered the old end.
  for (const type of ["touchstart", "touchmove", "touchend", "touchcancel"] as const) {
    document.addEventListener(type, checkStickTouch, { capture: true, passive: true });
  }
  ring.addEventListener("touchstart", (event) => {
    event.preventDefault();
    if (stick) return;
    const touch = event.changedTouches[0];
    if (touch) startStick("touch", touch.identifier, touch.clientX, touch.clientY);
  }, { passive: false });
  ring.addEventListener("touchmove", (event) => {
    if (stick?.source !== "touch") return;
    const id = stick.id;
    const touch = Array.from(event.changedTouches).find(contact => contact.identifier === id);
    if (touch) moveStick(touch.clientX, touch.clientY);
  }, { passive: true });

  ring.addEventListener("pointerdown", (event) => {
    if (stick || event.pointerType === "touch" || event.button !== 0) return;
    event.preventDefault();
    ring.setPointerCapture(event.pointerId);
    startStick("pointer", event.pointerId, event.clientX, event.clientY);
  });
  ring.addEventListener("pointermove", (event) => {
    if (stick?.source === "pointer" && stick.id === event.pointerId) moveStick(event.clientX, event.clientY);
  });
  const endPointerStick = (event: PointerEvent): void => {
    if (stick?.source === "pointer" && stick.id === event.pointerId) releaseStick();
  };
  document.addEventListener("pointerup", endPointerStick, true);
  document.addEventListener("pointercancel", endPointerStick, true);
  ring.addEventListener("lostpointercapture", endPointerStick);

  const lever = get(".t-lever"), blow = get("[data-tap=KeyB]");
  let target: number | null = null;
  const setLever = (event: PointerEvent): void => {
    const box = lever.getBoundingClientRect();
    target = Math.max(0, Math.min(1, (box.bottom - 18 - event.clientY) / (box.height - 36)));
  };
  lever.addEventListener("pointerdown", (event) => { event.preventDefault(); lever.setPointerCapture(event.pointerId); setLever(event); });
  lever.addEventListener("pointermove", (event) => { if (lever.hasPointerCapture(event.pointerId)) setLever(event); });

  // A long press must not select text or open a menu; a hidden page must not leave a control held.
  for (const type of ["contextmenu", "selectstart"]) document.addEventListener(type, (event) => event.preventDefault());
  window.addEventListener("blur", releaseStick);
  window.addEventListener("pagehide", releaseStick);
  document.addEventListener("visibilitychange", () => { if (document.hidden) releaseStick(); });
  // Full screen where the browser allows it. iPhone Safari does not; Add to Home Screen does that there.
  document.addEventListener("pointerup", () => {
    if (!document.fullscreenElement) void document.documentElement.requestFullscreen?.({ navigationUI: "hide" }).catch(() => {});
  }, { once: true });

  // Buttons nobody is using fade back so the view stays clear.
  let quietAt = 0;
  const wake = () => {
    document.body.classList.remove("is-quiet");
    clearTimeout(quietAt);
    quietAt = window.setTimeout(() => document.body.classList.add("is-quiet"), 5000);
  };
  // Not while flying with the stick or throttle, which would keep them bright all the time.
  document.addEventListener("pointerdown", event => { if (!(event.target as Element).closest?.(".t-ring, .t-lever, .t-trim")) wake(); }, true);
  wake();

  const text = (element: HTMLElement, value: string): void => { if (element.textContent !== value) element.textContent = value; };
  return {
    read: (throttle, seconds) => {
      const pitchTrim = trim.up.read(seconds) - trim.down.read(seconds);
      return {
        ...(stick ? { pitch: stick.pitch, roll: stick.roll } : {}),
        ...(target === null ? {} : { throttle: throttleRate(target, throttle) }),
        ...(pitchTrim ? { pitchTrim } : {}),
        ...(brakeHeld ? { brakes: 1 } : {}),
      };
    },
    reset: () => { target = null; releaseStick(); trim.up.cancel(); trim.down.cancel(); },
    update: (state) => {
      text(readout("ias"), String(Math.round(state.indicatedAirspeedKnots)));
      text(readout("alt"), String(Math.round(state.heightAboveGroundMeters * 3.28084 / 10) * 10));
      text(readout("hdg"), String(Math.round(state.headingRadians * 180 / Math.PI + 360) % 360).padStart(3, "0"));
      text(readout("g"), state.loadFactor.toFixed(1));
      const { FUEL_CAPACITY_KG, automaticBlow } = definitionOf(state), fuel = state.fuelKg / FUEL_CAPACITY_KG;
      blow.hidden = !!automaticBlow;
      readout("g").parentElement!.hidden = state.loadFactor < 4;
      readout("fuel").parentElement!.hidden = fuel > 0.3 && !state.onGround;
      text(readout("fuel"), String(Math.round(100 * state.fuelKg / FUEL_CAPACITY_KG)));
      const trim = Math.round(state.pitchTrim * 1000) / 10;
      text(readout("trim"), `${trim > 0 ? "+" : ""}${trim.toFixed(1)}%`);
      const shown = target ?? state.throttle;
      lever.style.setProperty("--level", String(shown));
      text(readout("thr"), powerText({ ...state, throttle: shown }));
      text(readout("gear"), state.gearDown ? "GEAR DN" : "GEAR UP");
      readout("gear").classList.toggle("is-on", state.gearDown);
      text(readout("flap"), `FLAP ▼ ${state.flapSetting}`);
      readout("flap").classList.toggle("is-on", state.flapSetting > 0);
      readout("airbrake").classList.toggle("is-on", state.airbrake);
      configured = showConfiguration({ onGround: state.onGround, knots: state.indicatedAirspeedKnots, gearDown: state.gearDown, flapSetting: state.flapSetting,
        hookDown: !!state.carrier?.hook, landingOnCarrier: false }, configured);
      config.classList.toggle("is-clean", !configured);
      get(".t-brake").hidden = !state.onGround || (!!state.carrier && state.carrier.phase !== "flying" && state.carrier.phase !== "taxi");
    },
  };
}
