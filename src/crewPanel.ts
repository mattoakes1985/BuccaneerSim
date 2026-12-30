import type { CommandSink } from "./inputCommands";
import { canToggleWingFold, deckTaxiStatus, wingsExtended } from "./carrier";
import { toggleBay, travelTicks } from "./bombBay";
import { contacts, contactIds, CRUISER_TARGET, strikeName } from "./fleet";
import type { FlightState } from "./simulation";
import { canRelease, selectedShip, strikeShips, type Stores, type StrikeGuide } from "./stores";
import type { Airfield } from "./airfieldGeometry";
import { createNavRadio, replyDuration, type NavCommand, type Reply } from "./navRadio";
import type { createFlightAudio } from "./flightAudio";
import { objectives, type Objective } from "./missions";
import { morayRadioStations, radioStation, transmissionCaption, type RadioRole } from "./radioStations";
import { radioClips, type Channel, type SentRadio } from "./radioNetwork";
import { captionPages, pageAt } from "./captionPages";
import "./crewPanel.css";

/** Lines of a radar report read out on a phone: two of status, then the nearest contacts. The map marks them all. */
const PHONE_LINES = 6;

/** Phones have no room for a whole call, so it is shown a page at a time while it is spoken. */
function pagedCaption(element: HTMLElement) {
  let pages: string[] = [], from = 0, seconds = 1;
  const update = (now: number) => {
    const text = pageAt(pages, now - from, seconds);
    if (element.textContent !== text) element.textContent = text;
  };
  return {
    update,
    show(text: string, now: number, duration: number) {
      pages = document.body.classList.contains("is-touch") ? captionPages(text) : [text];
      from = now;
      seconds = duration;
      update(now);
      element.hidden = false;
    },
  };
}

