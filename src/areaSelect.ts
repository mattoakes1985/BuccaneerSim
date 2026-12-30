import { loadouts, readPlan, seaStates, skies, type Plan, type SeaState, type Weather } from "./missions";
import "@fontsource/special-elite/latin-400.css";
import "@fontsource/oswald/latin-500.css";
import "@fontsource/covered-by-your-grace/latin-400.css";
import morayChart from "./briefing/chart-moray.webp";
import glensChart from "./briefing/chart-glens.webp";
import "./areaSelect.css";
import { contacts, contactIds, type Contact, shipMotion, strikeHeading } from "./fleet";
import { regionFor } from "./regions";
import { carrierPose } from "./carrier";
import { briefingFrom, chartSheets, drills, flightFrom, readBriefing, worldStarts, type Area, type DrillId, type Page, type WorldStart } from "./flightMenu";
import { forgetWorld, isSceneLink, readWorld, worldAge, worldSummary } from "./worldStore";

const LAST_FLIGHT = "buccaneer-briefing";
const seaNames: Record<SeaState, string> = { calm: "Calm", breeze: "Breezy", rough: "Rough" };
const alertNames = { normal: "Theatre calm", raised: "Alert raised", high: "High alert" };

export const needsAreaChoice = () => {
  const params = new URLSearchParams(location.search);
  return !params.has("region") && !params.has("base") && !params.has("bench");
};

const charts: Record<Area, string> = { moray: morayChart, glens: glensChart };
/** The chart's drawing units: the whole printed sheet is 960 across. */
const SHEET = 960;
const plotter = (area: Area) => {
  const { west, east, north } = chartSheets[area], scale = SHEET / (east - west);
  return (e: number, n: number): [number, number] => [(e / 1000 - west) * scale, (north - n / 1000) * scale];
};

const box = (attribute: string, id: string | number, label: string, note: string) =>
  `<button class="tick" data-${attribute}="${id}"><i></i><b>${label}</b><small>${note}</small></button>`;
const options = (names: Record<string, string>) => Object.entries(names).map(([id, label]) => `<option value="${id}">${label}</option>`).join("");

