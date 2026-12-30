import { fetchAsset } from "./assetUrls";
import { defaultSea, seaStates, skies, defaultWeather, readPlan, type Weather, defaultLoadout, loadouts, objectives, starts, type Plan } from "./missions";
import "./areaSelect.css";
import { contacts, contactIds, type Contact, shipMotion, strikeHeading } from "./fleet";
import { regionFor } from "./regions";
import { trainingShore } from "./outerTerrain";
import { carrierPose } from "./carrier";
import { forgetWorld, isSceneLink, readWorld, worldAge, worldSummary } from "./worldStore";
type Area = "moray" | "glens";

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
          c.fillStyle = "#374c3a";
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
      c.fillStyle = "hsl(" + (166 - relief * 46) + " 19% " + (24 + relief * 20) + "%)";
      c.fillRect(x, y, size + 0.2, size + 0.2);
    }
}

export function showAreaSelect(onSelect: (area: Area, plan: Plan) => void, current?: Plan, initial?: Area) {
  let area: Area = initial ?? "moray";
  if (!initial)
    try {
      if (localStorage.getItem("buccaneer-area") === "glens") area = "glens";
    } catch {}
  const plan: Plan = { start: "airborne", objective: "free", loadout: defaultLoadout, weather: readPlan(new URLSearchParams(location.search)).weather, ...current };
  // Offered only when there is a world to carry on with.
  const saved = isSceneLink(new URLSearchParams(location.search)) ? undefined : worldSummary(readWorld());
  let fresh = false;
  const shown = () => area === "moray" && !fresh ? saved : undefined;
  const point = (id: keyof typeof contacts) => { const at = shipMotion(contacts[id], shown()?.ships[id] ?? 0); return plot(at.east, at.north); };
  const ark = () => { const at = carrierPose(shown()?.time ?? 0); return { at: plot(at.east, at.north), angle: at.heading * 180 / Math.PI }; };
  // The cruiser is chosen in flight, not from the briefing.
  const briefed = (): Contact => plan.target && plan.target in contacts ? plan.target as Contact : "alpha";
  const overlay = document.createElement("dialog");
  overlay.className = "area-select";
  overlay.setAttribute("aria-label", "Plan flight");
  overlay.innerHTML = `
    <header><div><small>BUCCANEER S.2</small><h2>Flight briefing</h2></div>
    <div class="areas"><button data-area="moray">Moray</button><button data-area="glens">Glens</button></div></header>
    <div class="brief-grid">
      <div class="chart">
        <canvas width="440" height="360"></canvas>
        <svg viewBox="0 0 440 360" aria-hidden="true">
          <defs><pattern id="grid" patternUnits="userSpaceOnUse" width="44" height="44"><path d="M0 44V0H44" stroke="#a5deef" stroke-opacity=".23" fill="none"/></pattern></defs>
          <path fill="url(#grid)" d="M0 0H440V360H0Z"/>
          <g class="mission-plot">
            <text x="36" y="202" class="sea-name">MORAY FIRTH</text>
            <circle cx="283" cy="109" r="72" stroke="#86aeba" opacity=".46" fill="none" stroke-dasharray="3 5"/>
            <path d="M199 253l12 -12m-9 5l12 2M118 285l13 -4" stroke="#deebea" stroke-width="3"/>
            <text x="91" y="273">Kinloss</text><text x="222" y="266">Lossiemouth</text>
            <g class="ark"><path d="M-4 11V-9L0 -15L4 -9V11Z" fill="#deebea"/><text text-anchor="middle" y="42">HMS Ark Royal</text></g>
            ${contactIds
              .map(
                (id) => `<g data-ship="${id}">
            <text text-anchor="middle" y="-21">${contacts[id].name}</text><path d="M-3 7V-4L0 -8L3 -4V7Z" fill="#eca763"/></g>`,
              )
              .join("")}
            <path class="leg" stroke="#efb267" stroke-width="2" stroke-dasharray="6 6" fill="none"/>
            <circle class="goal" r="12" fill="none" stroke="#efb267" stroke-width="2"/>
            <path class="jet" fill="#dbf474" stroke="#203538" stroke-width="1.2" d="M0 -16L3 -4L14 4V7L3 4L2 10L6 14H-6L-2 10L-3 4L-14 7V4L-3 -4Z"/>
          </g>
          <g fill="#bfd3d3" transform="translate(25 27)"><path d="M0 4l5 16 -5 -4 -5 4Z"/><text text-anchor="middle">N</text></g>
        </svg>
        <div class="targets" aria-label="Strike target"></div>
        <span><b class="training-note"></b>Contains OS data © Crown copyright and database right 2026</span>
      </div>
      <div class="choices">
        <section><h3>Start point</h3><div data-list="start"></div></section>
        <section><h3>Objective</h3><div data-list="objective"></div></section>
        <section><h3 id="loadout-label">Loadout · 1,000 lb bombs</h3>
          <div class="loadouts" role="group" aria-labelledby="loadout-label"></div>
        </section>
        ${saved ? `<section class="world"><h3 id="world-label">World</h3><div data-list="world" role="group" aria-labelledby="world-label">
          <button data-world="saved">Carry on · ${worldAge(saved.time)}</button><button data-world="fresh">Start a new world</button></div></section>` : ""}
      </div>
    </div>
    <footer><span>${current ? "<button data-back>Cancel</button>" : "In flight, choose ships to find and places to land on the map."}</span>
      <label class="sky-choice">Sky
        <select aria-label="Weather">${Object.entries(skies).map(([key, label]) => `<option value="${key}">${label}</option>`).join("")}</select>
      </label>
      <label class="sea-choice">Sea
        <select aria-label="Sea state">${seaStates.map(state => `<option value="${state}">${state === "breeze" ? "Breezy" : state === "rough" ? "Rough" : "Calm"}</option>`).join("")}</select>
      </label>
      <button data-fly>Fly Moray &nbsp; →</button></footer>`;
  document.body.append(overlay);
  const get = <T extends HTMLElement = HTMLElement>(s: string) => overlay.querySelector<T>(s)!;
  const sky = get<HTMLSelectElement>(".sky-choice select");
  sky.value = plan.weather ?? defaultWeather;
  sky.onchange = () => { plan.weather = sky.value as Weather; };
  const sea = get<HTMLSelectElement>(".sea-choice select");
  sea.value = plan.sea ?? defaultSea;
  sea.onchange = () => { plan.sea = seaStates[sea.selectedIndex]; };
  const canvas = get<HTMLCanvasElement>("canvas");
  for (const id of contactIds) {
    const button = document.createElement("button");
    button.dataset.target = id;
    button.innerHTML = contacts[id].name + "<small>" + contacts[id].kind + "</small>";
    button.onclick = () => {
      plan.target = id;
      plan.objective = "target";
      paint();
    };
    get(".targets").append(button);
  }
  for (const count of loadouts) {
    const button = document.createElement("button");
    button.dataset.loadout = String(count);
    button.innerHTML = `<b>${count} bombs</b><span>${count === 4 ? "Bay only" : "4 bay · " + (count - 4) + " wing"}</span>`;
    button.onclick = () => {
      plan.loadout = count;
      paint();
    };
    get(".loadouts").append(button);
  }
  for (const b of overlay.querySelectorAll<HTMLButtonElement>("button[data-world]"))
    b.onclick = () => { fresh = b.dataset.world === "fresh"; paint(); };
  function paint() {
    for (const b of overlay.querySelectorAll<HTMLElement>("button[data-world]"))
      b.setAttribute("aria-pressed", String((b.dataset.world === "fresh") === fresh));
    if (saved) get(".world").hidden = area !== "moray";
    const carrier = ark(), arkAt = carrier.at;
    get(".ark").setAttribute("transform", `translate(${arkAt.join(" ")})`);
    get(".ark path").setAttribute("transform", `rotate(${carrier.angle})`);
    for (const ship of contactIds) get(`[data-ship="${ship}"]`).setAttribute("transform", `translate(${point(ship).join(" ")})`);
    for (const b of overlay.querySelectorAll<HTMLButtonElement>("button[data-loadout]"))
      b.setAttribute("aria-pressed", String(b.dataset.loadout === String(plan.loadout)));
    get("[data-fly]").textContent = (area === "moray" ? "Fly Moray" : "Fly Glens") + "   →";
    if (canvas.dataset.area !== area) {
      canvas.dataset.area = area;
      void terrain(canvas, area).catch(() => {});
    }
    for (const b of overlay.querySelectorAll<HTMLButtonElement>(
      "button[data-area],button[data-start],button[data-objective]",
    ))
      b.setAttribute(
        "aria-pressed",
        String(b.dataset.area === area || b.dataset.start === plan.start || b.dataset.objective === plan.objective),
      );
    const id = briefed();
    overlay.classList.toggle("is-training", plan.objective === "target");
    for (const b of overlay.querySelectorAll<HTMLElement>("button[data-target]"))
      b.querySelector("small")!.textContent = contacts[b.dataset.target as Contact].kind + (shown()?.stopped.includes(b.dataset.target!) ? " · stopped" : "");
    for (const b of overlay.querySelectorAll("button[data-target]"))
      b.setAttribute("aria-pressed", String(plan.objective === "target" && b.getAttribute("data-target") === id));
    // Exercises need the Moray world.
    get('[data-objective="exercise"]').hidden = area !== "moray";
    if (area !== "moray" && plan.objective === "exercise") plan.objective = "free";
    get(".sea-name").textContent = area === "moray" ? "MORAY FIRTH" : "TRAINING COAST";
    get(".training-note").textContent = area === "glens" ? "Fictional training coast · " : "";
    const region = regionFor(area);
    const air = plan.objective === "target" ? region.strikeStart : region.airStart;
    const back = (carrier.angle - 8.5) * Math.PI / 180;
    const astern = [arkAt[0] - 14 * Math.sin(back), arkAt[1] + 14 * Math.cos(back), carrier.angle - 8.5];
    const [x, y, angle] = {
      airborne: [
        ...plot(air.eastMetres, air.northMetres),
        (plan.objective === "target" ? strikeHeading(id, air, shown()?.ships[id]) : air.headingRadians) * 180 / Math.PI,
      ],
      deck: [...arkAt, carrier.angle],
      approach: astern,
      runway: [200, 252, 45],
      "lossie-final": [187, 265, 45],
    }[plan.start];
    const goal = { ark: arkAt, lossiemouth: plot(0, 0), target: point(id), free: null, contact: null, exercise: null }[plan.objective];
    const beyondChart = y > 360;
    get(".jet").setAttribute("transform", beyondChart ? "scale(0)" : `translate(${x} ${y})rotate(${angle})`);
    if (beyondChart) get(".training-note").textContent = "Highland start south of chart · ";
    get(".goal").setAttribute("transform", goal ? `translate(${goal.join(" ")})` : "scale(0)");
    get(".leg").setAttribute("d", goal && !beyondChart ? `M${x} ${y}L${goal.join(" ")}` : "");
  }
  for (const field of ["start", "objective"] as const) {
    for (const [id, label] of Object.entries(field === "start" ? starts : objectives)) {
      const b = document.createElement("button");
      b.textContent = label;
      b.dataset[field] = id;
      b.onclick = () => {
        Object.assign(plan, { [field]: id });
        paint();
      };
      get('[data-list="' + field + '"]').append(b);
    }
  }
  for (const b of overlay.querySelectorAll<HTMLButtonElement>("button[data-area]"))
    b.onclick = () => {
      area = b.dataset.area as Area;
      paint();
    };
  const close = () => {
    overlay.close();
    overlay.remove();
  };
  overlay.oncancel = (e) => {
    e.preventDefault();
    if (current) close();
  };
  overlay.onkeydown = (e) => e.stopPropagation();
  if (current) get("[data-back]").onclick = close;
  get("[data-fly]").onclick = () => {
    try {
      localStorage.setItem("buccaneer-area", area);
    } catch {}
    if (fresh && area === "moray") forgetWorld();
    plan.target = plan.target && briefed();
    close();
    onSelect(area, plan);
  };
  paint();
  overlay.showModal();
}
