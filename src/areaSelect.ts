import { fetchAsset } from "./assetUrls";
import { loadouts, readPlan, seaStates, skies, type Plan, type SeaState, type Weather } from "./missions";
import "@fontsource/cabin/latin-600.css";
import "@fontsource/courier-prime/latin-700.css";
import "./areaSelect.css";
import { contacts, contactIds, type Contact, shipMotion, strikeHeading } from "./fleet";
import { regionFor } from "./regions";
import { trainingShore } from "./outerTerrain";
import { carrierPose } from "./carrier";
import { briefingFrom, drills, flightFrom, readBriefing, worldStarts, type Area, type DrillId, type Page, type WorldStart } from "./flightMenu";
import { forgetWorld, isSceneLink, readWorld, worldAge, worldSummary } from "./worldStore";

const LAST_FLIGHT = "buccaneer-briefing";
const seaNames: Record<SeaState, string> = { calm: "Calm", breeze: "Breezy", rough: "Rough" };
const alertNames = { normal: "Theatre calm", raised: "Alert raised", high: "High alert" };

export const needsAreaChoice = () => {
  const params = new URLSearchParams(location.search);
  return !params.has("region") && !params.has("base") && !params.has("bench");
};

const px = 0.006;
const plot = (east: number, north: number) => [205 + east * px, 247 - north * px];
// Local grid, 6 px/km, origin near the runway midpoint. Draw the coast from
// the same overview used in flight. No additional map tiles or web services.
async function terrain(canvas: HTMLCanvasElement, area: Area) {
  const path = area === "moray" ? "/terrain/overview.bin" : "/terrain-glens/overview.bin";
  const samples = await fetchAsset(path, async response => new Int16Array(await response.arrayBuffer()));
  if (!canvas.isConnected || canvas.dataset.area !== area) return;
  const side = Math.round(Math.sqrt(samples.length));
  const c = canvas.getContext("2d")!;
  c.clearRect(0, 0, 440, 360);
  const { manifest } = regionFor(area);
  const glens = area === "glens",
    size = Math.max(1, ((manifest.cellMetres * manifest.chunkCells * manifest.chunksPerSide) / (side - 1)) * px);
  const mappedNorth = manifest.southMetres + manifest.cellMetres * manifest.chunkCells * manifest.chunksPerSide;
  for (let x = 0; x < 440; x += size)
    for (let y = 0; y < 360; y += size) {
      const east = (x - 205) / px, north = (247 - y) / px;
      if (glens && north >= mappedNorth) {
        if (north < trainingShore(east)) {
          c.fillStyle = "#c6cda9";
          c.fillRect(x, y, size + 0.2, size + 0.2);
        }
        continue;
      }
      const spacing = manifest.cellMetres * manifest.chunkCells * manifest.chunksPerSide / (side - 1);
      const col = Math.round((east - manifest.westMetres) / spacing);
      const row = Math.round((north - manifest.southMetres) / spacing);
      if (col < 0 || col >= side || row < 0 || row >= side) continue;
      const raw = samples[row * side + col];
      if (raw & 1 || raw <= 0) continue;
      const h = (raw >> 2) / 5;
      const relief = Math.min(1, h / (glens ? 920 : 220));
// Printed layer tints: pale green low ground rising to buff and brown.
      c.fillStyle = `hsl(${78 - relief * 46} ${26 + relief * 12}% ${76 - relief * 26}%)`;
      c.fillRect(x, y, size + 0.2, size + 0.2);
    }
}

