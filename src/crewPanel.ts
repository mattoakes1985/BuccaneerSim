import type { FlightState } from "./simulation";
import type { Stores, StrikeGuide } from "./stores";
import type { Airfield } from "./airfieldGeometry";
import { createNavigator } from "./navigator";
import "./crewPanel.css";

import type { createFlightAudio } from "./flightAudio";
export function createCrewPanel(audio: ReturnType<typeof createFlightAudio>, atSea: boolean, base?: Airfield) {
  let stores: Stores,
    navigator = createNavigator(),
    until = 0;
  const panel = document.createElement("div");
  panel.className = "crew-panel";
  panel.innerHTML =
    "<button data-voice></button>" +
    (atSea
      ? ""
      : '<button data-mode title="Single or ripple (M)"></button><button data-route title="Change destination (N)"></button>');
  const caption = document.createElement("div");
  caption.className = "nav-caption";
  caption.setAttribute("role", "status");
  caption.hidden = true;
  document.body.append(panel, caption);
  const voice = panel.querySelector<HTMLButtonElement>("[data-voice]")!;
  const mode = panel.querySelector<HTMLButtonElement>("[data-mode]");
  const route = panel.querySelector<HTMLButtonElement>("[data-route]");
  const release = document.querySelector<HTMLButtonElement>(".t-release");
  function voiceLabel() {
    voice.textContent = !audio.available ? "NAV TXT" : audio.muted ? "NAV OFF" : "NAV ON";
    voice.disabled = !audio.available;
    voice.title = !audio.available ? "Voice unavailable" : (audio.muted ? "Unmute" : "Mute") + " navigator (Y)";
    voice.setAttribute("aria-label", voice.title);
    voice.setAttribute("aria-pressed", String(!audio.muted && audio.available));
  }
  voiceLabel();
  voice.onclick = () => {
    audio.toggle();
    voiceLabel();
  };
  if (mode)
    mode.onclick = () => {
      if (stores && !stores.next) stores.ripple = !stores.ripple;
    };
  if (route)
    route.onclick = () => {
      if (stores && !stores.next) {
        stores.home = !stores.home;
        clear();
      }
    };
  panel.addEventListener("click", (event) => (event.target as HTMLElement).blur());
  window.addEventListener("keydown", (event) => {
    if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.code === "KeyY") voice.click();
    else if (event.code === "KeyM") mode?.click();
    else if (event.code === "KeyN") route?.click();
  });
  const clear = () => {
    audio.stop();
    caption.hidden = true;
    until = 0;
  };
  return {
    clear,
    reset() {
      clear();
      navigator = createNavigator();
    },
    update(state: FlightState, current: Stores, guide: StrikeGuide | null, holding: boolean) {
      stores = current;
      if (mode && route) {
        const label = (stores.ripple ? "RIPPLE" : "SINGLE") + " · " + stores.remaining;
        if (mode.textContent !== label) mode.textContent = label;
        mode.disabled = !!stores.next || !stores.remaining || stores.home;
        route.disabled = !!stores.next || !stores.remaining || stores.hit;
        const dest = stores.home ? "HOME" : "TARGET";
        if (route.textContent !== dest) route.textContent = dest;
        route.title = (stores.home ? "Return to target" : "Head home") + " (N)";
        if (release) release.disabled = mode.disabled || state.onGround;
      }
      if (holding) return;
      const message = navigator(state, stores, guide, base);
      if (message) {
        caption.textContent = message.caption;
        caption.hidden = false;
        until = state.simulationTime + Math.max(2.5, message.caption.length * 0.088);
        audio.say(message.key);
      } else if (!caption.hidden && state.simulationTime >= until) clear();
    },
  };
}
