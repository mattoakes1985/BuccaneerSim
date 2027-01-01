/** The navigator's chart on the player's knee: drawn from the terrain data, with a pencilled plot on top. */
import { CHART_CELL, CHART_CELLS, chartCorner, chartRow, GRID_ORIGIN, type Town } from "./navChart";
import { addWaypoint, chartPoints, CONTACT_LIFE, courseText, createNavigation, layOff, NM, passWaypoint, plotContact, removeWaypoint, selectNext, steer, timeText,
  reckoned, type ChartPoint, type ContactCall, type NavigationState, type Place } from "./navigation";
import { createReckoning, FIX_ACCURACY, placeBelow, pressWatch, reckon, takeFix, watchSeconds, type Reckoning, type Stopwatch } from "./deadReckoning";
import type { radarReports } from "./radarPicture";
import type { InputCommand } from "./inputCommands";
import type { FlightState } from "./simulation";
import type { TerrainStore } from "./terrain";
import { ANGLE, carrierPose } from "./carrier";
import { offset, type Airfield, type Runway } from "./airfieldGeometry";
import type { LandingRunway } from "./landing";
import type { Charge } from "./airPatrol";
import { allChoices, ARK_POINT, pointChoices, taskPoint, type Choice, type Task } from "./missionChoices";
import type { Order } from "./orders";
import type { Mark, Stores } from "./stores";
import { isResult, type TaskStatus } from "./taskStatus";
import "./mapPanel.css";

/** Printed pixels per sampled cell, so 15 per kilometre. */
const PRINT = 3;
const MIN_ZOOM = 2.5, MAX_ZOOM = 30, START_ZOOM = 8;
/** Room left round the aircraft and the job when both are fitted on the chart, pixels, and the smallest scale for doing it. */
const FIT_MARGIN = 34, FIT_TOP = 60, FIT_ZOOM = 1.2;
const FEET = 0.3048;
type Rgb = readonly [number, number, number];
const SEA: Rgb = [198, 217, 219], COAST: Rgb = [62, 92, 108], CONTOUR: Rgb = [168, 128, 84];
/** Layer tints by height in feet, after the general look of 1960s and 1970s topographical air charts. Original colours, no scanned artwork. */
const LAYERS: readonly (readonly [number, Rgb])[] = [[0, [229, 232, 205]], [500, [238, 229, 194]], [1000, [230, 211, 163]], [2000, [212, 183, 133]], [3000, [190, 153, 105]]];
const PURPLE = "#6a3a78", INK = "#26313a", PENCIL = "#1f4e8c", RED = "#a32a22", GREEN = "#1f6b34";
const FONT = "'Gill Sans','Gill Sans MT',Optima,system-ui,sans-serif";

/** Prints the chart a few rows at a time, so opening the map never stalls the flight. */
function createPrint(store: TerrainStore) {
  const canvas = document.createElement("canvas"), side = CHART_CELLS * PRINT;
  canvas.width = canvas.height = side;
  const c = canvas.getContext("2d")!, strip = c.createImageData(side, PRINT);
  const wasLayer = new Uint8Array(side), wasWet = new Uint8Array(side);
  let row = 0, above = chartRow(store, 0);
  return {
    canvas,
    get done() { return row >= CHART_CELLS; },
    step(milliseconds: number): void {
      const until = performance.now() + milliseconds;
      while (row < CHART_CELLS && performance.now() < until) {
        const below = chartRow(store, row + 1);
        for (let j = 0; j < PRINT; j++) {
          const v = j / PRINT;
          let layerWest = 0, wetWest = 0;
          for (let x = 0; x < side; x++) {
            const i = Math.floor(x / PRINT), u = x / PRINT - i;
            const mix = (a: ArrayLike<number>, b: ArrayLike<number>) => (a[i] * (1 - u) + a[i + 1] * u) * (1 - v) + (b[i] * (1 - u) + b[i + 1] * u) * v;
            const wet = Number(mix(above.water, below.water) > 0.5), feet = mix(above.height, below.height) / FEET;
            let layer = 0;
            while (layer + 1 < LAYERS.length && feet >= LAYERS[layer + 1][0]) layer++;
            const first = !row && !j, coast = (x > 0 && wet !== wetWest) || (!first && wet !== wasWet[x]);
            const contour = !wet && ((x > 0 && layer !== layerWest) || (!first && layer !== wasLayer[x]));
            const colour = coast ? COAST : wet ? SEA : contour ? CONTOUR : LAYERS[layer][1], at = (j * side + x) * 4;
            strip.data[at] = colour[0]; strip.data[at + 1] = colour[1]; strip.data[at + 2] = colour[2]; strip.data[at + 3] = 255;
            layerWest = wasLayer[x] = layer;
            wetWest = wasWet[x] = wet;
          }
        }
        c.putImageData(strip, 0, row * PRINT);
        above = below;
        row++;
      }
    },
  };
}

