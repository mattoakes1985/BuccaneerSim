/**
 * The Buccaneer's back seat. The chart, the radar and the stopwatch are in front of the player, and the pilot flies what he is told.
 * He does not take off or land: the player goes back to the front seat for that.
 */
import { canUseCruisePilot, hasPilotInput } from "./aiPilot";
import { carrierPose } from "./carrier";
import { CRUISER_TARGET, FLEET, HULK, RANGE_TARGET, shipMotion } from "./fleet";
import type { MapPanel } from "./mapPanel";
import { lineText } from "./navSpeech";
import { courseText } from "./navigation";
import type { Reply } from "./navRadio";
import { attackCourse, createOrderedPilot, HEIGHTS_FT, isLow, ordersFrom, SPEEDS_KT, stepOf, turnTo, type OrderedPilot, type PilotOrders } from "./orderedPilot";
import { createPilotCalls } from "./pilotCalls";
import type { FlightControls, FlightState } from "./simulation";
import { byPlot, canRelease, releaseStores, type Stores, type StrikeGuide } from "./stores";
import { createSurfaceRadar, echoAt, SWEEP_ANGLE, type RadarShip, type SeaEcho } from "./surfaceRadar";
import "./navigatorSeat.css";

const DEG = 180 / Math.PI, FT = 0.3048;
/** Two bombs on a pass, a little apart, except where one is asked for. */
const DROP_SPACING = 0.2;
type Ground = (north: number, east: number) => number;

/** Everything afloat that the radar could find. `clock` is the time the ordinary shipping sails by. */
export function shipsAfloat(stores: Stores, time: number, clock: number): RadarShip[] {
  const ark = carrierPose(time);
  return [
    { id: "ark-royal", north: ark.north, east: ark.east, height: 45 },
    ...[...stores.ships, ...stores.others.filter(s => s.id === CRUISER_TARGET || s.id === HULK)].filter(s => !isFinite(s.sunkAt))
      .map(s => ({ id: s.id, north: s.motion.north, east: s.motion.east, height: s.id === CRUISER_TARGET ? 35 : 20 })),
    ...FLEET.filter(f => !stores.ships.some(s => s.id === f.id)).map(f => { const { north, east } = shipMotion(f, clock); return { id: f.id, north, east, height: f.kind === "trawler" ? 8 : 15 }; }),
  ];
}

