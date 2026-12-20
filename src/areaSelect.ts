import { objectives, starts, type Plan } from "./missions";
import "./areaSelect.css";
import { REGION_LIST } from "./regions";
type Area = "moray" | "glens";

export const needsAreaChoice = () => {
  const params = new URLSearchParams(location.search);
  return !params.has("region") && !params.has("base") && !params.has("bench");
};

// Local grid, 10 px/km, origin near the runway midpoint. Draw the coast from
// the same overview used in flight. No additional map tiles or web services.
async function terrain(canvas: HTMLCanvasElement, area: Area) {
  const response = await fetch(area === "moray" ? "/terrain/overview.bin" : "/terrain-glens/overview.bin");
  if (!response.ok || !canvas.isConnected) return;
  const samples = new Int16Array(await response.arrayBuffer());
  if (canvas.dataset.area !== area) return;
  const side = Math.round(Math.sqrt(samples.length));
  const c = canvas.getContext("2d")!;
  c.clearRect(0, 0, 440, 360);
  const { manifest } = REGION_LIST.find((r) => r.id === area)!;
  const glens = area === "glens",
    size = glens ? 440 / side : (manifest.cellMetres * manifest.chunkCells * manifest.chunksPerSide) / (side - 1) / 100;
  for (let x = 0; x < 440; x += size)
    for (let y = 0; y < 360; y += size) {
      const col = glens ? Math.floor(x / size) : Math.round((x - 220 - manifest.westMetres / 100) / size);
      const row = glens ? side - 1 - Math.floor(y / size) : Math.round((269 - y - manifest.southMetres / 100) / size);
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
  const plan: Plan = current ?? { start: "airborne", objective: "target" };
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
          <g class="moray-plot">
            <text x="28" y="141" class="sea-name">MORAY FIRTH</text>
            <path stroke="#86aeba" opacity=".42" fill="none" stroke-dasharray="3 5" d="M230 39a120 120 0 0 1 210 -79"/>
            <path d="M210 279l20 -20m-15 9l18 3M75 333l22 -7" stroke="#deebea" stroke-width="3"/>
            <text x="61" y="315">Kinloss</text><text x="236" y="291">Lossiemouth</text>
            <path d="M226 51V28L230 22L234 28V51Z" fill="#deebea"/>
            <text x="247" y="43">HMS Ark Royal</text>
            <text x="147" y="211">Target ship</text><path d="M222 224l4 -4h12v7h-12z" fill="#eca763"/>
            <path class="leg" stroke="#efb267" stroke-width="2" stroke-dasharray="6 6" fill="none"/>
            <circle class="goal" r="12" fill="none" stroke="#efb267" stroke-width="2"/>
            <path class="jet" fill="#dbf474" stroke="#203538" stroke-width="1.2" d="M0 -16L3 -4L14 4V7L3 4L2 10L6 14H-6L-2 10L-3 4L-14 7V4L-3 -4Z"/>
          </g>
          <g fill="#bfd3d3" transform="translate(25 27)"><path d="M0 4l5 16 -5 -4 -5 4Z"/><text text-anchor="middle">N</text></g>
        </svg>
        <span>Contains OS data © Crown copyright and database right 2026</span>
      </div>
      <div class="choices">
        <section><h3>Start point</h3><div data-list="start"></div></section>
        <section><h3>Objective</h3><div data-list="objective"></div></section>
      </div>
      <div class="glens-info"><h2>Highland glens</h2><p>Free flight over the lochs and valleys of Perthshire and the Trossachs. Begin in flight with no airfield.</p></div>
    </div>
    <footer><span>${current ? "<button data-back>Cancel</button>" : "Change objective in flight with <b>N</b> or the objective menu."}</span><button data-fly>Fly Moray &nbsp; →</button></footer>`;
  document.body.append(overlay);
  const get = <T extends HTMLElement = HTMLElement>(s: string) => overlay.querySelector<T>(s)!;
  const canvas = get<HTMLCanvasElement>("canvas");
  function paint() {
    overlay.classList.toggle("glens", area === "glens");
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
    const [x, y, angle] = {
      airborne: [280, 224, -90],
      deck: [230, 39, 0],
      approach: [232, 55, -8],
      runway: [211, 278, 45],
      "lossie-final": [190, 299, 45],
    }[plan.start];
    const goal = { ark: [230, 39], lossiemouth: [220, 269], target: [230, 224], free: null }[plan.objective];
    get(".jet").setAttribute("transform", `translate(${x} ${y})rotate(${angle})`);
    get(".goal").setAttribute("transform", goal ? `translate(${goal.join(" ")})` : "scale(0)");
    get(".leg").setAttribute("d", goal ? `M${x} ${y}L${goal.join(" ")}` : "");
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
    close();
    onSelect(area, plan);
  };
  paint();
  overlay.showModal();
}