export interface MapOptions {
  terrain: TerrainStore;
  /** Sets the pattern of navigation errors. */
  seed: number;
  fields: readonly Airfield[];
  towns: readonly Town[];
  /** Places that may move or change, such as the carrier. */
  places: () => readonly ChartPoint[];
  /** Asks the radar controller for positions, which arrive through `plot`. Left out where there is no radar. */
  askRadar?: () => void;
  /** Runways that can be landed on, and the one in use. */
  runways?: { all: readonly LandingRunway[]; current: () => LandingRunway | undefined };
  /** What the player is doing, and how to give them something else to do. */
  tasks?: { stores: () => Stores; assign: (task: Task) => void; /** What the controller has ordered, and how to say that it will be done. */ order?: () => Order | undefined; charges?: () => readonly Charge[]; accept?: () => void };
}
export type MapPanel = ReturnType<typeof createMapPanel>;

export function createMapPanel({ terrain, seed, fields, towns, places, askRadar, runways, tasks }: MapOptions) {
  const airfields: ChartPoint[] = fields.map(f => ({ id: f.id, name: f.id[0].toUpperCase() + f.id.slice(1), kind: "airfield", north: f.runways[0].centre[1], east: f.runways[0].centre[0] }));
  let nav = createNavigation(), edits = 0, savedEdits = 0;
  const corner = chartCorner(terrain);
  let print: ReturnType<typeof createPrint> | undefined;
  // `own` is the navigator's estimate. The true position is only used to measure what the instruments would.
  let truth: Place | undefined, own: Reckoning = createReckoning({ north: 0, east: 0 }, 0, seed), watch: Stopwatch = {}, parked = false;
  let heading = 0, speed = 0, now = 0, note = "", noteUntil = 0;
  let doing: string | undefined;
  /** The chart keeps the aircraft and the job in view until the player moves it. */
  let fitting = true;
  /** `full` is the whole chart with its tools. Otherwise an open map is a small one to glance at. */
  let zoom = START_ZOOM, centre: Place | undefined, open = false, full = false, pinned = false, tucked = false, toggled: (() => void) | undefined, drawnAt = 0, stale = true, warming = true;

  const button = document.createElement("button");
  button.dataset.map = "";
  button.className = "map-button";
  button.title = "Map and missions (T, N) · next point (E)";
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("aria-controls", "nav-map");
  document.querySelector(".crew-panel [data-nav]")?.after(button);
  const root = document.createElement("section");
  root.id = "nav-map";
  root.hidden = true;
  root.setAttribute("aria-label", "Map");
  root.innerHTML = `<div class="map-tools"><button data-do="out" aria-label="Zoom out" title="Zoom out (Page Down)">−</button><button data-do="in" aria-label="Zoom in" title="Zoom in (Page Up)">+</button>
    <button data-do="centre" title="Centre on aircraft (Home)">CENTRE</button><button data-do="next" title="Next point (E)">NEXT</button>
    <button data-do="mark" title="Waypoint at the middle of the map (Enter)">MARK</button><button data-do="remove" title="Remove this waypoint (Delete)">REMOVE</button>
    ${askRadar ? '<button data-do="radar" title="Ask Moray Radar for positions">RADAR</button>' : ""}<button data-do="close" aria-label="Close map" title="Close (T)">×</button></div>
    <div class="map-tools map-choices" data-choices aria-label="Missions"></div><p class="map-task" hidden></p><canvas></canvas><div class="map-foot"><p class="map-line" role="status"></p><button data-do="onTop" title="Fix position: you are over a charted place (0)">ON TOP</button><button data-do="watch" title="Stopwatch: start, stop, clear (S)"></button></div>`;
  document.body.append(root);
  const canvas = root.querySelector("canvas")!, c = canvas.getContext("2d")!, line = root.querySelector<HTMLElement>(".map-line")!;
  const taskLine = root.querySelector<HTMLElement>(".map-task")!;
  /** The job in hand, and what came of earlier ones by the mark they were about. */
  let task: TaskStatus | undefined;
  const results = new Map<string, TaskStatus>();
  const watchButton = root.querySelector<HTMLButtonElement>("[data-do=watch]")!;
  const remove = root.querySelector<HTMLButtonElement>("[data-do=remove]")!;

  const choiceRow = root.querySelector<HTMLElement>("[data-choices]")!;
  let listing = false, choices: Choice[] = [];
  /** Turning to a contact makes it the navigator's target too, unless the crew is busy with something else. */
  function follow(): void {
    if (!tasks) return;
    const { objective, contact, patrol } = tasks.stores(), id = nav.selected;
    // A patrol is given up by choosing something else to do, not by looking at another mark.
    if (patrol) return;
    if (objective !== "free" && objective !== "contact") return;
    if (id && (objective === "free" || id !== contact) && nav.contacts.some(c => c.id === id)) tasks.assign({ kind: "contact", contact: id });
    else if (!id && objective === "contact") tasks.assign({ kind: "free" });
  }
  function select(id: string | undefined): void { nav.selected = id; listing = false; follow(); }
  function choose(choice: Choice): void {
    listing = false;
    if (choice.point) nav.selected = choice.point;
    if (choice.task) tasks!.assign(choice.task);
    if (choice.ordered) tasks!.accept?.();
    // The choice is made, so the chart gets out of the way.
    if (open && choice.task) setOpen(true);
    stale = true;
  }
  /** Offers what can be done about the mark being steered for, or everything there is to do. */
  function drawChoices(): void {
    if (!tasks) return;
    const situation = { stores: tasks.stores(), order: tasks.order?.(), charges: tasks.charges?.(), runways: runways?.all ?? [], carrier: places().some(p => p.id === ARK_POINT),
      contacts: nav.contacts.filter(c => now - c.time < CONTACT_LIFE).map(c => reckoned(c, now)).map(c => ({ ...c, age: now - c.time, rangeNm: steer(own, speed, c).rangeNm })) };
    const here = nav.selected && !listing ? pointChoices(situation, nav.selected) : [];
    choices = here.length ? here : allChoices(situation);
    const keys = [...(here.length ? ["all"] : []), ...choices.map(choice => choice.key)];
    if (choiceRow.dataset.choices !== keys.join()) {
      choiceRow.dataset.choices = keys.join();
      choiceRow.replaceChildren(...keys.map((key, i) => {
        const pick = document.createElement("button");
        pick.dataset.choice = key;
        pick.title = i < 9 ? `Press ${i + 1}` : "";
        pick.onclick = () => {
          const choice = choices.find(c => c.key === key);
          if (choice) choose(choice); else listing = true;
          pick.blur();
          stale = true;
        };
        return pick;
      }));
    }
    for (const pick of choiceRow.querySelectorAll<HTMLElement>("[data-choice]")) {
      const choice = choices.find(c => c.key === pick.dataset.choice);
      setText(pick, choice?.label ?? "‹ ALL");
      pick.setAttribute("aria-pressed", String(!!choice?.current));
    }
  }

  const points = () => chartPoints(nav, [...airfields, ...places()], now);
  const middle = () => centre ?? own;
  const say = (text: string) => { note = text; noteUntil = performance.now() + 4000; stale = true; };
  const setText = (element: HTMLElement, text: string) => { if (element.textContent !== text) element.textContent = text; };
  const steering = () => {
    const point = points().find(p => p.id === nav.selected);
    return point && { point, ...steer(own, speed, point) };
  };

  function setOpen(value: boolean, whole = false): void {
    if (pinned) value = whole = true;
    if (value && warming) return;
    open = value;
    full = open && whole;
    root.classList.toggle("is-small", !full);
    root.title = full ? "" : "Open the whole map (N)";
    document.body.classList.toggle("map-full", full);
    root.hidden = !open;
    document.body.classList.toggle("has-map", open);
    button.setAttribute("aria-expanded", String(open));
    if (open) { print ??= createPrint(terrain); fitting = true; }
    stale = true;
  }
  /** Everything drawn on the chart that a crew could recognise below them. */
  const landmarks = () => [...airfields, ...places().filter(p => p.kind === "ship"), ...towns.map(t => ({ ...t, id: "town:" + t.name }))];
  function onTop(): void {
    if (parked) { say("On the ground, the position is already known."); return; }
    const place = placeBelow(own, landmarks(), nav.selected);
    if (!place) { say("Nothing charted near enough to fix on."); return; }
    say(`On top ${place.name}. Position moved ${takeFix(own, place, now, "onTop").toFixed(1)} NM.`);
  }
  function mark(at: Place): void { edits++; listing = false; if (!addWaypoint(nav, at)) say("All twelve waypoints are in use."); }
  function pan(x: number, y: number): void {
    fitting = false;
    const from = middle(), limit = CHART_CELLS * CHART_CELL;
    centre = { north: Math.max(corner.north - limit, Math.min(corner.north, from.north + y * 1000 / zoom)),
      east: Math.max(corner.west, Math.min(corner.west + limit, from.east + x * 1000 / zoom)) };
    stale = true;
  }
  /** Zooms about a point on the canvas, measured from its middle, so the ground under a finger stays put. */
  function scale(factor: number, x = 0, y = 0): void {
    const before = zoom;
    fitting = false;
    zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom * factor));
    if (x || y) pan(x * (zoom / before - 1), -y * (zoom / before - 1));
    stale = true;
  }
  function stepOn(): void { selectNext(nav, points()); select(nav.selected); }
  const actions: Record<string, () => void> = {
    in: () => scale(1.4), out: () => scale(1 / 1.4), centre: () => { centre = undefined; fitting = false; }, next: () => stepOn(),
    mark: () => mark(middle()), remove: () => { edits++; if (nav.selected) removeWaypoint(nav, nav.selected); }, close: () => toggled ? toggled() : setOpen(false),
    radar: () => askRadar!(), onTop, watch: () => { watch = pressWatch(watch, now); },
  };
  root.addEventListener("click", event => {
    const pressed = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-do]");
    if (!pressed) return;
    actions[pressed.dataset.do!]();
    pressed.blur();
    stale = true;
  });
  /** In the back seat the navigator picks the chart up or puts it down, and it never closes. */
  const toggle = () => toggled ? toggled() : setOpen(!open);
  const reading = () => full && !tucked;
  button.onclick = toggle;

  const fromMiddle = (event: { clientX: number; clientY: number }) => {
    const box = canvas.getBoundingClientRect();
    return { x: event.clientX - box.left - box.width / 2, y: event.clientY - box.top - box.height / 2 };
  };
  const touches = new Map<number, { x: number; y: number }>();
  let moved = 0;
  canvas.addEventListener("pointerdown", event => {
    event.preventDefault();
    if (!full) return;
    canvas.setPointerCapture(event.pointerId);
    if (!touches.size) moved = 0;
    touches.set(event.pointerId, fromMiddle(event));
    if (touches.size > 1) moved = Infinity;
  });
  canvas.addEventListener("pointermove", event => {
    const from = touches.get(event.pointerId);
    if (!from) return;
    const to = fromMiddle(event), other = [...touches].find(([id]) => id !== event.pointerId)?.[1];
    moved += Math.hypot(to.x - from.x, to.y - from.y);
    // A small wobble during a tap must not shift the chart.
    if (moved < 8) return;
    touches.set(event.pointerId, to);
    if (other) {
      const before = Math.hypot(from.x - other.x, from.y - other.y), after = Math.hypot(to.x - other.x, to.y - other.y);
      scale(after / Math.max(1, before), (to.x + other.x) / 2, (to.y + other.y) / 2);
      pan((from.x - to.x) / 2, (to.y - from.y) / 2);
    } else pan(from.x - to.x, to.y - from.y);
  });
  const lift = (event: PointerEvent, tap: boolean) => {
    if (!touches.delete(event.pointerId) || !tap || moved >= 8) return;
    const { x, y } = fromMiddle(event), at = middle();
    const place = { north: at.north - y * 1000 / zoom, east: at.east + x * 1000 / zoom };
    const near = points().map(p => ({ p, away: Math.hypot(p.north - place.north, p.east - place.east) * zoom / 1000 })).sort((a, b) => a.away - b.away)[0];
    if (near && near.away < 22) select(near.p.id);
    else mark(place);
    stale = true;
  };
  canvas.addEventListener("pointerup", event => lift(event, true));
  canvas.addEventListener("pointercancel", event => lift(event, false));
  // Any tap on the small chart opens the whole one. On the click, so that the same tap can't also leave a mark.
  canvas.addEventListener("click", () => { if (!full) setOpen(true, true); });
  canvas.addEventListener("wheel", event => {
    event.preventDefault();
    const { x, y } = fromMiddle(event);
    scale(Math.exp(-event.deltaY * (event.deltaMode ? 0.05 : 0.0015)), x, y);
  }, { passive: false });

  const arrows: Record<string, [number, number]> = { ArrowUp: [0, 60], ArrowDown: [0, -60], ArrowLeft: [-60, 0], ArrowRight: [60, 0] };
  const keys: Record<string, string> = { PageUp: "in", PageDown: "out", Home: "centre", Enter: "mark", Delete: "remove", Backspace: "remove", Escape: "close" };
  // Ahead of the flight controls, which use the plain arrow keys and must not see the shifted ones.
  window.addEventListener("keydown", event => {
    const target = event.target as HTMLElement;
    if (event.ctrlKey || event.altKey || event.metaKey || document.querySelector(".area-select") || /^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName ?? "")) return;
    const step = event.shiftKey ? arrows[event.code] : undefined;
    if (event.code === "KeyT") { if (!event.repeat) toggle(); }
    else if (event.code === "KeyE") { if (!event.repeat && !warming) { stepOn(); stale = true; } }
    else if (reading() && /^Digit[1-9]$/.test(event.code) && !document.querySelector("#nav-menu:not([hidden])") && choiceRow.children[Number(event.code.slice(-1)) - 1]) {
      if (!event.repeat) (choiceRow.children[Number(event.code.slice(-1)) - 1] as HTMLElement).click();
    }
    else if (event.code === "Digit0" || event.code === "KeyS") { if (!event.repeat && !warming) { actions[event.code === "KeyS" ? "watch" : "onTop"](); stale = true; } }
    else if (reading() && step) pan(...step);
    else if (open && !tucked && (full || /^(Page|Escape)/.test(event.code)) && keys[event.code] && !(event.code === "Enter" && target.tagName === "BUTTON")) { if (!event.repeat || event.code.startsWith("Page")) actions[keys[event.code]](); stale = true; }
    else return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);

  function draw(): void {
    const ratio = Math.min(2, window.devicePixelRatio || 1), width = canvas.clientWidth, height = canvas.clientHeight, margin = full ? FIT_MARGIN : 20, top = full ? FIT_TOP : 24;
    if (!width || !height) return;
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) { canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio); }
    const job = fitting && points().find(p => p.id === (task?.mark && !isResult(task) ? task.mark.id : tasks && taskPoint(tasks.stores())));
    if (job) {
      // The strip over the top of the chart must not hide the job.
      const north = Math.abs(job.north - own.north) / 1000, east = Math.abs(job.east - own.east) / 1000, room = Math.max(40, height - top - margin);
      zoom = Math.max(FIT_ZOOM, Math.min(START_ZOOM, room / Math.max(0.1, north), Math.max(40, width - 2 * margin) / Math.max(0.1, east)));
      centre = { north: (job.north + own.north) / 2 + (top - margin) / 2 * 1000 / zoom, east: (job.east + own.east) / 2 };
    } else if (fitting) centre = undefined;
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.fillStyle = `rgb(${SEA.join(",")})`;
    c.fillRect(0, 0, width, height);
    const at = middle(), metre = zoom / 1000;
    const x = (east: number) => width / 2 + (east - at.east) * metre, y = (north: number) => height / 2 - (north - at.north) * metre;
    const span = CHART_CELLS * CHART_CELL * metre;
    if (print) c.drawImage(print.canvas, x(corner.west), y(corner.north), span, span);

    // Ten-kilometre National Grid lines.
    c.strokeStyle = "#3c5a6a38";
    c.lineWidth = 1;
    c.beginPath();
    const grid = 10_000, first = (value: number, origin: number) => Math.ceil((value + origin) / grid) * grid - origin;
    for (let e = first(at.east - width / 2 / metre, GRID_ORIGIN.east); x(e) < width; e += grid) { c.moveTo(x(e), 0); c.lineTo(x(e), height); }
    for (let n = first(at.north - height / 2 / metre, GRID_ORIGIN.north); y(n) > 0; n += grid) { c.moveTo(0, y(n)); c.lineTo(width, y(n)); }
    c.stroke();

    const label = (text: string, px: number, py: number, colour: string, font: string, align: CanvasTextAlign = "left") => {
      c.font = `${font} ${FONT}`;
      c.textAlign = align;
      c.textBaseline = "middle";
      c.lineWidth = 3;
      c.lineJoin = "round";
      c.strokeStyle = "#f3f1e2d0";
      c.strokeText(text, px, py);
      c.fillStyle = colour;
      c.fillText(text, px, py);
    };
    const ring = (px: number, py: number, radius: number) => { c.beginPath(); c.arc(px, py, radius, 0, Math.PI * 2); c.stroke(); };
    for (const t of towns) {
      if (!t.major && (zoom < 7 || !full)) continue;
      c.fillStyle = INK;
      c.fillRect(x(t.east) - 2, y(t.north) - 2, 4, 4);
      label(t.name, x(t.east) + 6, y(t.north) + 1, INK, t.major ? "600 12px" : "11px");
    }
    for (const f of fields) {
      const [e, n] = f.runways[0].centre;
      c.strokeStyle = PURPLE;
      c.lineWidth = 2;
      ring(x(e), y(n), 9);
      for (const r of f.runways) {
        const half = Math.max(6, r.length / 2 * metre), px = x(r.centre[0]), py = y(r.centre[1]), dx = Math.sin(r.heading) * half, dy = Math.cos(r.heading) * half;
        c.beginPath(); c.moveTo(px - dx, py + dy); c.lineTo(px + dx, py - dy); c.stroke();
      }
    }

    // The deck moves, so its way in is drawn from where the ship is now.
    const ship = tasks?.stores().objective === "ark" ? carrierPose(now) : undefined;
    const final: Pick<Runway, "centre" | "heading" | "length" | "numbers"> | undefined = ship ? { centre: [ship.east, ship.north], heading: ship.heading - ANGLE, length: 0, numbers: ["ARK", ""] } : runways?.current()?.runway;
    if (final) {
      // The way in: five miles of centreline out from the threshold.
      const [e, n] = offset(final.centre, final.heading, -final.length / 2), [oe, on] = offset(final.centre, final.heading, -final.length / 2 - 5 * NM);
      c.strokeStyle = PURPLE;
      c.lineWidth = 2;
      c.setLineDash([10, 4]);
      c.beginPath(); c.moveTo(x(oe), y(on)); c.lineTo(x(e), y(n)); c.stroke();
      c.setLineDash([]);
      label(final.numbers[0], x(oe), y(on), PURPLE, "700 13px", "center");
    }

    const all = points();
    const route = nav.waypoints;
    c.strokeStyle = PENCIL;
    c.lineWidth = 1.5;
    c.setLineDash([]);
    c.beginPath();
    route.forEach((w, i) => i ? c.lineTo(x(w.east), y(w.north)) : c.moveTo(x(w.east), y(w.north)));
    c.stroke();
    const goal = doing === nav.selected ? undefined : all.find(p => p.id === doing);
    if (goal) {
      c.strokeStyle = RED;
      c.lineWidth = 2;
      ring(x(goal.east), y(goal.north), 14);
      c.strokeStyle = PENCIL;
      c.lineWidth = 1.5;
    }
    const target = all.find(p => p.id === nav.selected);
    if (target) {
      c.setLineDash([7, 5]);
      c.beginPath(); c.moveTo(x(own.east), y(own.north)); c.lineTo(x(target.east), y(target.north)); c.stroke();
      c.setLineDash([]);
      c.lineWidth = 2;
      ring(x(target.east), y(target.north), 14);
    }
    for (const p of all) {
      const px = x(p.east), py = y(p.north);
      if (px < -80 || py < -30 || px > width + 80 || py > height + 30) continue;
      if (p.kind === "airfield") label(p.name.toUpperCase(), px, py + 18, PURPLE, "700 11px", "center");
      if (p.kind === "ship" || p.kind === "target") {
        const colour = p.kind === "ship" ? PENCIL : RED;
        c.fillStyle = colour;
        c.beginPath(); c.moveTo(px - 8, py - 2); c.lineTo(px + 8, py - 2); c.lineTo(px + 5, py + 4); c.lineTo(px - 5, py + 4); c.closePath(); c.fill();
        c.fillRect(px - 1, py - 7, 4, 5);
        label(p.name, px + 12, py, colour, "600 11px");
      }
      if (p.kind === "waypoint") {
        c.strokeStyle = PENCIL;
        c.lineWidth = 2;
        c.beginPath(); c.moveTo(px, py - 7); c.lineTo(px + 6, py + 5); c.lineTo(px - 6, py + 5); c.closePath(); c.stroke();
        label(p.name, px + 10, py - 6, PENCIL, "700 14px");
      }
      if (p.kind === "contact") {
        const contact = nav.contacts.find(o => o.id === p.id)!, minutes = Math.floor((now - contact.time) / 60), colour = contact.friendly ? PENCIL : RED;
        c.globalAlpha = Math.max(0.45, 1 - minutes / 20);
        c.strokeStyle = colour;
        c.lineWidth = 2;
        c.beginPath(); c.moveTo(px - 5, py - 5); c.lineTo(px + 5, py + 5); c.moveTo(px + 5, py - 5); c.lineTo(px - 5, py + 5); c.stroke();
        label(p.name, px + 9, py - 6, colour, "600 11px");
        label(`${minutes ? `${minutes} min ago` : "just now"}${contact.surface ? "" : contact.altitudeFt ? ` · ${contact.altitudeFt} ft` : ""}`, px + 9, py + 7, colour, "10px");
        c.globalAlpha = 1;
      }
    }

    // Where the job is, how close it needs us, and a tick where one has been finished.
    const ringed = task && !isResult(task) ? task.mark : undefined;
    for (const [id, mark, colour, tick] of [...[...results].map(([id, { mark, state }]) => [id, mark!, state === "done" ? GREEN : INK, state === "done"] as const),
      ...(ringed ? [[ringed.id, ringed, task!.state === "counting" ? GREEN : RED, false] as const] : [])]) {
      const p = all.find(point => point.id === id);
      if (!p) continue;
      const px = x(p.east), py = y(p.north), radius = Math.max(18, (mark.rangeNm ?? 0) * NM * metre);
      if (!results.has(id)) {
        c.strokeStyle = colour;
        c.lineWidth = 2;
        c.setLineDash([6, 4]);
        ring(px, py, radius);
        c.setLineDash([]);
      }
      // Under the mark, clear of its name and age, and never off the edge of the chart.
      c.font = `700 12px ${FONT}`;
      const text = (tick ? "✓ " : "") + mark.label, half = c.measureText(text).width / 2 + 6;
      label(text, Math.max(half, Math.min(width - half, px)), py + 26, colour, "700 12px", "center");
    }

    // The last fix, and the circle the navigator would expect to be inside.
    c.strokeStyle = c.fillStyle = INK;
    c.lineWidth = 1;
    if (Math.hypot(own.fix.north - own.north, own.fix.east - own.east) * metre > 20) { ring(x(own.fix.east), y(own.fix.north), 5); c.fillRect(x(own.fix.east) - 1, y(own.fix.north) - 1, 2, 2); }
    if (own.doubt * metre > 12) { c.setLineDash([3, 4]); ring(x(own.east), y(own.north), own.doubt * metre); c.setLineDash([]); }

    // The aircraft, with a line two minutes long at its present speed.
    c.save();
    c.translate(x(own.east), y(own.north));
    c.rotate(heading);
    c.strokeStyle = c.fillStyle = INK;
    c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(0, -10); c.lineTo(0, -10 - speed * 120 * metre); c.stroke();
    c.beginPath(); c.moveTo(0, -11); c.lineTo(3, -3); c.lineTo(11, 2); c.lineTo(11, 5); c.lineTo(3, 3); c.lineTo(2, 8); c.lineTo(5, 11); c.lineTo(-5, 11); c.lineTo(-2, 8);
    c.lineTo(-3, 3); c.lineTo(-11, 5); c.lineTo(-11, 2); c.lineTo(-3, -3); c.closePath();
    c.lineWidth = 3; c.strokeStyle = "#f3f1e2"; c.stroke(); c.fill();
    c.restore();

    if (centre) {
      c.strokeStyle = INK;
      c.lineWidth = 1;
      c.beginPath(); c.moveTo(width / 2 - 12, height / 2); c.lineTo(width / 2 - 4, height / 2); c.moveTo(width / 2 + 4, height / 2); c.lineTo(width / 2 + 12, height / 2);
      c.moveTo(width / 2, height / 2 - 12); c.lineTo(width / 2, height / 2 - 4); c.moveTo(width / 2, height / 2 + 4); c.lineTo(width / 2, height / 2 + 12); c.stroke();
    }
    const miles = [1, 2, 5, 10, 20].find(n => n * NM * metre > 45) ?? 20, bar = miles * NM * metre;
    c.fillStyle = INK;
    c.fillRect(12, height - 14, bar, 3);
    label(`${miles} NM`, 12, height - 24, INK, "600 11px");
  }

  const describe = (s: NonNullable<ReturnType<typeof steering>>) => `${courseText(s.bearing)} · ${s.rangeNm.toFixed(1)} NM${s.seconds === undefined ? "" : ` · ${timeText(s.seconds)}`}`;
  setText(button, "MAP ▾");

  return {
    /** Adds what was just heard to the plot. */
    plot(calls: readonly ContactCall[]): void { for (const call of calls) plotContact(nav, call, own, now); stale = true; },
    /** Rubs a contact out. */
    rub(id: string): void { nav.contacts = nav.contacts.filter(c => c.id !== id); results.delete(id); if (nav.selected === id) nav.selected = undefined; stale = true; },
    rubAll(which: (id: string) => boolean): void { for (const { id } of nav.contacts.filter(c => which(c.id))) this.rub(id); },
    close(): void { if (open) setOpen(false); },
    /** In the navigator's seat the whole chart is always drawn, on the knee. `away` while it is not held up to read; `toggle` picks it up or puts it down. */
    pin(value: boolean, away = false, toggle?: () => void): void { tucked = value && away; toggled = value ? toggle : undefined; if (value === pinned) return; pinned = value; setOpen(value, value); },
    /** What is drawn on it. */
    picture: canvas,
    /** Marks what the aircraft's own radar shows, laid off from where the navigator thinks we are, and steers for it. A mark already there is moved. Returns its letter. */
    lay(bearing: number, rangeNm: number): string | undefined {
      const at = layOff(own, bearing, rangeNm), near = nav.waypoints.find(w => Math.hypot(w.north - at.north, w.east - at.east) < 1.5 * NM);
      const point = near ? Object.assign(near, at) : addWaypoint(nav, at);
      if (point) { nav.selected = point.id; edits++; listing = false; stale = true; }
      return point?.id;
    },
    /** The way to the point being steered for, from where the navigator thinks we are. */
    steering(): { name: string; bearing: number; rangeNm: number; seconds?: number } | undefined { const s = steering(); return s && { name: s.point.name, bearing: s.bearing, rangeNm: s.rangeNm, seconds: s.seconds }; },
    /** How the job in hand stands. Its mark is ringed on the chart, and a finished one is ticked until there is something new to do there. */
    task(status: TaskStatus | undefined): void {
      if (status === task) return;
      if (status?.state !== task?.state || status?.todo !== task?.todo) stale = true;
      task = status;
      if (status?.mark) { if (isResult(status)) results.set(status.mark.id, status); else results.delete(status.mark.id); }
    },
    /** What Moray Radar said when asked. Its position for us comes first, because the rest is laid off from it. */
    radar(report: ReturnType<typeof radarReports> | undefined): void {
      if (!report) return;
      const { own: seen, contacts } = report;
      if (seen && own.doubt > FIX_ACCURACY.radar) takeFix(own, layOff(seen.from!, seen.bearing, seen.rangeNm), now, "radar");
      for (const call of contacts) plotContact(nav, call, own, now);
      say(seen ? `Moray Radar has you ${courseText(seen.bearing)}, ${seen.rangeNm} NM from Lossiemouth.` : "Moray Radar cannot see you. Contacts plotted.");
    },
    /** Opens the map at one of its marks, or at everything there is to do. Asked for the whole list twice, it closes again. */
    show(point?: string): void {
      if (!point && open && listing) { setOpen(false); return; }
      if (point) nav.selected = point;
      listing = !point;
      setOpen(true, true);
    },
    /** Where the plot has the contact the crew is after, or else the point being steered for. */
    fix(): Mark | undefined {
      const stores = tasks?.stores(), id = stores && ["contact", "target"].includes(stores.objective) ? taskPoint(stores) : nav.selected, point = points().find(p => p.id === id);
      if (!point) return undefined;
      const { bearing, rangeNm } = steer(own, speed, point), contact = nav.contacts.find(c => c.id === id);
      return { name: point.kind === "waypoint" ? "Waypoint " + point.name : point.name, bearing: bearing * Math.PI / 180, nm: rangeNm, ...(contact ? { age: now - contact.time } : {}) };
    },
    /** Controller buttons. True when the map used the press. */
    command(command: InputCommand): boolean {
      if (command === "map") setOpen(!open);
      else if (command === "nextPoint") { if (!warming) stepOn(); }
      else if (command === "onTop" || command === "stopwatch") { if (!warming) actions[command === "onTop" ? "onTop" : "watch"](); }
      else if (command === "view" && full) actions.mark();
      else return false;
      return stale = true;
    },
    /** Moves the chart with a controller's look stick while it is open. True when it did. */
    look(stick: { yaw: number; pitch: number } | undefined, seconds: number): boolean {
      if (!full) return false;
      if (stick) pan(stick.yaw * 400 * seconds, stick.pitch * 400 * seconds);
      return true;
    },
    /** The chart as a saved world keeps it. */
    save(): NavigationState { savedEdits = edits; return nav; },
    /** The route has changed since it was last saved, perhaps while paused. */
    get edited() { return edits !== savedEdits; },
    /** A new flight takes the world's chart. Without one the route stays, but the old sightings go. */
    reset(saved?: NavigationState, time = 0): void { now = time; doing = task = undefined; results.clear(); listing = false; fitting = true; if (saved) nav = saved; else nav.contacts = []; savedEdits = edits; centre = undefined; truth = undefined; watch = {}; stale = true; },
    update(state: FlightState, loading: boolean): void {
      warming = loading;
      if (pinned && !open) setOpen(true);
      const at = { north: state.positionNed.x, east: state.positionNed.y }, time = state.simulationTime;
      parked = state.onGround && Math.hypot(state.velocityNed.x, state.velocityNed.y) < 25;
      if (!truth) own = createReckoning(at, time, seed + time);
      else if (parked) takeFix(own, at, time, "ground");
      else if (at.north !== truth.north || at.east !== truth.east) reckon(own, at.north - truth.north, at.east - truth.east, time);
      truth = at;
      heading = state.headingRadians;
      speed = Math.hypot(state.velocityNed.x, state.velocityNed.y);
      now = state.simulationTime;
      if (open && print && !print.done) { print.step(6); stale = true; }
      const wall = performance.now();
      if (!stale && wall - drawnAt < 200) return;
      drawnAt = wall;
      stale = false;
      // A task given anywhere, such as over the radio, is what the map steers for next.
      const point = tasks && taskPoint(tasks.stores());
      if (point !== doing) { doing = point; if (point) nav.selected = point; }
      passWaypoint(nav, own);
      const s = steering();
      const running = watchSeconds(watch, now);
      setText(button, `${running === undefined ? "" : `◷ ${timeText(running)} · `}${s && s.point.id !== doing ? `${s.point.name.toUpperCase()} ${describe(s)}` : open ? "MAP ▴" : "MAP ▾"}`);
      if (!open) return;
      if (!full) { draw(); return; }
      setText(watchButton, `◷ ${timeText(running ?? 0)}`);
      drawChoices();
      taskLine.hidden = !task;
      taskLine.dataset.state = task?.state ?? "";
      setText(taskLine, task ? `${task.state === "done" ? "✓ " : ""}${task.todo}${task.next ? ` · ${task.next}` : ""}` : "");
      remove.disabled = !nav.waypoints.some(w => w.id === nav.selected);
      setText(line, wall < noteUntil ? note : s ? `${s.point.name}: steer ${describe(s)}${s.seconds === undefined ? "" : " to go"}` : "Choose a mission above, or tap a mark to steer for it. Tap empty map for a waypoint.");
      draw();
    },
  };
}
