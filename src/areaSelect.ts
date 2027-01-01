import { loadouts, readPlan, seaStates, skies, type Plan, type SeaState, type Weather } from "./missions";
import "@fontsource/special-elite/latin-400.css";
import "@fontsource/oswald/latin-500.css";
import morayChart from "./briefing/chart-moray.webp";
import arkMark from "./briefing/mark-ark.webp";
import arkName from "./briefing/mark-ark-name.webp";
import jetMark from "./briefing/mark-jet.webp";
import "./areaSelect.css";
import { contacts, type Contact } from "./fleet";
import { regionFor } from "./regions";
import { carrierPose } from "./carrier";
import { aircraft, briefingFrom, chartSheet, chooseAircraft, duties, flightFrom, offered, readBriefing, worldStarts, type AircraftChoice, type Duty, type WorldStart } from "./flightMenu";
import { lossesFromLink } from "./losses";
import { boardWords, opsRoom, type BoardWord, type LogLine } from "./opsRoom";
import { roomSample } from "./roomSamples";
import type { Signal } from "./sovietSignals";
import { forgetWorld, isSceneLink, readWorld, worldAge, worldSummary, writeWorld } from "./worldStore";

const LAST_FLIGHT = "buccaneer-briefing";
const seaNames: Record<SeaState, string> = { calm: "Calm", breeze: "Breezy", rough: "Rough" };
/** Written in wax pencil. Two that say the same are never the same picture. */
const written = import.meta.glob<string>("./briefing/word-*.webp", { eager: true, import: "default" });
const wordPicture = (word: BoardWord, row: number) => written[`./briefing/word-${word}${word === "ready" && row % 3 ? `-${row % 3 + 1}` : ""}.webp`];
const pages = { today: "Flying", signals: "Signals", log: "Log book" };
type Page = keyof typeof pages;
const alertNames = { normal: "Theatre calm", raised: "Alert raised", high: "High alert" };

export const needsAreaChoice = () => {
  const params = new URLSearchParams(location.search);
  return !params.has("region") && !params.has("base") && !params.has("bench");
};

/** The chart's drawing units: the whole printed sheet is 960 across. */
const scale = 960 / (chartSheet.east - chartSheet.west);
const plot = (east: number, north: number): [number, number] => [(east / 1000 - chartSheet.west) * scale, (chartSheet.north - north / 1000) * scale];

const box = (attribute: string, id: string | number, label: string, note: string) =>
  `<button class="tick" data-${attribute}="${id}"><i></i><b>${label}</b><small>${note}</small></button>`;
const el = (tag: string, className: string, ...inside: (string | Node)[]) => { const e = document.createElement(tag); e.className = className; e.append(...inside); return e; };
const signalLine = ({ text, ago, precedence }: Signal) => el("li", precedence, ...(precedence === "routine" ? [] : [el("strong", "", precedence)]), text, ...(ago ? [el("small", "", ago)] : []));
const logRow = ({ when, duty, result, remark, lost }: LogLine) => el("tr", lost ? "lost" : "", el("td", "", when), el("td", "", duty), ...(result ? [el("td", "", result)] : []), el("td", "", remark));
const options = (names: Record<string, string>) => Object.entries(names).map(([id, label]) => `<option value="${id}">${label}</option>`).join("");