export function createNavigatorSeat({ map, ground, coarse, changed, speak, airbrake }: {
  map: () => MapPanel | undefined;
  /** What bombs fall on, and the ground as the radar and the pilot know it, which must not depend on loaded scenery. */
  ground: Ground; coarse: Ground;
  /** Told when the player changes seat. */
  changed: (inBack: boolean) => void;
  /** Says something to the player over the intercom. */
  speak: (reply: Reply) => void;
  airbrake: (out: boolean) => void;
}) {
  let active = false, out = false, handing = false;
  let flight: FlightState | undefined, stores: Stores | undefined, held = true;
  let orders: PilotOrders = { heading: 0, heightFt: 1000, knots: 420 }, fly: OrderedPilot | undefined;
  let course: "heading" | "chart" | "attack" = "heading";
  let extending = false, asked = false, inSight: string | undefined, cleared = false, dropped = 0, droppedAt = -Infinity;
  const calls = createPilotCalls();
  let radar = createSurfaceRadar(coarse), drawnAt = 0, note = "", noteUntil = 0, landingSaid = false;

  const root = document.createElement("section");
  root.id = "nav-seat";
  root.hidden = true;
  root.setAttribute("aria-label", "Navigator's seat");
  root.innerHTML = `<div class="ns-radar"><canvas role="img" aria-label="Radar. Tap an echo to mark it on the chart"></canvas><button data-range title="Radar range"></button></div>
    <div class="ns-orders"><p class="ns-pilot" role="status"></p>
      <div><button data-turn="-30" aria-label="Left 30 degrees">◀ 30</button><button data-turn="-10" aria-label="Left 10 degrees" title="←">◀ 10</button><button data-turn="10" aria-label="Right 10 degrees" title="→">10 ▶</button><button data-turn="30" aria-label="Right 30 degrees">30 ▶</button></div>
      <div><button data-chart></button><button data-attack title="Attack the target in level passes">ATTACK</button></div>
      <div class="ns-step"><button data-height="-1" aria-label="Lower" title="↓">−</button><output data-o="height"></output><button data-height="1" aria-label="Higher" title="↑">+</button></div>
      <div class="ns-step"><button data-speed="-1" aria-label="Slower">−</button><output data-o="speed"></output><button data-speed="1" aria-label="Faster">+</button></div>
      <div><button data-drop title="Space">CLEAR TO DROP</button><button data-front title="/">FRONT SEAT</button></div></div>`;
  document.body.append(root);
  const get = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const canvas = get<HTMLCanvasElement>("canvas"), c = canvas.getContext("2d")!, pilotLine = get(".ns-pilot");
  const chartButton = get<HTMLButtonElement>("[data-chart]"), attackButton = get<HTMLButtonElement>("[data-attack]"), dropButton = get<HTMLButtonElement>("[data-drop]"), rangeButton = get("[data-range]");
  const text = (element: HTMLElement, value: string) => { if (element.textContent !== value) element.textContent = value; };
  const say = (words: string) => { note = words; noteUntil = performance.now() + 5000; };

  const canAttack = () => !!stores?.striker && stores.objective === "target";
  function steady(): void { course = "heading"; extending = cleared = false; if (flight) orders.heading = flight.headingRadians; }
  function turn(degrees: number): void {
    // Another press adds to the turn already ordered. After following the chart or attacking it starts from the nose.
    const from = course === "heading" ? orders.heading : flight!.headingRadians;
    course = "heading";
    extending = cleared = false;
    orders.heading = Math.round((from * DEG + degrees) / 5) * 5 / DEG;
  }
  const change = { height: (by: 1 | -1) => { orders.heightFt = stepOf(HEIGHTS_FT, orders.heightFt, by); }, speed: (by: 1 | -1) => { orders.knots = stepOf(SPEEDS_KT, orders.knots, by); } };
  const toggleDrop = () => { if (course === "attack") cleared = !cleared; else { say("ORDER AN ATTACK FIRST"); return; } calls.say(cleared ? "pilotCleared" : "pilotHold", true); };

  function show(): void {
    root.hidden = !active || out;
    document.body.classList.toggle("is-navigator", active);
    document.body.classList.toggle("is-looking-out", active && out);
    map()?.pin(active);
  }
  const ready = (state: FlightState) => !state.lost && state.fuelKg > 0 && canUseCruisePilot(state);
  /** `keep` leaves the pilot flying until the player touches the controls. */
  function leave(keep = true): void {
    if (!active) return;
    active = out = false;
    handing = keep;
    if (flight?.airbrake && !flight.onGround) airbrake(false);
    if (keep) speak({ keys: ["pilotYours"], caption: "Pilot: " + lineText("pilotYours") });
    steady();
    show();
    changed(false);
  }
  function take(): boolean {
    if (active || !flight || !stores?.striker || !ready(flight)) return active;
    active = true;
    out = handing = false;
    orders = ordersFrom(flight);
    course = "heading";
    extending = cleared = false;
    inSight = undefined;
    fly = createOrderedPilot(orders, coarse);
    landingSaid = false;
    calls.reset(orders);
    calls.say("pilotTake");
    show();
    changed(true);
    return true;
  }

  root.addEventListener("click", event => {
    const pressed = (event.target as HTMLElement).closest("button");
    if (!pressed || held) return;
    const { turn: by, height, speed } = pressed.dataset;
    if (by) turn(Number(by));
    else if (height) change.height(Number(height) as 1 | -1);
    else if (speed) change.speed(Number(speed) as 1 | -1);
    else if (pressed === chartButton) course === "chart" ? steady() : (cleared = extending = false, course = "chart", calls.say("pilotChart", true));
    else if (pressed === attackButton) course === "attack" ? (steady(), calls.say("pilotBreakOff", true)) : (extending = cleared = asked = false, dropped = 0, course = "attack", calls.say("pilotAttack", true));
    else if (pressed === dropButton) toggleDrop();
    else if (pressed === rangeButton) radar.nextRange();
    else leave();
    pressed.blur();
    drawnAt = 0;
  });
  window.addEventListener("keydown", event => {
    if (!active || held || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey || /^(INPUT|SELECT|TEXTAREA)$/.test((event.target as HTMLElement).tagName ?? "")) return;
    const { code } = event;
    if (code === "ArrowLeft" || code === "ArrowRight") turn(code === "ArrowLeft" ? -10 : 10);
    else if (code === "ArrowUp" || code === "ArrowDown") change.height(code === "ArrowUp" ? 1 : -1);
    else if (/^(Equal|NumpadAdd|Minus|NumpadSubtract)$/.test(code)) change.speed(/Equal|Add/.test(code) ? 1 : -1);
    else return;
    event.preventDefault();
    drawnAt = 0;
  });

  /** The radar's place for an echo: the nose is up, and the aircraft is at the foot. */
  function layout() {
    const width = canvas.clientWidth, height = canvas.clientHeight, radius = Math.max(10, Math.min(height - 26, (width / 2 - 6) / Math.sin(SWEEP_ANGLE)));
    const x = width / 2, y = (height + radius) / 2 + 2;
    return { width, height, radius, x, y, at: (azimuth: number, share: number) => ({ x: x + Math.sin(azimuth) * share * radius, y: y - Math.cos(azimuth) * share * radius }) };
  }
  const placeOf = (rangeNm: number) => { const { at } = layout(); return (e: SeaEcho) => at(e.azimuth, e.rangeNm / rangeNm); };
  canvas.addEventListener("click", event => {
    if (held || !flight) return;
    const box = canvas.getBoundingClientRect(), { echoes, rangeNm } = radar.view();
    const echo = echoAt(echoes, placeOf(rangeNm), event.clientX - box.left, event.clientY - box.top, 24);
    if (!echo) { say("NO ECHO THERE"); return; }
    const name = map()?.lay((flight.headingRadians + echo.azimuth) * DEG, echo.rangeNm);
    say(name ? `ECHO IS NOW POINT ${name} ON THE CHART` : "ALL TWELVE WAYPOINTS ARE IN USE");
    drawnAt = 0;
  });
  function draw(): void {
    const { width, height, radius, x, y, at } = layout(), ratio = Math.min(2, window.devicePixelRatio || 1);
    if (width < 40 || height < 40) return;
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) { canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio); }
    const { land, echoes, sweep, rangeNm } = radar.view(), up = -Math.PI / 2;
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.fillStyle = "#120c04";
    c.fillRect(0, 0, width, height);
    c.fillStyle = "#a8641f";
    const each = 2 * SWEEP_ANGLE / land.length;
    land.forEach((cells, column) => {
      const from = up - SWEEP_ANGLE + column * each - 0.004, to = from + each + 0.008;
      for (let i = 0; i < cells.length; i++) if (cells[i]) {
        const first = i;
        while (i + 1 < cells.length && cells[i + 1]) i++;
        c.beginPath(); c.arc(x, y, radius * (i + 1) / cells.length, from, to); c.arc(x, y, radius * first / cells.length, to, from, true); c.fill();
      }
    });
    c.strokeStyle = "#e9ac5955";
    c.lineWidth = 1;
    for (const share of [0.5, 1]) { c.beginPath(); c.arc(x, y, radius * share, up - SWEEP_ANGLE, up + SWEEP_ANGLE); c.stroke(); }
    for (const side of [-1, 0, 1]) { const end = at(side * SWEEP_ANGLE, 1); c.beginPath(); c.moveTo(x, y); c.lineTo(end.x, end.y); c.stroke(); }
    const beam = at(sweep * SWEEP_ANGLE, 1);
    c.strokeStyle = "#ffc873";
    c.beginPath(); c.moveTo(x, y); c.lineTo(beam.x, beam.y); c.stroke();
    c.strokeStyle = "#ffe9b8";
    c.lineCap = "round";
    for (const e of echoes) {
      // A short arc, as wide as the beam: longer for something large.
      const half = e.large ? 0.04 : 0.024;
      c.lineWidth = e.large ? 6 : 4;
      c.beginPath(); c.arc(x, y, Math.max(3, radius * e.rangeNm / rangeNm), up + e.azimuth - half, up + e.azimuth + half); c.stroke();
    }
    c.lineCap = "butt";
    c.fillStyle = "#ffc873";
    c.font = "600 11px system-ui, sans-serif";
    c.textAlign = "center";
    const middle = at(0, 0.5);
    c.fillText(String(rangeNm / 2), middle.x + 10, middle.y - 4);
    text(rangeButton, `${rangeNm} NM`);
  }

  function steerFor(state: FlightState, stores: Stores, guide: StrikeGuide | null): void {
    if (course === "chart") {
      const point = map()?.steering();
      if (point) orders.heading = point.bearing / DEG;
      else { steady(); calls.say("pilotNothing", true); }
      return;
    }
    if (course !== "attack") return;
    if (!canAttack() || !guide || guide.complete) { steady(); say(guide?.complete ? "ATTACK OVER" : "NO TARGET"); return; }
    if (!byPlot(stores, state) && inSight !== stores.selected) { inSight = stores.selected; calls.say("pilotSight"); }
    // Until the crew see her, he goes where the chart has her. Once seen, he keeps her in sight through the turns.
    if (inSight !== stores.selected) { if (stores.mark) orders.heading = stores.mark.bearing; return; }
    const was = extending;
    ({ heading: orders.heading, extending } = attackCourse(guide, state, orders.heading, extending));
    if (extending && !was) { dropped = 0; asked = false; calls.say("pilotRound"); }
    // He asks once on each run, in time for an answer.
    if (!extending && !cleared && !asked && guide.along > 0 && guide.range < 5500) { asked = true; calls.say("pilotAsk"); }
    const most = stores.ripple || stores.simulated || stores.selected === RANGE_TARGET ? 1 : 2, now = state.simulationTime;
    if (!cleared || extending || !guide.onTarget || dropped >= most || now - droppedAt < DROP_SPACING || !(stores.simulated || canRelease(stores, state))) return;
    const before = stores.remaining + stores.drops.length;
    releaseStores(stores, state, ground);
    if (stores.remaining + stores.drops.length !== before) { dropped++; droppedAt = now; if (dropped === most) calls.say("pilotGone"); }
  }

  const feet = (value: number) => (Math.round(value / 10) * 10).toLocaleString("en-GB");
  /** What he is doing now, with what was ordered beside what she is doing until the two agree. */
  function pilotSays(state: FlightState): string {
    const off = turnTo(state.headingRadians, orders.heading) * DEG, on = courseText((orders.heading * DEG % 360 + 360) % 360);
    const low = isLow(orders.heightFt), height = (low ? state.heightAboveGroundMeters : state.altitudeMeters) / FT, gap = fly!.aim.height - state.altitudeMeters, fast = state.airspeedKnots - orders.knots;
    const doing = performance.now() < noteUntil ? note
      : course === "attack" ? inSight !== stores!.selected ? `GOING TO THE TARGET ${on}` : extending ? "GOING ROUND AGAIN" : cleared ? "RUNNING IN · WILL DROP" : "RUNNING IN · NOT CLEARED TO DROP"
      : Math.abs(off) > 3 ? `TURNING ${off < 0 ? "LEFT" : "RIGHT"} ${on}` : `STEADY ${on}`;
    const heightNow = fly!.aim.held && Math.abs(gap) < 25 ? `HIGH GROUND · HOLDING ${feet(height)} FT` : Math.abs(gap) > 25 ? `${gap > 0 ? "CLIMBING" : "DESCENDING"} · ${feet(height)} FT` : `${feet(height)} FT${low ? " ABOVE GROUND" : ""}`;
    return `${doing}\n${heightNow} · ${Math.abs(fast) > 8 ? fast > 0 ? "SLOWING · " : "SPEEDING UP · " : ""}${Math.round(state.airspeedKnots)} KT`;
  }

  return {
    get active() { return active; },
    get lookingOut() { return out; },
    /** Whether the player may go to the back now. */
    ready: (state: FlightState) => ready(state),
    take, leave, toggleDrop,
    lookOut(): void { out = !out; show(); },
    /** The pilot's hands, while the player is in the back or has not yet taken hold in the front. */
    get pilot() { return active || handing ? fly : undefined; },
    get handing() { return handing; },
    /** The front seat's controls: any touch of them ends the handover. */
    felt(controls: FlightControls): void { if (handing && hasPilotInput(controls)) handing = false; },
    takeHold(): void { handing = false; },
    reset(): void { leave(false); handing = false; radar = createSurfaceRadar(coarse); flight = undefined; },
    update(state: FlightState, now: Stores, guide: StrikeGuide | null, clock: number, seconds: number, holding: boolean): void {
      flight = state;
      stores = now;
      held = holding;
      if (state.lost || state.onGround || state.fuelKg <= 0) { leave(false); handing = false; }
      if (!active) return;
      if (!holding) {
        steerFor(state, now, guide);
        if (fly && fly.aim.brake !== state.airbrake) airbrake(fly.aim.brake);
        const landing = ["ark", "lossiemouth"].includes(now.objective);
        if (landing && !landingSaid) calls.say("pilotLanding");
        landingSaid = landing;
        const reply = fly && calls.update(orders, fly.aim, state, course !== "heading", seconds);
        if (reply) speak(reply);
        radar.step({ north: state.positionNed.x, east: state.positionNed.y, altitude: state.altitudeMeters, heading: state.headingRadians }, shipsAfloat(now, state.simulationTime, clock), seconds);
      }
      const wall = performance.now();
      if (out || wall - drawnAt < 100) return;
      drawnAt = wall;
      const point = map()?.steering();
      text(chartButton, point ? `STEER TO ${point.name.toUpperCase()}` : "STEER TO…");
      chartButton.disabled = !point;
      attackButton.disabled = !canAttack();
      dropButton.disabled = course !== "attack";
      text(dropButton, cleared ? "CLEARED · HOLD" : "CLEAR TO DROP");
      for (const [b, on] of [[chartButton, course === "chart"], [attackButton, course === "attack"], [dropButton, cleared]] as const) b.setAttribute("aria-pressed", String(on));
      text(get("[data-o=height]"), `${orders.heightFt.toLocaleString("en-GB")} FT`);
      text(get("[data-o=speed]"), `${orders.knots} KT`);
      text(pilotLine, pilotSays(state));
      draw();
    },
  };
}
export type NavigatorSeat = ReturnType<typeof createNavigatorSeat>;