/** The start menu. `current` is the flight in progress, when there is one to go back to. */
export function showAreaSelect(onSelect: (area: Area, plan: Plan) => void, current?: Plan, currentArea: Area = "moray") {
  const params = new URLSearchParams(location.search);
  let kept: string | null = null;
  try { kept = localStorage.getItem(LAST_FLIGHT); } catch {}
  const last = readBriefing(kept), asked = readPlan(params);
  const brief = current ? briefingFrom(current, currentArea, last) : { ...last, weather: asked.weather ?? last.weather, sea: asked.sea ?? last.sea };
  // A training flight has a world of its own, but the way back to the saved one is still offered.
  params.delete("training");
  const saved = isSceneLink(params) ? undefined : worldSummary(readWorld());
  const groups = [...new Set(Object.values(drills).map(d => d.group))];
  const overlay = document.createElement("dialog");
  overlay.className = "area-select";
  overlay.setAttribute("aria-label", "Start menu");
  overlay.innerHTML = `
    <div class="folder">
    <div class="pages" role="group" aria-label="Kind of flight"><button data-page="world"><b>Your world</b></button><button data-page="training"><b>Practice</b></button></div>
    <header><h2>Northern Spear</h2><i class="stamp" aria-hidden="true">Restricted</i></header>
    <div class="chart">
      <img alt="">
      <svg viewBox="0 0 960 680" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs><filter id="crayon" x="-20%" y="-20%" width="140%" height="140%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="4" result="grain"/>
          <feDisplacementMap in="SourceGraphic" in2="grain" scale="2.2" result="rough"/><feColorMatrix in="grain" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -5 3.6" result="gaps"/><feComposite in="rough" in2="gaps" operator="in"/></filter></defs>
        <path class="leg"/>
        <g data-at="goal"><circle class="goal" r="19"/></g>
        <g data-at="ark"><path class="hull" d="M-6 17V-14L0 -23L6 -14V17Z"/><text x="15" y="8" class="beside">Ark Royal</text></g>
        ${contactIds.map(id => `<g data-at="${id}"><path class="hull" d="M-4 10V-6L0 -12L4 -6V10Z"/><text y="42">${contacts[id].name}</text></g>`).join("")}
        <g data-at="jet"><path class="jet" d="M0 -23L4 -6L20 6V10L4 6L3 14L9 20H-9L-3 14L-4 6L-20 10V6L-4 -6Z"/></g>
      </svg>
      <span>Contains OS data © Crown copyright and database right 2026</span>
    </div>
    <div class="sheet"><i class="clip" aria-hidden="true"></i>
    <div class="choices">
      <div class="page" data-shows="world">
        <div class="top-line"><p class="situation"></p><button class="afresh">Start a new world</button></div>
        <section><h3>Start from</h3><div class="ticks">${Object.entries(worldStarts).map(([id, s]) => box("start", id, s.label, s.note)).join("")}</div></section>
      </div>
      <div class="page" data-shows="training">
        ${groups.map(group => `<section><h3>${group}</h3><div class="ticks">${Object.entries(drills).filter(([, d]) => d.group === group).map(([id, d]) => box("drill", id, d.label, d.note)).join("")}</div></section>`).join("")}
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
  const chart = get(".chart"), print = get<HTMLImageElement>(".chart img");

  function paint() {
    const { area, plan } = flightFrom(brief), training = brief.page === "training", world = training ? undefined : saved;
    for (const b of all("button[data-page]")) b.setAttribute("aria-pressed", String(b.dataset.page === brief.page));
    for (const key of ["start", "drill", "loadout"] as const)
      for (const b of all(`button[data-${key}]`)) b.setAttribute("aria-pressed", String(b.dataset[key] === String(brief[key])));
    for (const page of all(".page")) page.hidden = page.dataset.shows !== brief.page;
    get(".afresh").hidden = !world;
    get(".situation").textContent = world ? [world.time < 60 ? "Just begun" : worldAge(world.time) + " flown", alertNames[world.alert], ...world.stopped.map(id => `${contacts[id as Contact]?.name ?? "Cruiser"} stopped`)].join(" · ")
      : "A new world. It carries on from one flight to the next.";
    get("[data-fly] b").textContent = training ? "Start practice" : current ? "Fly" : saved ? "Carry on" : "Begin";
    get(".fit-line b").textContent = `${brief.loadout} bombs · ${skies[brief.weather]} sky · ${seaNames[brief.sea]} sea`;

    if (!print.src.endsWith(charts[area])) print.src = charts[area];
    const plot = plotter(area), pose = carrierPose(world?.time ?? 0), ark = plot(pose.east, pose.north), heading = pose.heading * 180 / Math.PI;
    const target = plan.objective === "target" ? plan.target as Contact : undefined;
    const ship = (id: Contact) => { const at = shipMotion(contacts[id], 0); return plot(at.east, at.north); };
    const { strikeStart, airStart } = regionFor(area), air = target ? strikeStart : airStart, back = (heading - 8.5) * Math.PI / 180;
    const [x, y, angle] = {
      airborne: [...plot(air.eastMetres, air.northMetres), (target ? strikeHeading(target, air) : air.headingRadians) * 180 / Math.PI],
      deck: [...ark, heading],
      approach: [ark[0] - 34 * Math.sin(back), ark[1] + 34 * Math.cos(back), heading - 8.5],
      runway: [...plot(0, 0), 45],
      "lossie-final": [...plot(-3_000, -3_000), 45],
    }[plan.start];
    const goal = target ? ship(target) : plan.objective === "ark" ? ark : plan.objective === "lossiemouth" ? plot(0, 0) : undefined;
    // Marks keep their size on the page however far the printed sheet is scaled to fit.
    const size = 1 / Math.max(chart.clientWidth / 960, chart.clientHeight / 680, .1);
    const mark = (name: string, at?: readonly number[], turn = 0) => {
      const group = get<SVGGElement>(`[data-at="${name}"]`);
      group.style.display = at ? "" : "none";
      if (at) group.setAttribute("transform", `translate(${at[0]} ${at[1]})scale(${size * (chart.clientWidth < 400 ? .62 : .8)})`);
      group.querySelector("path")?.setAttribute("transform", `rotate(${turn})`);
    };
    mark("ark", area === "moray" ? ark : undefined, heading);
    for (const id of contactIds) mark(id, target ? ship(id) : undefined);
    mark("goal", goal);
    mark("jet", [x, y], angle);
    get(".leg").setAttribute("d", goal ? `M${x} ${y}L${goal.join(" ")}` : "");
    get(".leg").style.strokeWidth = String(3 * size);
  }

  const pick = (selector: string, set: (b: HTMLElement) => void) => { for (const b of all(selector)) b.onclick = () => { set(b); paint(); }; };
  pick("button[data-page]", b => { brief.page = b.dataset.page as Page; });
  pick("button[data-start]", b => { brief.start = b.dataset.start as WorldStart; });
  pick("button[data-drill]", b => { brief.drill = b.dataset.drill as DrillId; });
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
    const { area, plan } = flightFrom(brief);
    close();
    onSelect(area, plan);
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
