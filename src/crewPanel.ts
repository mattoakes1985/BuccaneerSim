import type { FlightState } from "./simulation";
import type { Stores, StrikeGuide } from "./stores";
import type { Airfield } from "./airfieldGeometry";
import { createNavRadio, replyDuration, type NavCommand, type Reply } from "./navRadio";
import type { createFlightAudio } from "./flightAudio";
import "./crewPanel.css";

export function createCrewPanel(
  audio: ReturnType<typeof createFlightAudio>,
  atSea: boolean,
  fields: readonly Airfield[],
  base?: Airfield,
) {
  let stores: Stores,
    flight: FlightState,
    radio = createNavRadio(fields, base),
    until = 0,
    holding = true;
  const panel = document.createElement("div");
  panel.className = "crew-panel";
  panel.innerHTML =
    '<button data-nav aria-expanded="false" aria-controls="nav-menu" aria-label="Navigator commands" title="Navigator commands (Q)">NAV ▾</button>' +
    (atSea
      ? ""
      : '<button data-mode title="Single or ripple (M)"></button><button data-route title="Change destination (N)"></button>');
  const menu = document.createElement("section");
  menu.id = "nav-menu";
  menu.hidden = true;
  menu.setAttribute("aria-label", "Navigator commands");
  const header = document.createElement("header");
  header.innerHTML = "<strong>NAVIGATOR</strong><span></span>";
  const currentMode = header.querySelector("span")!;
  menu.append(header);
  const caption = document.createElement("div");
  caption.className = "nav-caption";
  caption.setAttribute("role", "status");
  caption.hidden = true;
  document.body.append(panel, menu, caption);
  const nav = panel.querySelector<HTMLButtonElement>("[data-nav]")!;
  const mode = panel.querySelector<HTMLButtonElement>("[data-mode]");
  const route = panel.querySelector<HTMLButtonElement>("[data-route]");
  const release = document.querySelector<HTMLButtonElement>(".t-release");

  const clear = () => {
    audio.stop();
    caption.hidden = true;
    until = 0;
  };
  const deliver = (message: Reply) => {
    caption.textContent = message.caption;
    caption.hidden = false;
    until = flight.simulationTime + Math.max(2.5, message.caption.length * 0.088, replyDuration(message));
    audio.say(message.keys);
  };
  const commands: [NavCommand | "voice", string][] = [
    atSea ? ["ark", "Ark Royal"] : ["target", "Target"],
    ["status", "Status"],
    ["lossiemouth", "Lossiemouth"],
    ["kinloss", "Kinloss"],
    ["guide", "Talk me in"],
    ["repeat", "Say again"],
    ["quiet", "Quiet"],
    ["voice", "Mute voice"],
  ];
  const buttons = commands.map(([command, label], index) => {
    const button = document.createElement("button");
    button.dataset.command = command;
    button.innerHTML = `<kbd>${index + 1}</kbd><span>${label}</span>`;
    button.onclick = () => {
      if (holding) return;
      if (command === "voice") audio.toggle();
      else deliver(radio.ask(command, flight, stores));
      showMenu(false);
    };
    menu.append(button);
    return button;
  });
  const labels = buttons.map((b) => b.querySelector("span")!);
  let priorHome = false,
    priorHit = false;
  const refresh = () => {
    priorHome = stores.home;
    priorHit = stores.hit;
    const guided = radio.mode === "guided",
      quiet = radio.mode === "quiet";
    currentMode.textContent = quiet ? "ON REQUEST" : guided ? "GUIDING" : "NORMAL";
    nav.textContent =
      (quiet ? "NAV QUIET" : guided ? "NAV GUIDE" : "NAV") +
      (audio.muted || !audio.available ? " · TXT" : "") +
      (menu.hidden ? " ▾" : " ▴");
    nav.classList.toggle("active", !menu.hidden || guided);
    labels[4].textContent = guided
      ? "End guidance"
      : atSea
        ? "Talk me down"
        : stores.home
          ? "Guide home"
          : "Talk me in";
    labels[6].textContent = quiet ? "Resume calls" : "Quiet";
    labels[7].textContent = !audio.available ? "Text only" : audio.muted ? "Unmute voice" : "Mute voice";
    buttons[7].disabled = !audio.available;
    if (!atSea) buttons[0].disabled = stores.hit;
  };
  function showMenu(open: boolean) {
    const controls = document.querySelector<HTMLElement>(".t-menu");
    if (open && controls) controls.hidden = true;
    menu.hidden = !open;
    nav.setAttribute("aria-expanded", String(open));
    if (stores) refresh();
  }
  nav.onclick = () => {
    if (!holding) showMenu(menu.hidden);
  };
  if (mode)
    mode.onclick = () => {
      if (!holding && !stores.next) stores.ripple = !stores.ripple;
    };
  if (route)
    route.onclick = () => {
      if (!holding && !stores.next) {
        stores.home = !stores.home;
        clear();
      }
    };
  panel.addEventListener("click", (event) => (event.target as HTMLElement).blur());
  document.addEventListener("pointerdown", (event) => {
    if (!menu.hidden && !menu.contains(event.target as Node) && event.target !== nav) showMenu(false);
  });
  window.addEventListener("keydown", (event) => {
    if (holding || event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.code === "KeyQ") nav.click();
    else if (!menu.hidden && event.code === "Escape") {
      event.preventDefault();
      showMenu(false);
    } else if (!menu.hidden && /^Digit[1-8]$/.test(event.code)) buttons[Number(event.code.slice(-1)) - 1].click();
    else if (event.code === "KeyY") buttons[7].click();
    else if (event.code === "KeyM") mode?.click();
    else if (event.code === "KeyN") route?.click();
  });
  return {
    clear() {
      holding = true;
      showMenu(false);
      clear();
    },
    reset() {
      clear();
      radio = createNavRadio(fields, base, radio.mode);
      showMenu(false);
    },
    update(state: FlightState, current: Stores, guide: StrikeGuide | null, paused: boolean) {
      const changed = !stores || priorHome !== current.home || priorHit !== current.hit;
      flight = state;
      stores = current;
      holding = paused;
      if (changed) refresh();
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
      const message = radio.update(state, stores, guide);
      if (message) deliver(message);
      else if (!caption.hidden && state.simulationTime >= until) clear();
    },
  };
}
