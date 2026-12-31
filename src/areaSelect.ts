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
import { briefingFrom, chartSheet, duties, flightFrom, readBriefing, worldStarts, type Duty, type WorldStart } from "./flightMenu";
import { lossesFromLink, lossSignals } from "./losses";
import { forgetWorld, isSceneLink, readWorld, worldAge, worldSummary } from "./worldStore";

const LAST_FLIGHT = "buccaneer-briefing";
const seaNames: Record<SeaState, string> = { calm: "Calm", breeze: "Breezy", rough: "Rough" };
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
const options = (names: Record<string, string>) => Object.entries(names).map(([id, label]) => `<option value="${id}">${label}</option>`).join("");

/** The start menu. `current` is the flight in progress, when there is one to go back to. */
export function showAreaSelect(onSelect: (area: "moray", plan: Plan) => void, current?: Plan) {
  const params = new URLSearchParams(location.search);
  let kept: string | null = null;
  try { kept = localStorage.getItem(LAST_FLIGHT); } catch {}
  const last = readBriefing(kept), asked = readPlan(params);
  const brief = current ? briefingFrom(current, last) : { ...last, weather: asked.weather ?? last.weather, sea: asked.sea ?? last.sea };
  const saved = isSceneLink(params) ? undefined : worldSummary(readWorld());
  const overlay = document.createElement("dialog");
  overlay.className = "area-select";
  overlay.setAttribute("aria-label", "Start menu");
  overlay.innerHTML = `
    <div class="folder">
    <div class="tab" aria-hidden="true">Flight briefing</div>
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
    <div class="sheet"><i class="clip" aria-hidden="true"></i>
    <div class="choices">
      <div class="page">
        <div class="top-line"><p class="situation"></p><button class="afresh">Start a new world</button></div>
        <ul class="signals"></ul>
        <section><h3>Today</h3><div class="ticks">${Object.entries(duties).map(([id, d]) => box("objective", id, d.label, d.note)).join("")}</div></section>
        <section><h3>Start from</h3><div class="ticks starts">${Object.entries(worldStarts).map(([id, s]) => box("start", id, s.label, s.note)).join("")}</div></section>
      </div>
      <section class="fit"><button class="fit-line" aria-expanded="false" aria-controls="fit-form"><b></b><small>Change</small></button>
        <div id="fit-form" hidden>
          <div class="ticks" role="group" aria-label="1,000 lb bombs">${loadouts.map(n => box("loadout", n, `${n} bombs`, n === 4 ? "Bay only" : `4 bay, ${n - 4} wing`)).join("")}</div>
          <label>Sky <select data-set="weather">${options(skies)}</select></label>
          <label>Sea <select data-set="sea">${options(Object.fromEntries(seaStates.map(s => [s, seaNames[s]])))}</select></label>
        </div></section>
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
    for (const key of ["objective", "start", "loadout"] as const)
      for (const b of all(`button[data-${key}]`)) b.setAttribute("aria-pressed", String(b.dataset[key] === String(brief[key])));
    get(".afresh").hidden = !world;
    get(".situation").textContent = world ? [world.time < 60 ? "Just begun" : worldAge(world.time) + " flown", alertNames[world.alert], ...world.stopped.map(id => `${contacts[id as Contact]?.name ?? "Cruiser"} stopped`)].join(" · ")
      : "A new world. It carries on from one flight to the next.";
    const signals = world?.signals ?? lossSignals(lossesFromLink(params.get("lost")), 0);
    get(".signals").hidden = !signals.length;
    get(".signals").replaceChildren(...signals.map(line => Object.assign(document.createElement("li"), { textContent: line })));
    get("[data-fly] b").textContent = current ? "Fly" : saved ? "Carry on" : "Begin";
    get(".fit-line b").textContent = `${brief.loadout} bombs · ${skies[brief.weather]} sky · ${seaNames[brief.sea]} sea`;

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

  const pick = (selector: string, set: (b: HTMLElement) => void) => { for (const b of all(selector)) b.onclick = () => { set(b); paint(); }; };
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

  const close = () => {
    overlay.close();
    overlay.remove();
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
  new ResizeObserver(paint).observe(chart);
  get("[data-fly]").focus();
}
