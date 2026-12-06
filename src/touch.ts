/**
 * Phone controls: a floating stick under the right thumb, a throttle lever under the left, and a few
 * buttons at the edges. Buttons send the same key codes as the keyboard. Styled after Gremlin Hunter.
 */
import { STICK_RADIUS, stickDemand, throttleRate } from "./touchMap";
import type { FlightState } from "./simulation";
import "./touch.css";

export interface TouchControls {
  /** Analogue demands that replace the keyboard's while a thumb is using them. */
  read: (throttle: number) => { pitch?: number; roll?: number; throttle?: number };
  update: (state: FlightState) => void;
  reset: () => void;
}

export const isTouchDevice = (): boolean =>
  window.matchMedia("(pointer: coarse)").matches || new URLSearchParams(location.search).has("touch");

const key = (type: "keydown" | "keyup", code: string): void => { window.dispatchEvent(new KeyboardEvent(type, { code, cancelable: true })); };

export function createTouchControls(): TouchControls {
  document.body.classList.add("is-touch");
  const root = document.createElement("div");
  root.className = "touch";
  root.innerHTML = `
    <div class="t-strip"><span><b data-r="ias">0</b>KT</span><span><b data-r="alt">0</b>FT</span><span><b data-r="hdg">000</b>HDG</span><span><b data-r="g">1.0</b>G</span></div>
    <div class="t-top"><button data-tap="KeyC">VIEW</button><button data-menu>•••</button></div>
    <div class="t-menu" hidden>
      <button data-tap="KeyR">AIR START</button><button data-tap="KeyT">RUNWAY</button>
      <button data-tap="KeyB">BLOW</button><button data-hold="BracketLeft">TRIM −</button><button data-hold="BracketRight">TRIM +</button>
    </div>
    <div class="t-lever" aria-label="Throttle"><div class="t-fill"></div><div class="t-handle"></div><span data-r="thr">0%</span></div>
    <div class="t-config">
      <button data-tap="KeyG" data-r="gear">GEAR</button>
      <button data-tap="KeyF" data-r="flap">FLAP ▼</button>
      <button data-tap="KeyV">FLAP ▲</button>
      <button data-tap="KeyX" data-r="airbrake">AIRBRAKE</button>
    </div>
    <div class="t-zone"><div class="t-ring"><div class="t-knob"></div></div></div>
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
      key("keydown", button.dataset.tap!);
      key("keyup", button.dataset.tap!);
      if (menu.contains(button)) menu.hidden = true;
    });
  }
  for (const button of root.querySelectorAll<HTMLButtonElement>("[data-hold]")) {
    button.addEventListener("pointerdown", (event) => { event.preventDefault(); button.setPointerCapture(event.pointerId); key("keydown", button.dataset.hold!); });
    for (const end of ["pointerup", "pointercancel", "lostpointercapture"]) button.addEventListener(end, () => key("keyup", button.dataset.hold!));
  }

  // The stick appears where the thumb lands, so there is nothing to aim for.
  const zone = get(".t-zone"), ring = get(".t-ring"), knob = get(".t-knob");
  let stick: { id: number; x: number; y: number; pitch: number; roll: number } | null = null;
  const releaseStick = (): void => { stick = null; ring.removeAttribute("style"); knob.style.transform = ""; ring.classList.remove("is-held"); };
  zone.addEventListener("pointerdown", (event) => {
    if (stick) return;
    event.preventDefault();
    zone.setPointerCapture(event.pointerId);
    stick = { id: event.pointerId, x: event.clientX, y: event.clientY, pitch: 0, roll: 0 };
    const box = zone.getBoundingClientRect();
    Object.assign(ring.style, { left: `${event.clientX - box.left}px`, top: `${event.clientY - box.top}px`, right: "auto", bottom: "auto", margin: "-60px 0 0 -60px" });
    ring.classList.add("is-held");
  });
  zone.addEventListener("pointermove", (event) => {
    if (stick?.id !== event.pointerId) return;
    const dx = event.clientX - stick.x, dy = event.clientY - stick.y;
    const over = Math.max(1, Math.hypot(dx, dy) / STICK_RADIUS);
    knob.style.transform = `translate(${dx / over}px, ${dy / over}px)`;
    Object.assign(stick, stickDemand(dx, dy));
  });
  for (const end of ["pointerup", "pointercancel"]) zone.addEventListener(end, (event) => { if (stick?.id === (event as PointerEvent).pointerId) releaseStick(); });

  const lever = get(".t-lever");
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
  // Full screen where the browser allows it. iPhone Safari does not; Add to Home Screen does that there.
  document.addEventListener("pointerup", () => {
    if (!document.fullscreenElement) void document.documentElement.requestFullscreen?.({ navigationUI: "hide" }).catch(() => {});
  }, { once: true });

  const text = (element: HTMLElement, value: string): void => { if (element.textContent !== value) element.textContent = value; };
  return {
    read: (throttle) => ({
      ...(stick ? { pitch: stick.pitch, roll: stick.roll } : {}),
      ...(target === null ? {} : { throttle: throttleRate(target, throttle) }),
    }),
    reset: () => { target = null; releaseStick(); },
    update: (state) => {
      text(readout("ias"), String(Math.round(state.indicatedAirspeedKnots)));
      text(readout("alt"), String(Math.round(state.heightAboveGroundMeters * 3.28084 / 10) * 10));
      text(readout("hdg"), String(Math.round(state.headingRadians * 180 / Math.PI + 360) % 360).padStart(3, "0"));
      text(readout("g"), state.loadFactor.toFixed(1));
      const shown = target ?? state.throttle;
      lever.style.setProperty("--level", String(shown));
      text(readout("thr"), `${Math.round(shown * 100)}%`);
      text(readout("gear"), state.gearDown ? "GEAR DN" : "GEAR UP");
      readout("gear").classList.toggle("is-on", state.gearDown);
      text(readout("flap"), `FLAP ▼ ${state.flapSetting}`);
      readout("flap").classList.toggle("is-on", state.flapSetting > 0);
      readout("airbrake").classList.toggle("is-on", state.airbrake);
      get(".t-brake").hidden = !state.onGround;
    },
  };
}
