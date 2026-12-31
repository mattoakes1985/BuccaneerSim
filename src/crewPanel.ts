import { ARK_STATION, caught } from "./shipTalkdown";
import type { CommandSink, InputCommand } from "./inputCommands";
import { canToggleWingFold, carrierPose, deckTaxiStatus, wingsExtended } from "./carrier";
import { toggleBay, travelTicks } from "./bombBay";
import type { FlightState } from "./simulation";
import { canRelease, targetName, type Stores, type StrikeGuide } from "./stores";
import type { Airfield } from "./airfieldGeometry";
import { fieldName, findLanding, landingRunway, landingRunways, nearestFields, type LandingRunway } from "./landing";
import type { FieldId } from "./navigator";
import { createNavRadio, replyDuration, type NavCommand, type Reply } from "./navRadio";
import type { createFlightAudio } from "./flightAudio";
import { PATROL_POINT } from "./airPatrol";
import type { Task } from "./missionChoices";
import { CRUISER_TARGET } from "./fleet";
import type { Objective } from "./missions";
import { morayRadioStations, playerRadioStation, radioStation, transmissionCaption, type RadioRole } from "./radioStations";
import { radioClips, type Channel, type SentRadio } from "./radioNetwork";
import { lineText } from "./navSpeech";
import type { Fighter } from "./fighter";
import { agrees, needsDecision, radioReplies } from "./radioReplies";
import type { RadioRequest } from "./radioTraffic";
import { captionPages, pageAt } from "./captionPages";
import { showHook, showWeapons } from "./phoneControls";
import "./crewPanel.css";

