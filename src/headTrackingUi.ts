import type { HeadTrackingService } from "./headTrackingService";

/**
 * A small panel for webcam head tracking: enable, re-centre, sensitivity and a status line.
 * H turns it on or off and J re-centres; neither starts the camera on its own at load.
 * Add ?headdebug to the address to see the raw pose and detection cost.
 */
export function createHeadTrackingUi(service: HeadTrackingService): { update: () => void } {
  const panel = document.createElement("div");
  panel.className = "headtrack";
  panel.innerHTML = `
    <button type="button" data-action="toggle">Head tracking (H)</button>
    <button type="button" data-action="centre" hidden>Re-centre (J)</button>
    <label class="headtrack__gain" hidden>Sensitivity <input type="range" min="0.2" max="2.5" step="0.05"></label>
    <span class="headtrack__status" role="status"></span>
    <span class="headtrack__debug" hidden></span>`;
  document.body.append(panel);
  const toggle = panel.querySelector<HTMLButtonElement>("[data-action=toggle]")!;
  const centre = panel.querySelector<HTMLButtonElement>("[data-action=centre]")!;
  const gain = panel.querySelector<HTMLLabelElement>(".headtrack__gain")!;
  const range = gain.querySelector("input")!;
  const status = panel.querySelector<HTMLElement>(".headtrack__status")!;
  const debug = panel.querySelector<HTMLElement>(".headtrack__debug")!;
  const showDebug = new URLSearchParams(location.search).has("headdebug");
  range.value = String(service.sensitivity());

  const active = (): boolean => { const s = service.status().state; return s !== "off" && s !== "error"; };
  const flip = (): void => { if (active()) service.disable(); else void service.enable(); };
  toggle.addEventListener("click", () => { flip(); toggle.blur(); });
  centre.addEventListener("click", () => { service.recentre(); centre.blur(); });
  range.addEventListener("input", () => service.setSensitivity(Number(range.value)));
  window.addEventListener("keydown", (event) => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if ((event.target as HTMLElement | null)?.tagName === "INPUT") return;
    if (event.code === "KeyH") flip();
    else if (event.code === "KeyJ") service.recentre();
  });

  const render = (): void => {
    const { state, message } = service.status();
    const on = state !== "off" && state !== "error";
    toggle.textContent = on ? "Head tracking: on (H)" : "Head tracking (H)";
    centre.hidden = !on; gain.hidden = !on;
    status.textContent = state === "off" ? "" : message;
    panel.dataset.state = state;
  };
  service.onStatus(render);
  render();

  return {
    update: () => {
      const d = showDebug ? service.debug() : null;
      debug.hidden = !d;
      if (d) debug.textContent = `yaw ${d.yaw.toFixed(2)} pitch ${d.pitch.toFixed(2)} roll ${d.roll.toFixed(2)} · x ${d.x.toFixed(1)} y ${d.y.toFixed(1)} z ${d.z.toFixed(1)} · ${d.detectMs.toFixed(1)} ms ${d.hz.toFixed(0)} Hz`;
    },
  };
}