export function createCrewPanel(
  audio: ReturnType<typeof createFlightAudio>,
  fields: readonly Airfield[],
  command: CommandSink,
  base?: Airfield,
  requestPicture?: () => string,
  nextTransmission?: (now: number, channel: Channel) => SentRadio | undefined,
) {
  let stores: Stores,
    flight: FlightState,
    radio = createNavRadio(fields, base),
    until = 0,
    radioUntil = 0,
    holding = true,
    navAvailable = false;
  const panel = document.createElement("div");
  panel.className = "crew-panel";
  panel.innerHTML =
    '<button data-nav aria-expanded="false" aria-controls="nav-menu" aria-label="Communications" title="Communications (Q)">COMMS ▾</button>' +
    '<button data-route title="Choose objective (N)" aria-haspopup="true" aria-expanded="false"></button><button data-mode title="Single or ripple (M)"></button><button data-hook title="Toggle hook (O)"></button><button data-bay title="Rotate bomb bay (I)"></button><button data-wing-fold title="Toggle wing fold (Z)" hidden></button>';
  const tasks = document.createElement("section");
  tasks.id = "objectives";
  tasks.hidden = true;
  tasks.setAttribute("aria-label", "Choose objective");

  const bay = panel.querySelector<HTMLButtonElement>("[data-bay]")!;
  bay.onclick = () => {
    if (holding || bay.disabled) return;
    toggleBay(stores.bay);
  };
  const hook = panel.querySelector<HTMLButtonElement>("[data-hook]")!;
  hook.onclick = () => {
    if (holding) return;
    const phase = flight.carrier?.phase;
    command(phase === "ready" || phase === "taxi" ? "release" : "hook");
  };
  const wing = panel.querySelector<HTMLButtonElement>("[data-wing-fold]")!;
  wing.onclick = () => {
    if (holding || wing.disabled) return;
    command("wingFold");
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
  const shipButtons = [...contactIds, CRUISER_TARGET as typeof CRUISER_TARGET].map((id, index) => {
    const button = document.createElement("button");
    button.dataset.ship = id;
    button.title = String(index + 5) + " · " + (id === CRUISER_TARGET ? "Soviet warship" : contacts[id].kind);
    button.hidden = id === CRUISER_TARGET;
    button.onclick = () => {
      if (holding) return;
      stores.selected = id;
      options.find((b) => b.dataset.objective === "target")!.click();
    };
    return button;
  });
  const row = document.createElement("div");
  row.className = "ships";
  row.append(...shipButtons);
  tasks.prepend(row);
  document.body.append(tasks);
  const menu = document.createElement("section");
  menu.id = "nav-menu";
  menu.hidden = true;
  menu.setAttribute("aria-label", "Communications");
  const header = document.createElement("header");
  header.innerHTML = "<strong>NAVIGATOR</strong><span></span>";
  const currentMode = header.querySelector("span")!;
  menu.append(header);
  const caption = document.createElement("div");
  caption.className = "nav-caption";
  caption.setAttribute("role", "status");
  caption.hidden = true;
  const traffic = document.createElement("div");
  traffic.className = "radio-caption";
  traffic.setAttribute("role", "status");
  traffic.hidden = true;
  document.body.append(panel, menu, traffic, caption);
  const trafficPages = pagedCaption(traffic), captionText = pagedCaption(caption);
  const picture = document.createElement("section");
  picture.className = "radar-picture";
  picture.hidden = true;
  picture.setAttribute("aria-label","Moray Radar report");
  const pictureText = document.createElement("div");
  const dismiss = document.createElement("button");
  dismiss.textContent = "Close";
  dismiss.onclick = () => { picture.hidden = true; };
  picture.append(pictureText,dismiss);
  document.body.append(picture);
  const nav = panel.querySelector<HTMLButtonElement>("[data-nav]")!;
  const mode = panel.querySelector<HTMLButtonElement>("[data-mode]")!;
  const route = panel.querySelector<HTMLButtonElement>("[data-route]")!;
  const release = document.querySelector<HTMLButtonElement>(".t-release");

  const clear = () => {
    audio.stop();
    caption.hidden = true;
    until = 0;
  };
  const clearRadio = () => {
    audio.stopRadio();
    traffic.hidden = true;
    radioUntil = 0;
  };
  const receive = (message: SentRadio) => {
    const urgent = message.priority === "urgent";
    if (urgent) clear();
    trafficPages.show(transmissionCaption(message), flight.simulationTime, message.seconds);
    traffic.classList.toggle("urgent", urgent);
    radioUntil = flight.simulationTime + message.seconds + 1.2;
    const takes = radioClips(radioStation(message.stationId)?.voiceId ?? "", message.clips);
    if (takes) audio.transmit(takes, urgent);
    else audio.stopRadio();
  };
  /** On a phone in flight, the radar report uses the caption line instead of a panel over the controls. */
  const readOut = (report: string) => {
    const lines = report.split("\n"), more = lines.length - PHONE_LINES;
    const text = [...lines.slice(0, PHONE_LINES), ...(more > 0 ? [`${more} more on the map.`] : [])].join("\n");
    const seconds = captionPages(text).length * 2.6;
    traffic.classList.remove("urgent");
    trafficPages.show(text, flight.simulationTime, seconds);
    radioUntil = flight.simulationTime + seconds;
  };
  const deliver = (message: Reply) => {
    const seconds = Math.max(2.5, message.caption.length * 0.088, replyDuration(message));
    captionText.show(message.caption, flight.simulationTime, seconds);
    until = flight.simulationTime + seconds;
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
      if (!navAvailable) return;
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
  const questions = (["turn", "eta", "clock", "repeat", "back", "done", "damage", "nextShip"] as const).map(
    (command, i) => {
      const button = document.createElement("button");
      button.dataset.follow = command;
      button.hidden = true;
      button.innerHTML = `<kbd>${i + 1}</kbd><span>${["On course?", "How long?", "Which way?", "Say again", "‹ NAV", "Done", "Damage?", "Next ship"][i]}</span>`;
      button.onclick = () => {
        if (!navAvailable) return;
        if (command === "back") follow();
        else if (command === "done") showMenu(false);
        else {
          deliver(radio.ask(command, flight, stores));
          if (command === "nextShip") follow("Target");
        }
      };
      menu.append(button);
      return button;
    },
  );
  const stationButtons: HTMLButtonElement[] = [];
  const rootButtons: HTMLButtonElement[] = [];
  const backButton = document.createElement("button");
  backButton.textContent = "‹ Back";
  backButton.hidden = true;
  menu.append(backButton);
  let page: "root" | "stations" | "navigator" = "root";
  const categories: [RadioRole | "navigator", string][] = [
    ["navigator","Navigator"],["ground","Ground"],["tower","Tower"],
    ["approach","Approach"],["radar","Radar"],["aircraft","Other aircraft"],["maritime","Maritime"]
  ];
  function rootMenu() {
    page = "root";
    follow();
    header.querySelector("strong")!.textContent = "COMMS";
    for (const b of [...buttons,...questions,...stationButtons]) b.hidden = true;
    rootButtons.forEach(b=>b.hidden=false);
    backButton.hidden=true;
  }
  function stationMenu(role: RadioRole) {
    page = "stations";
    rootButtons.forEach(b=>b.hidden=true);
    stationButtons.forEach(b=>b.remove());
    stationButtons.length=0;
    header.querySelector("strong")!.textContent=role.toUpperCase();
    for(const station of morayRadioStations.filter(s=>s.role===role && (s.role!=="maritime" || !!flight.carrier))) {
      const b=document.createElement("button");
      b.textContent=station.callsign+" · pending";
      b.disabled=true;
      if(station.id==="moray-radar" && requestPicture){
        b.textContent="Request air picture";
        b.disabled=false;
        b.onclick=()=>{
          if(!navAvailable) return;
          const report=requestPicture();
          showMenu(false);
          if(document.body.classList.contains("is-touch") && !holding) { readOut(report); return; }
          pictureText.textContent="MORAY RADAR\n"+report;
          picture.hidden=false;
        };
      }
      menu.append(b);
      stationButtons.push(b);
    }
    backButton.hidden=false;
  }
  for(const [role,label] of categories) {
    const b=document.createElement("button");
    b.textContent=label;
    b.onclick=()=>{
      if(role==="navigator"){page="navigator";rootButtons.forEach(b=>b.hidden=true);follow();backButton.hidden=false;}
      else stationMenu(role);
    };
    menu.append(b);rootButtons.push(b);
  }
  backButton.onclick=rootMenu;
  function follow(name?: string) {
    header.querySelector("strong")!.textContent =
      (name === "Target" ? strikeName(selectedShip(stores).id) : name)?.toUpperCase() ?? "NAVIGATOR";
    for (const b of buttons) b.hidden = !!name;
    for (const b of questions)
      b.hidden = !name || (name !== "Target" && (b.dataset.follow === "damage" || b.dataset.follow === "nextShip"));
    menu.classList.toggle("follow", !!name);
    if(page==="navigator") backButton.hidden=!!name;
  }
  const labels = buttons.map((b) => b.querySelector("span")!);
  let priorObjective: Objective | undefined;
  const refresh = () => {
    priorObjective = stores.objective;

    const guided = radio.mode === "guided",
      quiet = radio.mode === "quiet";
    currentMode.textContent = quiet ? "ON REQUEST" : guided ? "GUIDING" : "NORMAL";
    nav.textContent =
      (quiet ? "COMMS QUIET" : guided ? "COMMS GUIDE" : "COMMS") +
      (audio.muted || !audio.available ? " · TXT" : "") +
      (menu.hidden ? " ▾" : " ▴");
    nav.classList.toggle("active", !menu.hidden || guided);
    labels[4].textContent = guided
      ? "End guidance"
      : stores.objective === "ark" || stores.objective === "lossiemouth"
        ? "Talk me down"
        : "Talk me in";
    buttons[4].disabled = stores.objective === "free" && !guided;
    labels[6].textContent = quiet ? "Resume calls" : "Quiet";
    labels[7].textContent = !audio.available ? "Text only" : audio.muted ? "Unmute voice" : "Mute voice";
    buttons[7].disabled = !audio.available;
  };
  function showMenu(open: boolean) {
    const controls = document.querySelector<HTMLElement>(".t-menu");
    if (open && controls) controls.hidden = true;
    rootMenu();
    tasks.hidden = true;
    route.setAttribute("aria-expanded", "false");
    menu.hidden = !open;
    nav.setAttribute("aria-expanded", String(open));
    if (stores) refresh();
  }
  nav.onclick = () => {
    if (navAvailable) showMenu(menu.hidden);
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
    if (!menu.hidden && !menu.contains(event.target as Node) && !nav.contains(event.target as Node)) showMenu(false);
  });
  window.addEventListener("keydown", (event) => {
    if (!navAvailable || event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.target instanceof HTMLInputElement) return;
    if (event.code === "KeyQ") nav.click();
    else if ((!menu.hidden || !tasks.hidden) && event.code === "Escape") {
      event.preventDefault();
      showMenu(false);
    } else if (!holding && !tasks.hidden && /^Digit[1-8]$/.test(event.code)) {
      const button = [...options, ...shipButtons][Number(event.code.slice(-1)) - 1];
      if (!button.hidden) button.click();
    }
    else if (!menu.hidden && /^Digit[1-9]$/.test(event.code))
      (page==="root" ? rootButtons : page==="stations" ? [...stationButtons,backButton] : menu.classList.contains("follow") ? questions : [...buttons,backButton])
        .filter((b) => !b.hidden)
        [Number(event.code.slice(-1)) - 1]?.click();
    else if (event.code === "KeyY") buttons[7].click();
    else if (holding) return;
    else if (event.code === "KeyI") bay.click();
    else if (event.code === "KeyM") mode?.click();
    else if (event.code === "KeyN") route?.click();
  });
  return {
    clear() {
      holding = true;
      picture.hidden = true;
      showMenu(false);
      clear();
      clearRadio();
    },
    reset() {
      picture.hidden = true;
      clear();
      clearRadio();
      radio = createNavRadio(fields, base, radio.mode);
      showMenu(false);
    },
    warn(reply: Reply, now: number) {
      if (!holding) deliver(radio.interrupt(reply, now));
    },
    update(state: FlightState, current: Stores, guide: StrikeGuide | null, paused: boolean, warming: boolean) {
      const changed = !stores || priorObjective !== current.objective;
      flight = state;
      stores = current;
      holding = paused;
      navAvailable = !warming;
      if (changed) refresh();
      const label = (stores.ripple ? "RIPPLE" : "SINGLE") + " · " + stores.remaining;
      if (mode.textContent !== label) mode.textContent = label;
      const busy = !!stores.next || stores.bay.queued;
      mode.disabled = busy || !stores.remaining;
      const { ticks, opening } = stores.bay;
      const status =
        ticks === travelTicks
          ? "OPEN"
          : !ticks
            ? "SHUT"
            : (opening ? "↗ " : "↘ ") + Math.round((100 * ticks) / travelTicks) + "%";
      const bayLabel = stores.bay.queued ? "WAIT " + Math.round((100 * ticks) / travelTicks) + "%" : "BAY " + status;
      if (bay.textContent !== bayLabel) bay.textContent = bayLabel;
      bay.classList.toggle("lit", ticks > 0);
      bay.disabled = busy || state.onGround || stores.seconds < stores.bay.clearAt;
      const complete = guide?.complete;
      const dest = (complete && stores.objective === "target" ? "NEXT" : short[stores.objective]) + " ▾";
      if (route.textContent !== dest) route.textContent = dest;
      if (!tasks.hidden) {
        for (const [i, button] of shipButtons.entries()) {
          const ship = strikeShips(stores)[i];
          // The cruiser is offered once someone has said what she is.
          button.hidden = !ship || ("kind" in ship && !ship.named && stores.selected !== ship.id);
          if (!ship) continue;
          const text =
            strikeName(ship.id) + (isFinite(ship.sunkAt) ? " · SUNK" : isFinite(ship.disabledAt) ? " · OUT" : isFinite(ship.hitAt) ? " · HIT" : "");
          if (button.textContent !== text) button.textContent = text;
          button.setAttribute("aria-pressed", String(ship.id === stores.selected && stores.objective === "target"));
        }
        for (const option of options) {
          option.setAttribute("aria-pressed", String(option.dataset.objective === stores.objective));
        }
      }
      const phase = state.carrier?.phase;
      const ready = phase === "ready";
      const taxi = phase === "taxi";
      const stopped = phase === "stopped";
      const canAttach = taxi && deckTaxiStatus(state).atCat;
      const action = ready ? "LAUNCH" : stopped ? "RELEASE WIRE" : taxi ? "ATTACH CAT" : state.carrier?.hook ? "HOOK DN" : "HOOK UP";
      if (hook.textContent !== action) hook.textContent = action;
      hook.disabled = !((ready && wingsExtended(state.carrier)) || stopped || canAttach || (!state.onGround && (phase === "flying" || phase === "bolter")));
      hook.title = ready ? "Launch (Space)" : stopped ? "Release wire (O)" : taxi ? "Attach catapult (Space)" : "Toggle hook (O)";
      hook.classList.toggle("lit", ready || stopped || canAttach || !!state.carrier?.hook);
      wing.hidden = !ready && !taxi;
      wing.disabled = !canToggleWingFold(state);
      const wingAction = state.carrier?.wingFold?.selected ? "EXTEND WINGS" : "FOLD WINGS";
      if (wing.textContent !== wingAction) wing.textContent = wingAction;
      if (release) {
        release.disabled = !canRelease(stores, state);
        release.hidden = ready || state.onGround;
      }
      if (holding) return;
      const message = radio.update(state, stores, guide);
      if (message) deliver(message);
      else if (!caption.hidden && state.simulationTime >= until) clear();
      else if (!caption.hidden) captionText.update(state.simulationTime);
      const call = nextTransmission?.(state.simulationTime, { busy: !caption.hidden, routine: radio.mode !== "quiet" });
      if (call) receive(call);
      else if (!traffic.hidden && state.simulationTime >= radioUntil) traffic.hidden = true;
      else if (!traffic.hidden) trafficPages.update(state.simulationTime);
    },
  };
}