/** The start menu. `current` is the flight in progress, when there is one to go back to. */
export function showAreaSelect(onSelect: (area: "moray", plan: Plan) => void, current?: Plan, onClose?: () => void) {
  const params = new URLSearchParams(location.search);
  let kept: string | null = null;
  try { kept = localStorage.getItem(LAST_FLIGHT); } catch {}
  const last = readBriefing(kept), asked = readPlan(params);
  const previous = current ?? (params.has("briefing") ? asked : undefined);
  let brief = previous ? briefingFrom(previous, last) : { ...last, weather: asked.weather ?? last.weather, sea: asked.sea ?? last.sea };
  const sample = worldSummary(roomSample(params.get("room")));
  let saved = isSceneLink(params) ? sample : worldSummary(readWorld()), page: Page = "today";
  const overlay = document.createElement("dialog");
  overlay.className = "area-select";
  overlay.setAttribute("aria-label", "Start menu");
  overlay.innerHTML = `
    <div class="folder">
    <nav class="tabs" role="tablist">${Object.entries(pages).map(([id, name]) => `<button class="tab" role="tab" id="tab-${id}" aria-controls="page-${id}" data-open="${id}"><b>${name}</b></button>`).join("")}</nav>
    <header><h2>Northern Spear</h2><i class="stamp" aria-hidden="true">Restricted</i></header>
    <div class="chart">
      <img src="${morayChart}" alt="">
      <svg viewBox="0 0 960 680" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs><filter id="ink"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="4" result="grain"/><feDisplacementMap in="SourceGraphic" in2="grain" scale="2.2" result="rough"/>
          <feColorMatrix in="grain" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -5 3.6" result="gaps"/><feComposite in="rough" in2="gaps" operator="in"/></filter></defs>
        <g data-at="ark"><image data-turns href="${arkMark}" x="-13" y="-25" width="26" height="50"/><image href="${arkName}" x="34" y="-17" width="124" height="31"/></g>
        <g data-at="jet"><image data-turns href="${jetMark}" x="-24" y="-24" width="48" height="48"/></g>
      </svg>
      <span>Contains OS data © Crown copyright and database right 2026</span>
    </div>
    <dl class="board" aria-label="State board"></dl>
    <div class="sheet"><i class="clip" aria-hidden="true"></i>
    <div class="choices">
      <div class="page" id="page-today" role="tabpanel" aria-labelledby="tab-today">
        <div class="top-line"><p class="situation"></p><button class="afresh">Start a new world</button></div>
        <ul class="signals"></ul>
        <section><h3>Aircraft</h3><div class="ticks">${Object.entries(aircraft).map(([id, a]) => box("aircraft", id, a.label, a.note)).join("")}</div></section>
        <section><h3>Flying programme</h3><div class="ticks">${Object.entries(duties).map(([id, d]) => box("objective", id, d.label, d.note)).join("")}</div></section>
        <section><h3>Start from</h3><div class="ticks starts">${Object.entries(worldStarts).map(([id, s]) => box("start", id, s.label, s.note)).join("")}</div></section>
      </div>
      <section class="fit"><button class="fit-line" aria-expanded="false" aria-controls="fit-form"><b></b><small>Change</small></button>
        <div id="fit-form" hidden>
          <div class="ticks" role="group" aria-label="1,000 lb bombs">${loadouts.map(n => box("loadout", n, `${n} bombs`, n === 4 ? "Bay only" : `4 bay, ${n - 4} wing`)).join("")}</div>
          <label>Sky <select data-set="weather">${options(skies)}</select></label>
          <label>Sea <select data-set="sea">${options(Object.fromEntries(seaStates.map(s => [s, seaNames[s]])))}</select></label>
        </div></section>
      <div class="page" id="page-signals" role="tabpanel" aria-labelledby="tab-signals"></div>
      <div class="page" id="page-log" role="tabpanel" aria-labelledby="tab-log"></div>
    </div>
    <footer>${current ? "<button data-back>Back to flight</button>" : ""}<button data-fly><b></b></button></footer>
    </div><i class="pencil" aria-hidden="true"></i></div>
    <div class="confirm" role="alertdialog" aria-label="Start a new world?" hidden><div>
      <h3>Start a new world?</h3><p>Your present world${saved && saved.time >= 60 ? `, with ${worldAge(saved.time)} flown,` : ""} will be lost for good.</p>
      <button data-keep>Keep it</button><button data-forget>Start a new world</button></div></div>`;
  document.body.append(overlay);
  const get = <T extends Element = HTMLElement>(s: string) => overlay.querySelector<T>(s)!;
  const all = (s: string) => overlay.querySelectorAll<HTMLElement>(s);
  const chart = get(".chart");

  function paint() {
    const world = saved;
    const chosen = { ...brief, aircraft: brief.aircraft ?? "buccaneer" };
    for (const key of ["aircraft", "objective", "start", "loadout"] as const)
      for (const b of all(`button[data-${key}]`)) {
        b.setAttribute("aria-pressed", String(b.dataset[key] === String(chosen[key])));
        (b as HTMLButtonElement).disabled = !offered(brief, b.dataset[key]!);
      }
    get("#fit-form .ticks").hidden = !!brief.aircraft;
    const room = world?.room ?? opsRoom({ theatre: { losses: lossesFromLink(params.get("lost")) }, soviet: { age: 0, notes: [] } }, worldAge);
    overlay.dataset.alert = room.alert;
    overlay.dataset.page = page;
    get(".stamp").textContent = room.alert === "normal" ? "Restricted" : "Secret";
    for (const tab of all("[data-open]")) {
      const open = tab.dataset.open === page;
      tab.setAttribute("aria-selected", String(open));
      tab.tabIndex = open ? 0 : -1;
      get(`#page-${tab.dataset.open}`).hidden = !open;
    }
    get(".fit").hidden = page !== "today";
    get(".afresh").hidden = !world || !!sample;
    get(".situation").textContent = world ? [world.time < 60 ? "Just begun" : worldAge(world.time) + " flown", alertNames[room.alert], ...world.stopped.map(id => `${contacts[id as Contact]?.name ?? "Cruiser"} stopped`)].join(" · ")
      : "A new world. It carries on from one flight to the next.";
    get(".board").replaceChildren(...room.board.map(({ name, word }, row) => {
      const picture = Object.assign(new Image(), { src: wordPicture(word, row), alt: boardWords[word] });
      return el("div", "", el("dt", "", name), el("dd", "", picture));
    }));
    // The most pressing of the news comes first here. The signals page has it all, in order.
    const news = [...room.signals].sort((a, b) => Number(b.precedence === "immediate") - Number(a.precedence === "immediate"));
    get(".signals").hidden = !news.length;
    get(".signals").replaceChildren(...news.slice(0, 3).map(signalLine));
    const groups: [string, Signal[]][] = [["From Command", room.signals.filter(s => !s.ago)], ["While you were away", room.signals.filter(s => s.fresh)], ["Earlier", room.signals.filter(s => s.ago && !s.fresh)]];
    get("#page-signals").replaceChildren(...(room.signals.length ? groups.filter(([, list]) => list.length).map(([title, list]) => el("section", "", el("h3", "", title), el("ul", "signals", ...list.map(signalLine)))) : [el("p", "nothing", "Nothing to report. All quiet.")]));
    const table = (title: string, rows: LogLine[], heads: string[], none: string) => el("section", "", el("h3", "", title), rows.length ? el("table", "", el("thead", "", el("tr", "", ...heads.map(h => el("th", "", h)))), el("tbody", "", ...rows.map(logRow))) : el("p", "nothing", none));
    get("#page-log").replaceChildren(table("Exercises", room.exercises, ["Hours", "Exercise", "Result", "Remarks"], "None flown yet."),
      ...(room.totals.length ? [el("p", "totals", room.totals.join(" · "))] : []), table("Real calls", room.calls, ["When", "Contact", "Remarks"], "None yet."));
    get("[data-fly] b").textContent = previous ? "Fly" : saved ? "Carry on" : "Begin";
    get(".fit-line b").textContent = `${brief.aircraft ? "" : `${brief.loadout} bombs · `}${skies[brief.weather]} sky · ${seaNames[brief.sea]} sea`;

    const pose = carrierPose(world?.time ?? 0), ark = plot(pose.east, pose.north), heading = pose.heading * 180 / Math.PI;
    const air = regionFor("moray").airStart;
    const jet = { airborne: [...plot(air.eastMetres, air.northMetres), air.headingRadians * 180 / Math.PI], runway: [...plot(0, 0), 45], kinloss: [...plot(-13_421, -6_085), 72], inverness: [...plot(-42_921, -17_283), 51], deck: [...ark, heading] }[brief.start];
    // Marks keep their size on the page however far the printed sheet is scaled to fit.
    const size = 1 / Math.max(chart.clientWidth / 960, chart.clientHeight / 680, .1);
    const mark = (name: string, [x, y, turn]: readonly number[]) => {
      const group = get<SVGGElement>(`[data-at="${name}"]`);
      group.setAttribute("transform", `translate(${x} ${y})scale(${size * (chart.clientWidth < 400 ? .72 : 1)})`);
      group.querySelector("[data-turns]")!.setAttribute("transform", `rotate(${turn})`);
    };
    mark("ark", [...ark, heading]);
    mark("jet", jet);
  }

  const turnTo = (to: Page) => { page = to; paint(); get(".choices").scrollTop = 0; };
  for (const tab of all("[data-open]")) {
    tab.onclick = () => turnTo(tab.dataset.open as Page);
    tab.onkeydown = e => {
      const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0, names = Object.keys(pages) as Page[];
      if (!step) return;
      turnTo(names[(names.indexOf(page) + step + names.length) % names.length]);
      get(`[data-open=${page}]`).focus();
    };
  }
  const pick = (selector: string, set: (b: HTMLElement) => void) => { for (const b of all(selector)) b.onclick = () => { set(b); paint(); }; };
  pick("button[data-aircraft]", b => { brief = chooseAircraft(brief, b.dataset.aircraft as AircraftChoice); });
  pick("button[data-objective]", b => { brief.objective = b.dataset.objective as Duty; });
  pick("button[data-start]", b => { brief.start = b.dataset.start as WorldStart; });
  pick("button[data-loadout]", b => { brief.loadout = loadouts.find(n => String(n) === b.dataset.loadout)!; });
  const sky = get<HTMLSelectElement>("[data-set=weather]"), sea = get<HTMLSelectElement>("[data-set=sea]");
  sky.value = brief.weather;
  sea.value = brief.sea;
  sky.onchange = () => { brief.weather = sky.value as Weather; paint(); };
  sea.onchange = () => { brief.sea = sea.value as SeaState; paint(); };
  get(".fit-line").onclick = () => {
    const form = get("#fit-form");
    form.hidden = !form.hidden;
    get(".fit-line").setAttribute("aria-expanded", String(!form.hidden));
    get(".fit-line small").textContent = form.hidden ? "Change" : "Done";
    if (!form.hidden) form.scrollIntoView({ block: "nearest" });
  };

  const resize = new ResizeObserver(paint);
  const close = () => {
    resize.disconnect();
    overlay.close();
    overlay.remove();
    onClose?.();
  };
  const fly = () => {
    try { localStorage.setItem(LAST_FLIGHT, JSON.stringify(brief)); } catch {}
    close();
    onSelect("moray", flightFrom(brief));
  };
  const confirming = (on: boolean) => { get(".confirm").hidden = !on; get(on ? "[data-keep]" : ".afresh").focus(); };
  get(".afresh").onclick = () => confirming(true);
  get("[data-keep]").onclick = () => confirming(false);
  get("[data-forget]").onclick = () => { forgetWorld(); fly(); };
  get("[data-fly]").onclick = fly;
  if (current) get("[data-back]").onclick = close;
  overlay.oncancel = (e) => {
    e.preventDefault();
    if (!get(".confirm").hidden) confirming(false);
    else if (current) close();
  };
  overlay.onkeydown = (e) => e.stopPropagation();
  paint();
  overlay.showModal();
  resize.observe(chart);
  get("[data-fly]").focus();
  // The hours since the last flight are lived now, so that the room can tell of them. If the player is quicker, the flight does it.
  if (saved && !current && !sample) void import("./morayWorld").then(({ liveOn }) => {
    const next = overlay.isConnected ? liveOn(readWorld(), Math.random()) : undefined;
    if (!next) return;
    writeWorld(next);
    saved = worldSummary(next);
    paint();
  }).catch(error => console.warn("The world could not be moved on.", error));
}