/** How long after a call its replies stay at the top of the menu. */
const ANSWER_SECONDS = 30;
/** Aircraft that answer when asked where they are. */
const positionCalls = ["aircraft:phantom-patrol-1", "aircraft:nimrod-patrol-1", "aircraft:shackleton-patrol-1"];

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
  /** Asks a station something over the radio. False when nobody will answer. */
  askStation?: (request: RadioRequest, station: string) => boolean,
  nextTransmission?: (now: number, channel: Channel) => SentRadio | undefined,
  /** Opens the map at one of its marks, or at everything there is to do. */
  openMap?: (point?: string) => void,
  /** The Phantom's radar and missiles, which take the place of the bomb buttons. */
  fighter?: () => Fighter | undefined,
) {
  let stores: Stores,
    flight: FlightState,
    radio = createNavRadio(fields, base),
    until = 0,
    radioUntil = 0,
    holding = true,
    navAvailable = false,
    inBack = false;
  const panel = document.createElement("div");
  panel.className = "crew-panel";
  panel.innerHTML =
    '<button data-nav aria-expanded="false" aria-controls="nav-menu" aria-label="Communications" title="Communications (Q)">COMMS ▾</button>' +
    '<div class="crew-now"><button data-mode title="Single or ripple (M)"></button><button data-hook title="Toggle hook (O)"></button><button data-bay title="Rotate bomb bay (I)"></button><button data-wing-fold title="Toggle wing fold (Z)" hidden></button></div>';
  const bay = panel.querySelector<HTMLButtonElement>("[data-bay]")!;
  bay.onclick = () => {
    if (holding || bay.disabled) return;
    if (fighter?.()) { fighter()!.radar.next(); return; }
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
  const landing = () => stores.landing ?? (base && landingRunway(base));
  /** Everywhere to land, nearest airfield first and the runway into wind first at each. */
  const landings = () => nearestFields(fields, flight.positionNed.x, flight.positionNed.y).flatMap(field => landingRunways(field));
  const land = (chosen: LandingRunway) => {
    stores.landing = chosen;
    // Ark Royal's controller does not hand over to an airfield's by herself.
    if (stores.objective === "ark") stores.talkdown = false;
    stores.objective = "lossiemouth";
    if (stores.talkdown || holding) return;
    if (radio.mode === "quiet") deliver({ keys: [], caption: `${fieldName(chosen.field)} · Runway ${chosen.number}` });
    else deliver(radio.ask(chosen.field.id as FieldId, flight, stores));
  };
  /** Gives the player something to do. The map, the radio menu and keys all come through here. */
  const assign = (task: Task) => {
    if (!navAvailable) return;
    const chosen = task.kind === "land" ? findLanding(fields, task.runway) : undefined;
    if (task.kind === "land" && !chosen) return;
    showMenu(false);
    clear();
    if (chosen) land(chosen);
    else if (task.kind === "contact") {
      // The navigator gives the first bearing as soon as the target changes.
      stores.contact = task.contact;
      stores.objective = "contact";
    } else if (task.kind === "patrol") {
      stores.patrol = task.charge;
      stores.contact = PATROL_POINT;
      stores.objective = "contact";
    } else if (task.kind === "strike") {
      stores.selected = task.ship;
      stores.objective = "target";
    } else if (task.kind === "ark" || task.kind === "free") stores.objective = task.kind;
    // The ship brings in everyone who is landing on, unless they asked for quiet.
    if (task.kind === "ark" && askStation && radio.mode !== "quiet" && !caught(flight)) stores.talkdown = true;
    if (task.kind === "ark" && radio.mode !== "quiet" && !holding) deliver(radio.ask("ark", flight, stores));
    refresh();
  };
  /** Asks the radar controller for a talk-down, or ends it. */
  const talkdown = (toShip = stores.objective === "ark") => {
    if (stores.talkdown && toShip === (stores.objective === "ark")) { stores.talkdown = false; clearRadio(); refresh(); return; }
    if (toShip) {
      if (!flight.carrier || !stores.striker || caught(flight)) return;
      stores.objective = "ark";
      stores.talkdown = true;
      clear();
      refresh();
      return;
    }
    const chosen = stores.objective === "lossiemouth" ? landing() : landings()[0];
    if (!chosen || flight.onGround) return;
    // The controller needs to be told which runway, even if it is the usual one.
    stores.landing = chosen;
    stores.objective = "lossiemouth";
    stores.talkdown = true;
    clear();
    refresh();
  };
  /** One button for controllers: the suggested runway first, then each of the others, then Ark Royal. */
  const nextRunway = () => {
    const all = landings(), at = stores.objective === "lossiemouth" ? all.findIndex(l => l.id === landing()?.id) : -1;
    if (at === all.length - 1 && flight.carrier && stores.striker) assign({ kind: "ark" });
    else assign({ kind: "land", runway: all[(at + 1) % all.length].id });
  };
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
  const nav = panel.querySelector<HTMLButtonElement>("[data-nav]")!;
  const mode = panel.querySelector<HTMLButtonElement>("[data-mode]")!;
  const release = document.querySelector<HTMLButtonElement>(".t-release");
  // On a phone the weapon buttons are one group beside RELEASE, opened from the row at the top. RELEASE never appears under the
  // finger that opened it, so a double tap cannot drop a bomb.
  const weapons = release ? document.createElement("button") : undefined;
  let armed = false, hookShown = true;
  if (weapons) {
    weapons.dataset.weapons = "";
    weapons.setAttribute("aria-controls", "weapon-keys");
    weapons.onclick = () => { if (!holding) armed = !armed; };
    mode.before(weapons);
    const keys = document.createElement("div");
    keys.id = "weapon-keys";
    keys.className = "crew-panel";
    keys.append(mode, bay);
    keys.addEventListener("click", (event) => (event.target as HTMLElement).blur());
    document.body.append(keys);
  }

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
    traffic.classList.toggle("overheard", message.recipientId !== playerRadioStation.id && message.stationId !== playerRadioStation.id);
    radioUntil = flight.simulationTime + message.seconds + 1.2;
    const takes = radioClips(radioStation(message.stationId)?.voiceId ?? "", message.clips);
    const heard = !!takes && audio.transmit(takes, urgent);
    if (!takes) audio.stopRadio();
    // Other people's calls are background. Hearing them is enough, so the words are only for when they can't be heard.
    traffic.classList.toggle("only-heard", heard);
    if (radioReplies(message).length) offer(message);
  };
  const deliver = (message: Reply) => {
    const seconds = Math.max(2.5, message.caption.length * 0.088, replyDuration(message));
    captionText.show(message.caption, flight.simulationTime, seconds);
    until = flight.simulationTime + seconds;
    audio.say(message.keys);
  };
  /** The last call to the player that can still be answered. */
  let toAnswer: SentRadio | undefined;
  const offer = (message?: SentRadio) => {
    if (message === toAnswer) return;
    toAnswer = message;
    if (!menu.hidden && page === "root") rootMenu();
    if (stores) refresh();
  };
  /** The station being asked, and how long to wait. An answer the player asked for comes through even when calls are off. */
  let awaiting: { station: string; until: number } | undefined;
  const ask = (request: RadioRequest, station: string) => {
    clear();
    if (askStation?.(request, station)) awaiting = { station, until: flight.simulationTime + 25 };
    else deliver({ keys: ["noAnswer"], caption: lineText("noAnswer") });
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
    ["inverness", "Inverness"],
  ];
  const buttons = commands.map(([command, label], index) => {
    const button = document.createElement("button");
    button.dataset.command = command;
    button.innerHTML = `<kbd>${index < 9 ? index + 1 : ""}</kbd><span>${label}</span>`;
    button.onclick = () => {
      if (!navAvailable) return;
      if (command === "voice") audio.toggle();
      else if (command === "guide" && (stores.talkdown || (askStation && radio.mode !== "guided" && ["lossiemouth", "ark"].includes(stores.objective) && !flight.onGround))) talkdown();
      else {
        deliver(radio.ask(command, flight, stores));
        if (["target", "ark", "kinloss", "lossiemouth", "inverness"].includes(command)) {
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
  const rootButtons: HTMLButtonElement[] = [], replyButtons: HTMLButtonElement[] = [];
  const backButton = document.createElement("button");
  backButton.textContent = "‹ Back";
  backButton.hidden = true;
  menu.append(backButton);
  let page: "root" | "stations" | "navigator" = "root";
  const categories: [RadioRole | "navigator", string][] = [
    ["navigator","Navigator"],["tower","Tower"],["approach","Approach"],["radar","Radar"],["aircraft","Aircraft"]
  ];
  function rootMenu() {
    page = "root";
    follow();
    header.querySelector("strong")!.textContent = "COMMS";
    replyButtons.splice(0).forEach(b => b.remove());
    const call = toAnswer;
    for (const reply of call ? radioReplies(call) : []) {
      const b = document.createElement("button");
      b.className = "reply";
      b.innerHTML = `<kbd>${replyButtons.length + 1}</kbd><span>${reply.label}</span>`;
      b.title = "To " + radioStation(call!.stationId)?.callsign;
      b.onclick = () => { if (!navAvailable) return; ask({ reply, to: call! }, call!.stationId); offer(); showMenu(false);
        // Agreeing to look at a contact, or to stay with it, makes it the navigator's target.
        if (reply.clip === "engaging") assign({ kind: "strike", ship: CRUISER_TARGET });
        if (agrees(reply.clip) && call!.contact) assign({ kind: "contact", contact: call!.contact.id }); };
      replyButtons.push(b);
      (replyButtons.at(-2) ?? header).after(b);
    }
    if (call && needsDecision(call)) header.querySelector("strong")!.textContent = "ANSWER " + radioStation(call.stationId)?.callsign.toUpperCase();
    rootButtons.forEach((b, i) => { b.querySelector("kbd")!.textContent = String(replyButtons.length + i + 1); });
    for (const b of [...buttons,...questions,...stationButtons]) b.hidden = true;
    rootButtons.forEach(b=>b.hidden=false);
    backButton.hidden=true;
  }
  function stationMenu(role: RadioRole) {
    page = "stations";
    [...replyButtons, ...rootButtons].forEach(b=>b.hidden=true);
    stationButtons.forEach(b=>b.remove());
    stationButtons.length=0;
    header.querySelector("strong")!.textContent=role.toUpperCase();
    for(const station of morayRadioStations.filter(s=>s.role===role || (role==="approach" && s.id===ARK_STATION))) {
      const b=document.createElement("button");
      if(station.id==="moray-radar" && askStation){
        b.textContent="Request air picture";
        b.disabled=false;
        b.onclick=()=>{ if(!navAvailable) return; ask("picture",station.id); showMenu(false); };
      }
      if(role==="aircraft" && askStation && positionCalls.includes(station.id)){
        b.textContent=station.callsign+" · say position";
        b.disabled=false;
        b.onclick=()=>{ if(!navAvailable) return; ask({position:station.id},station.id); showMenu(false); };
      }
      const toShip=station.id===ARK_STATION;
      if((station.id==="moray-talkdown" || (toShip && flight.carrier && stores.striker)) && askStation){
        const talking=stores.talkdown && toShip===(stores.objective==="ark");
        b.textContent=(talking ? "End talkdown" : "Request talkdown")+(toShip ? " · Ark Royal" : " · Airfield");
        b.disabled=toShip ? caught(flight) : flight.onGround;
        b.onclick=()=>{ if(!navAvailable || holding) return; talkdown(toShip); showMenu(false); };
      }
      const field = role === "tower" ? fields.find(f => station.id === f.id + "-tower") : undefined;
      if (field) {
        b.textContent = station.callsign + " · choose runway";
        b.disabled = false;
        b.onclick = () => { if (!navAvailable || holding) return; showMenu(false); openMap?.(field.id); };
        // Clearance is for the runway already chosen at this field, or the one into wind.
        const chosen = stores.objective === "lossiemouth" && landing()?.field.id === field.id ? landing()! : landingRunways(field)[0];
        const clear = document.createElement("button");
        clear.textContent = `${station.callsign} · request landing ${chosen.number}`;
        clear.disabled = !askStation || flight.onGround || !!stores.talkdown;
        clear.onclick = () => {
          if (!navAvailable || holding) return;
          stores.landing = chosen;
          stores.objective = "lossiemouth";
          ask("landing", station.id);
          showMenu(false);
        };
        menu.append(clear);
        stationButtons.push(clear);
      }
      // A station with nothing to ask of it is left out.
      if (!b.textContent) continue;
      menu.append(b);
      stationButtons.push(b);
    }
    stationButtons.forEach((b, i) => { b.innerHTML = `<kbd>${i + 1}</kbd><span>${b.textContent}</span>`; });
    menu.append(backButton);
    backButton.hidden=false;
  }
  for(const [role,label] of categories) {
    const b=document.createElement("button");
    b.innerHTML=`<kbd></kbd><span>${label}</span>`;
    b.onclick=()=>{
      if(role==="navigator"){page="navigator";[...replyButtons,...rootButtons].forEach(b=>b.hidden=true);follow();backButton.hidden=false;}
      else stationMenu(role);
    };
    menu.append(b);rootButtons.push(b);
  }
  backButton.onclick=rootMenu;
  function follow(name?: string) {
    header.querySelector("strong")!.textContent =
      (name === "Target" ? targetName(stores, flight) : name)?.toUpperCase() ?? "NAVIGATOR";
    for (const b of buttons) b.hidden = !!name;
    for (const b of questions)
      b.hidden = !name || (name !== "Target" && (b.dataset.follow === "damage" || b.dataset.follow === "nextShip"))
        || (b.dataset.follow === "nextShip" && !stores.training) || (b.dataset.follow === "damage" && !stores.training && stores.objective !== "target");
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
    const phone = document.body.classList.contains("is-touch");
    nav.textContent = phone ? (toAnswer && needsDecision(toAnswer) ? "ANSWER" : "COMMS") :
      (toAnswer && needsDecision(toAnswer) ? "ANSWER" : stores.talkdown ? "TALKDOWN" : quiet ? "COMMS QUIET" : guided ? "COMMS GUIDE" : "COMMS") +
      (audio.muted || !audio.available ? " · TXT" : "") +
      (menu.hidden ? " ▾" : " ▴");
    nav.classList.toggle("active", !menu.hidden || guided || stores.talkdown || (!!toAnswer && needsDecision(toAnswer)));
    labels[4].textContent = stores.talkdown ? "End talkdown" : guided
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
    menu.hidden = !open;
    nav.setAttribute("aria-expanded", String(open));
    if (stores) refresh();
  }
  nav.onclick = () => {
    if (navAvailable) showMenu(menu.hidden);
  };
  mode.onclick = () => {
    if (holding || mode.disabled) return;
    if (fighter?.()) fighter()!.select();
    else stores.ripple = !stores.ripple;
  };
  panel.addEventListener("click", (event) => (event.target as HTMLElement).blur());
  document.addEventListener("pointerdown", (event) => {
    if (!menu.hidden && !menu.contains(event.target as Node) && !nav.contains(event.target as Node)) showMenu(false);
  });
  window.addEventListener("keydown", (event) => {
    if (!navAvailable || event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.target instanceof HTMLInputElement) return;
    if (event.code === "KeyQ") nav.click();
    else if (!menu.hidden && event.code === "Escape") {
      event.preventDefault();
      showMenu(false);
    }
    else if (!menu.hidden && /^Digit[1-9]$/.test(event.code))
      (page==="root" ? [...replyButtons, ...rootButtons] : page==="stations" ? [...stationButtons,backButton] : menu.classList.contains("follow") ? questions : [...buttons,backButton])
        .filter((b) => !b.hidden)
        [Number(event.code.slice(-1)) - 1]?.click();
    else if (event.code === "KeyY") buttons[7].click();
    else if (event.code === "KeyN") openMap?.();
    else if (holding) return;
    else if (event.code === "Digit9") nextRunway();
    else if (event.code === "KeyI") bay.click();
    else if (event.code === "KeyM") mode?.click();
  });
  return {
    /** The runway being landed on, if landing at an airfield is the objective. */
    get landing() { return stores?.objective === "lossiemouth" ? landing() : undefined; },
    assign,
    /** The player is the navigator, so nobody needs to give them bearings. Warnings and orders still come through. */
    seat(back: boolean): void { inBack = back; if (back) clear(); },
    /** The pilot, when the player is the navigator. */
    pilot(reply: Reply): void { if (!holding) deliver(reply); },
    /** Controller buttons. True when this panel used the press. */
    command(id: InputCommand): boolean {
      if (id !== "runway") return false;
      if (navAvailable && !holding) nextRunway();
      return true;
    },
    clear() {
      holding = true;
      awaiting = undefined;
      toAnswer = undefined;
      showMenu(false);
      clear();
      clearRadio();
    },
    reset() {
      awaiting = undefined;
      toAnswer = undefined;
      clear();
      clearRadio();
      radio = createNavRadio(fields, base, radio.mode);
      showMenu(false);
    },
    warn(reply: Reply, now: number) {
      if (!holding) deliver(radio.interrupt(reply, now));
    },
    update(state: FlightState, current: Stores, guide: StrikeGuide | null, paused: boolean, warming: boolean, canPushBack = false) {
      const changed = !stores || priorObjective !== current.objective;
      flight = state;
      stores = current;
      holding = paused;
      navAvailable = !warming;
      // It ends on landing, or when the player decides to do something else.
      if (stores.talkdown && (stores.objective === "ark" ? caught(state) : state.onGround || stores.objective !== "lossiemouth")) { stores.talkdown = false; refresh(); }
      if (changed) {
        refresh();
        armed = stores.objective === "target" || (!!fighter?.() && stores.objective === "contact");
      }
      const missiles = fighter?.();
      const label = missiles ? missiles.label() : (stores.ripple ? "RIPPLE" : "SINGLE") + " · " + stores.remaining;
      if (mode.textContent !== label) mode.textContent = label;
      const busy = !!stores.next || stores.bay.queued;
      mode.disabled = missiles ? false : busy || !stores.remaining;
      const { ticks, opening } = stores.bay;
      const status =
        ticks === travelTicks
          ? "OPEN"
          : !ticks
            ? "SHUT"
            : (opening ? "↗ " : "↘ ") + Math.round((100 * ticks) / travelTicks) + "%";
      const bayLabel = missiles ? missiles.radar.lock ? "NEXT LOCK" : "LOCK" : stores.bay.queued ? "WAIT " + Math.round((100 * ticks) / travelTicks) + "%" : "BAY " + status;
      if (bay.textContent !== bayLabel) bay.textContent = bayLabel;
      bay.classList.toggle("lit", missiles ? !!missiles.radar.lock : ticks > 0);
      bay.disabled = missiles ? state.onGround : busy || state.onGround || stores.seconds < stores.bay.clearAt;
      const phase = state.carrier?.phase;
      const ready = phase === "ready";
      const taxi = phase === "taxi";
      const stopped = phase === "stopped";
      const canAttach = taxi && deckTaxiStatus(state).atCat;
      const action = ready ? "LAUNCH" : stopped ? "RELEASE WIRE" : taxi ? canPushBack ? "PUSH BACK" : "ATTACH CAT" : state.carrier?.hook ? "HOOK DN" : "HOOK UP";
      if (hook.textContent !== action) hook.textContent = action;
      hook.disabled = !((ready && wingsExtended(state.carrier)) || stopped || canAttach || canPushBack || (!state.onGround && (phase === "flying" || phase === "bolter")));
      hook.title = ready ? "Launch (Space)" : stopped ? "Release wire (O)" : taxi ? canPushBack ? "Push back (Space)" : "Attach catapult (Space)" : "Toggle hook (O)";
      hook.classList.toggle("lit", ready || stopped || canAttach || canPushBack || !!state.carrier?.hook);
      wing.hidden = !ready && !taxi;
      wing.disabled = !canToggleWingFold(state);
      const wingAction = state.carrier?.wingFold?.selected ? "EXTEND WINGS" : "FOLD WINGS";
      if (wing.textContent !== wingAction) wing.textContent = wingAction;
      const all = document.body.classList.contains("all-controls"), phantom = fighter?.(), armedAircraft = stores.striker || !!phantom, wanted = armedAircraft && showWeapons(stores.objective, phantom ? !!phantom.radar.lock : busy || ticks > 0);
      const ship = state.carrier && carrierPose(state.simulationTime);
      hookShown = showHook({ onGround: state.onGround, knots: state.indicatedAirspeedKnots, gearDown: state.gearDown, flapSetting: state.flapSetting, hookDown: !!state.carrier?.hook,
        landingOnCarrier: stores.objective === "ark", carrierMetres: ship && Math.hypot(ship.north - state.positionNed.x, ship.east - state.positionNed.y) }, hookShown);
      hook.hidden = !stores.striker || !(hookShown || all || ready || taxi || stopped);
      if (!release) mode.hidden = bay.hidden = state.onGround || !wanted;
      else {
        release.disabled = phantom ? !phantom.rounds.canFire(state) : !canRelease(stores, state);
        const open = !state.onGround && armedAircraft && ((armed && wanted) || all);
        release.hidden = !open;
        document.getElementById("weapon-keys")!.hidden = !open;
        weapons!.hidden = state.onGround || !armedAircraft || !(wanted || all);
        const text = `WEAPONS ${phantom ? phantom.rounds.left[phantom.rounds.selected] : stores.remaining} ${open ? "▴" : "▾"}`;
        if (weapons!.textContent !== text) weapons!.textContent = text;
        weapons!.classList.toggle("lit", open);
        weapons!.setAttribute("aria-expanded", String(open));
      }
      if (holding) return;
      const message = radio.update(state, stores, guide);
      if (message && !inBack) deliver(message);
      else if (!caption.hidden && state.simulationTime >= until) clear();
      else if (!caption.hidden) captionText.update(state.simulationTime);
      const call = nextTransmission?.(state.simulationTime, { busy: !caption.hidden, routine: radio.mode !== "quiet" || stores.talkdown || (!!awaiting && state.simulationTime < awaiting.until) });
      if (toAnswer && state.simulationTime > toAnswer.simulationTime + toAnswer.seconds + ANSWER_SECONDS) offer();
      if (call) {
        receive(call);
        if (call.stationId === awaiting?.station) awaiting = undefined;
      }
      else if (!traffic.hidden && state.simulationTime >= radioUntil) traffic.hidden = true;
      else if (!traffic.hidden) trafficPages.update(state.simulationTime);
    },
  };
}
