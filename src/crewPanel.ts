import type { FlightState } from "./simulation";
import { canRelease, type Stores, type StrikeGuide } from "./stores";
import type { Airfield } from "./airfieldGeometry";
import { createNavRadio, replyDuration, type NavCommand, type Reply } from "./navRadio";
import type { createFlightAudio } from "./flightAudio";
import { objectives, type Objective } from "./missions";
import "./crewPanel.css";

export function createCrewPanel(
  audio: ReturnType<typeof createFlightAudio>,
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
    '<button data-route title="Choose objective (N)" aria-haspopup="true" aria-expanded="false"></button><button data-mode title="Single or ripple (M)"></button><button data-hook title="Toggle hook (O)"></button>';
  const tasks = document.createElement("section");
  tasks.id = "objectives";
  tasks.hidden = true;
  tasks.setAttribute("aria-label", "Choose objective");
  tasks.innerHTML = "<strong>NEXT OBJECTIVE</strong>";
  const hook = panel.querySelector<HTMLButtonElement>("[data-hook]")!;
  hook.onclick = () => {
    if (holding) return;
    const code = flight.carrier?.phase === "ready" ? "Space" : "KeyO";
    for (const type of ["keydown", "keyup"]) window.dispatchEvent(new KeyboardEvent(type, { code }));
  };
  const short = { ark: "ARK", lossiemouth: "LOSSIE", target: "STRIKE", free: "FREE" };
  const options = (Object.keys(objectives) as Objective[]).map((id, index) => {
    const button = document.createElement("button");
    button.dataset.objective = id;
    button.textContent = objectives[id];
    button.title = String(index + 1);
    button.onclick = () => {
      if (holding || button.disabled) return;
      stores.objective = id;
      showMenu(false);
      clear();
      if (id !== "free" && radio.mode !== "quiet") deliver(radio.ask(id, flight, stores));
    };
    tasks.append(button);
    return button;
  });
  document.body.append(tasks);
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
  const mode = panel.querySelector<HTMLButtonElement>("[data-mode]")!;
  const route = panel.querySelector<HTMLButtonElement>("[data-route]")!;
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
    ["target", "Target"],
    ["status", "Status"],
    ["lossiemouth", "Lossiemouth"],
    ["kinloss", "Kinloss"],
    ["guide", "Talk me in"],
    ["repeat", "Say again"],
    ["quiet", "Quiet"],
    ["voice", "Mute voice"],
    ["ark", "Ark Royal"],
  ];
  const buttons = commands.map(([command, label], index) => {
    const button = document.createElement("button");
    button.dataset.command = command;
    button.innerHTML = `<kbd>${index + 1}</kbd><span>${label}</span>`;
    button.onclick = () => {
      if (holding) return;
      if (command === "voice") audio.toggle();
      else {
        deliver(radio.ask(command, flight, stores));
        if (["target", "ark", "kinloss", "lossiemouth"].includes(command)) {
          follow(label);
          return;
        }
      }
      showMenu(false);
    };
    menu.append(button);
    return button;
  });
  const questions = (["turn", "eta", "clock", "repeat", "back", "done"] as const).map((command, i) => {
    const button = document.createElement("button");
    button.dataset.follow = command;
    button.hidden = true;
    button.innerHTML = `<kbd>${i + 1}</kbd><span>${["On course?", "How long?", "Which way?", "Say again", "‹ NAV", "Done"][i]}</span>`;
    button.onclick = () => {
      if (holding) return;
      if (command === "back") follow();
      else if (command === "done") showMenu(false);
      else deliver(radio.ask(command, flight, stores));
    };
    menu.append(button);
    return button;
  });
  function follow(name?: string) {
    header.querySelector("strong")!.textContent = name?.toUpperCase() ?? "NAVIGATOR";
    for (const b of buttons) b.hidden = !!name;
    for (const b of questions) b.hidden = !name;
    menu.classList.toggle("follow", !!name);
  }
  const labels = buttons.map((b) => b.querySelector("span")!);
  let priorObjective: Objective | undefined,
    priorHit = false;
  const refresh = () => {
    priorObjective = stores.objective;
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
      : stores.objective === "ark"
        ? "Talk me down"
        : stores.objective === "lossiemouth"
          ? "Guide home"
          : "Talk me in";
    buttons[4].disabled = stores.objective === "free" && !guided;
    labels[6].textContent = quiet ? "Resume calls" : "Quiet";
    labels[7].textContent = !audio.available ? "Text only" : audio.muted ? "Unmute voice" : "Mute voice";
    buttons[7].disabled = !audio.available;
    buttons[0].disabled = stores.hit;
  };
  function showMenu(open: boolean) {
    const controls = document.querySelector<HTMLElement>(".t-menu");
    if (open && controls) controls.hidden = true;
    follow();
    tasks.hidden = true;
    route.setAttribute("aria-expanded", "false");
    menu.hidden = !open;
    nav.setAttribute("aria-expanded", String(open));
    if (stores) refresh();
  }
  nav.onclick = () => {
    if (!holding) showMenu(menu.hidden);
  };
  mode.onclick = () => {
    if (!holding && !mode.disabled) stores.ripple = !stores.ripple;
  };
  route.onclick = () => {
    if (holding) return;
    const open = tasks.hidden;
    showMenu(false);
    const controls = document.querySelector<HTMLElement>(".t-menu");
    if (controls) controls.hidden = true;
    tasks.hidden = !open;
    route.setAttribute("aria-expanded", String(open));
  };
  panel.addEventListener("click", (event) => (event.target as HTMLElement).blur());
  document.addEventListener("pointerdown", (event) => {
    if (!tasks.hidden && !tasks.contains(event.target as Node) && event.target !== route) showMenu(false);
    if (!menu.hidden && !menu.contains(event.target as Node) && event.target !== nav) showMenu(false);
  });
  window.addEventListener("keydown", (event) => {
    if (holding || event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.code === "KeyQ") nav.click();
    else if ((!menu.hidden || !tasks.hidden) && event.code === "Escape") {
      event.preventDefault();
      showMenu(false);
    } else if (!tasks.hidden && /^Digit[1-4]$/.test(event.code)) options[Number(event.code.slice(-1)) - 1].click();
    else if (!menu.hidden && /^Digit[1-9]$/.test(event.code))
      (menu.classList.contains("follow") ? questions : buttons)[Number(event.code.slice(-1)) - 1]?.click();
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
      const changed = !stores || priorObjective !== current.objective || priorHit !== current.hit;
      flight = state;
      stores = current;
      holding = paused;
      if (changed) refresh();
      const label = (stores.ripple ? "RIPPLE" : "SINGLE") + " · " + stores.remaining;
      if (mode.textContent !== label) mode.textContent = label;
      mode.disabled = !!stores.next || !stores.remaining || stores.hit;
      const complete = stores.hit || (!stores.remaining && !guide?.falling);
      const dest = (complete && stores.objective === "target" ? "NEXT" : short[stores.objective]) + " ▾";
      if (route.textContent !== dest) route.textContent = dest;
      if (!tasks.hidden)
        for (const option of options) {
          option.disabled = option.dataset.objective === "target" && complete;
          option.setAttribute("aria-pressed", String(option.dataset.objective === stores.objective));
        }
      const ready = state.carrier?.phase === "ready";
      const action = ready ? "LAUNCH" : state.carrier?.hook ? "HOOK DN" : "HOOK UP";
      if (hook.textContent !== action) hook.textContent = action;
      hook.disabled =
        !ready && (state.onGround || (state.carrier?.phase !== "flying" && state.carrier?.phase !== "bolter"));
      hook.title = ready ? "Launch (Space)" : "Toggle hook (O)";
      hook.classList.toggle("lit", ready || !!state.carrier?.hook);
      if (release) {
        release.disabled = !canRelease(stores, state);
        release.hidden = ready || state.onGround;
      }
      if (holding) return;
      const message = radio.update(state, stores, guide);
      if (message) deliver(message);
      else if (!caption.hidden && state.simulationTime >= until) clear();
    },
  };
}