const box = (attribute: string, id: string | number, label: string, note: string) =>
  `<button class="tick" data-${attribute}="${id}"><b>${label}</b><small>${note}</small></button>`;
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
    <header><div class="title"><h2>Northern Spear</h2><small>Buccaneer S.2 · Flight briefing</small></div>
      <i class="stamp" aria-hidden="true">Restricted</i>
      <div class="pages" role="group" aria-label="Kind of flight"><button data-page="world">Your world</button><button data-page="training">Training</button></div></header>
    <div class="chart">
      <canvas width="440" height="360"></canvas>
      <svg viewBox="0 0 440 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs><pattern id="grid" patternUnits="userSpaceOnUse" width="44" height="44"><path d="M44 0H0V44" stroke="#1f4e8c" stroke-opacity=".28" fill="none"/></pattern></defs>
        <path fill="url(#grid)" d="M0 0H440V360H0Z"/>
        <text x="36" y="202" class="sea-name"></text>
        <path d="M199 253l12 -12m-9 5l12 2M118 285l13 -4" stroke="#6a3a78" stroke-width="3"/>
        <text x="91" y="273">Kinloss</text><text x="222" y="266">Lossiemouth</text>
        <g class="ark"><path d="M-4 11V-9L0 -15L4 -9V11Z" fill="#26313a"/><text text-anchor="middle" y="42">HMS Ark Royal</text></g>
        ${contactIds.map(id => `<g data-ship="${id}"><text text-anchor="middle" y="-21">${contacts[id].name}</text><path d="M-3 7V-4L0 -8L3 -4V7Z" fill="#a3271f"/></g>`).join("")}
        <path class="leg" stroke="#a3271f" stroke-width="2.5" stroke-dasharray="7 5" fill="none"/>
        <circle class="goal" r="13" fill="none" stroke="#a3271f" stroke-width="2.5"/>
        <path class="jet" fill="#1d3557" stroke="#f3eedb" stroke-width="1.2" d="M0 -16L3 -4L14 4V7L3 4L2 10L6 14H-6L-2 10L-3 4L-14 7V4L-3 -4Z"/>
        <g fill="#26313a" transform="translate(25 92)"><path d="M0 4l5 16 -5 -4 -5 4Z"/><text text-anchor="middle">N</text></g>
      </svg>
      <span><b class="chart-note"></b>Contains OS data © Crown copyright and database right 2026</span>
    </div>
    <div class="choices">
      <div class="page" data-shows="world">
        <p class="situation"></p>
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
      <button class="afresh">Start a new world</button>
    </div>
    <footer>${current ? "<button data-back>Back to flight</button>" : ""}<button data-fly></button></footer>
    <div class="confirm" role="alertdialog" aria-label="Start a new world?" hidden><div>
      <h3>Start a new world?</h3><p>Your present world${saved && saved.time >= 60 ? `, with ${worldAge(saved.time)} flown,` : ""} will be lost for good.</p>
      <button data-keep>Keep it</button><button data-forget>Start a new world</button></div></div>`;
  document.body.append(overlay);
  const get = <T extends Element = HTMLElement>(s: string) => overlay.querySelector<T>(s)!;
  const all = (s: string) => overlay.querySelectorAll<HTMLElement>(s);
  const canvas = get<HTMLCanvasElement>("canvas");

  function paint() {
    const { area, plan } = flightFrom(brief), training = brief.page === "training", world = training ? undefined : saved;
    for (const b of all("button[data-page]")) b.setAttribute("aria-pressed", String(b.dataset.page === brief.page));
    for (const key of ["start", "drill", "loadout"] as const)
      for (const b of all(`button[data-${key}]`)) b.setAttribute("aria-pressed", String(b.dataset[key] === String(brief[key])));
    for (const page of all(".page")) page.hidden = page.dataset.shows !== brief.page;
    get(".afresh").hidden = !world;
    get(".situation").textContent = world ? [world.time < 60 ? "Just begun" : worldAge(world.time) + " flown", alertNames[world.alert], ...world.stopped.map(id => `${contacts[id as Contact]?.name ?? "Cruiser"} stopped`)].join(" · ")
      : "A new world. It carries on from one flight to the next.";
    get("[data-fly]").textContent = training ? "Start training" : current ? "Fly" : saved ? "Carry on" : "Begin";
    get(".fit-line b").textContent = `${brief.loadout} bombs · ${skies[brief.weather]} sky · ${seaNames[brief.sea]} sea`;

    if (canvas.dataset.area !== area) {
      canvas.dataset.area = area;
      void terrain(canvas, area).catch(() => {});
    }
    const pose = carrierPose(world?.time ?? 0), ark = plot(pose.east, pose.north), heading = pose.heading * 180 / Math.PI;
    const ship = (id: Contact) => { const at = shipMotion(contacts[id], 0); return plot(at.east, at.north); };
    get(".ark").setAttribute("transform", `translate(${ark.join(" ")})`);
    get(".ark path").setAttribute("transform", `rotate(${heading})`);
    for (const id of contactIds) {
      const mark = get<SVGElement>(`[data-ship="${id}"]`);
      mark.setAttribute("transform", `translate(${ship(id).join(" ")})`);
      mark.style.display = plan.objective === "target" ? "" : "none";
    }
    const { strikeStart, airStart } = regionFor(area), target = plan.objective === "target" ? plan.target as Contact : undefined;
    const air = target ? strikeStart : airStart, back = (heading - 8.5) * Math.PI / 180;
    const [x, y, angle] = {
      airborne: [...plot(air.eastMetres, air.northMetres), (target ? strikeHeading(target, air) : air.headingRadians) * 180 / Math.PI],
      deck: [...ark, heading],
      approach: [ark[0] - 14 * Math.sin(back), ark[1] + 14 * Math.cos(back), heading - 8.5],
      runway: [200, 252, 45],
      "lossie-final": [187, 265, 45],
    }[plan.start];
    const goal = target ? ship(target) : plan.objective === "ark" ? ark : plan.objective === "lossiemouth" ? plot(0, 0) : undefined;
    const beyondChart = y > 360;
    get(".jet").setAttribute("transform", beyondChart ? "scale(0)" : `translate(${x} ${y})rotate(${angle})`);
    get(".goal").setAttribute("transform", goal ? `translate(${goal.join(" ")})` : "scale(0)");
    get(".leg").setAttribute("d", goal ? `M${x} ${y}L${goal.join(" ")}` : "");
    get(".sea-name").textContent = area === "moray" ? "MORAY FIRTH" : "TRAINING COAST";
    get(".chart-note").textContent = beyondChart ? "You start in the hills south of this chart · " : "";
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
  get("[data-fly]").focus();
}
