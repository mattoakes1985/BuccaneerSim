import { MOUNT_STYLE, POWDER_COAT, PSI_TILT, TOP_MOUNTS, TOP_Z, mountY, tiltAt } from "./shroud";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { Scene } from "@babylonjs/core/scene";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { SUN_TOWARD } from "./sun";
import type { FlightState } from "./simulation";

/** Panel plane (model frame): dials face the pilot, towards +z. */
const PANEL_Z = -5.81;
const DEG = Math.PI / 180;

interface Hand { length: number; width: number; colour: Color3; tail?: number; angle: (s: FlightState) => number }
interface Dial {
  x: number; y: number; radius: number;
  /** Mounting plane, when not the panel (instruments standing on the shroud). */
  z?: number;
  /** Turn about the aircraft axis (radians, anticlockwise to the pilot), so a top-mounted dial follows the curve. */
  tilt?: number;
  /** Turn the face toward the pilot (radians about the model's vertical and lateral axes). */
  yaw?: number; pitch?: number;
  /** Draws the face on a 512 px canvas whose centre is (256, 256). */
  face: (g: CanvasRenderingContext2D) => void;
  hands: Hand[];
  /** A card that turns behind the glass instead of hands, in degrees. */
  card?: (s: FlightState) => number;
  /** A picture that scrolls and rolls (artificial horizon): window height as a fraction of the picture, and the drive. */
  window?: number;
  drive?: (face: Mesh, texture: DynamicTexture, s: FlightState) => void;
  /** Fixed marks painted over a moving face (aircraft symbol, lubber line). */
  overlay?: (g: CanvasRenderingContext2D) => void;
}

const ticks = (g: CanvasRenderingContext2D, count: number, majorEvery: number, from: number, sweep: number, label?: (n: number) => string): void => {
  g.strokeStyle = "#f2f2ee"; g.fillStyle = "#f2f2ee"; g.textAlign = "center"; g.textBaseline = "middle";
  for (let n = 0; n <= count; n += 1) {
    const a = (from + sweep * n / count) * DEG, major = n % majorEvery === 0;
    g.lineWidth = major ? 7 : 3.5;
    g.beginPath();
    g.moveTo(256 + Math.sin(a) * 232, 256 - Math.cos(a) * 232);
    g.lineTo(256 + Math.sin(a) * (major ? 196 : 212), 256 - Math.cos(a) * (major ? 196 : 212));
    g.stroke();
    if (major && label) {
      g.font = "bold 44px Arial";
      g.fillText(label(n), 256 + Math.sin(a) * 158, 256 - Math.cos(a) * 158);
    }
  }
};

/** Years of use: yellowed lacquer, grime at the rim, fine scratches, specks and the odd smear over the printed face. */
const age = (g: CanvasRenderingContext2D, seed: number, height = 512): void => {
  let n = seed * 9301 + 49297; const rnd = (): number => (n = (n * 16807) % 2147483647) / 2147483647;
  const tone = g.createRadialGradient(256, height / 2, 80, 256, height / 2, 300);
  tone.addColorStop(0, "rgba(120,95,40,0.10)"); tone.addColorStop(1, "rgba(30,20,8,0.45)");
  g.fillStyle = tone; g.fillRect(0, 0, 512, height);
  for (let i = 0; i < 700; i += 1) { g.fillStyle = `rgba(${150 + rnd() * 80},${140 + rnd() * 70},${110 + rnd() * 60},${0.05 + rnd() * 0.18})`; g.fillRect(rnd() * 512, rnd() * height, 1 + rnd() * 2, 1 + rnd() * 2); }
  g.lineCap = "round";
  for (let i = 0; i < 14; i += 1) {
    g.strokeStyle = `rgba(210,205,190,${0.06 + rnd() * 0.14})`; g.lineWidth = 1 + rnd() * 1.5;
    const x = rnd() * 512, y = rnd() * height, a = rnd() * Math.PI, l = 20 + rnd() * 90;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  for (let i = 0; i < 5; i += 1) {
    const x = rnd() * 512, y = rnd() * height, r = 25 + rnd() * 60, blot = g.createRadialGradient(x, y, 0, x, y, r);
    blot.addColorStop(0, "rgba(20,14,8,0.22)"); blot.addColorStop(1, "rgba(20,14,8,0)");
    g.fillStyle = blot; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
};

const base = (g: CanvasRenderingContext2D): void => {
  g.fillStyle = "#0d0e0f"; g.fillRect(0, 0, 512, 512);
  const shade = g.createRadialGradient(256, 256, 120, 256, 256, 256);
  shade.addColorStop(0, "rgba(255,255,255,0.03)"); shade.addColorStop(1, "rgba(0,0,0,0.35)");
  g.fillStyle = shade; g.fillRect(0, 0, 512, 512);
};

interface Gauge {
  x: number; y: number; radius: number;
  title: string; max: number; step: number; minorPerStep: number;
  /** Pointer sweep in degrees clockwise from 12 o'clock: start and end. */
  from: number; to: number;
  label: (v: number) => string;
  value: (s: FlightState) => number;
  /** Optional second, slower pointer. */
  slow?: { max: number; value: (s: FlightState) => number };
  /** Whole-turn gauges (altimeter, clock) read the pointer as fractions of a turn. */
  turn?: boolean;
}

const gaugeFace = (gauge: Gauge) => (g: CanvasRenderingContext2D): void => {
  base(g);
  const steps = gauge.max / gauge.step, count = steps * gauge.minorPerStep;
  ticks(g, count, gauge.minorPerStep, gauge.from, gauge.to - gauge.from, n => gauge.label(n / gauge.minorPerStep * gauge.step));
  g.fillStyle = "#f2f2ee"; g.textAlign = "center"; g.font = "bold 30px Arial";
  g.fillText(gauge.title, 256, 340);
};

const hand = (colour: Color3, length: number, width: number, tail: number, angle: (s: FlightState) => number): Hand => ({ length, width, colour, tail, angle });
const WHITE = new Color3(0.95, 0.95, 0.9), ORANGE = new Color3(1, 0.55, 0.1);
const ratio = (gauge: Gauge) => (s: FlightState): number => gauge.from + (gauge.to - gauge.from) * Math.min(1, Math.max(0, gauge.value(s) / gauge.max));
const rpm = (x: number, y: number, key: "engineSpool", title: string): Gauge =>
  ({ x, y, radius: 0.021, title, max: 100, step: 10, minorPerStep: 2, from: 20, to: 340, label: v => String(v / 10), value: s => s[key] * 100 });
const jpt = (x: number, y: number): Gauge =>
  ({ x, y, radius: 0.021, title: "JPT", max: 800, step: 100, minorPerStep: 2, from: 20, to: 340, label: v => String(v / 100), value: s => 300 + 450 * s.engineSpool });

const GAUGES: Gauge[] = [
  { x: TOP_MOUNTS.asi.x, y: mountY(TOP_MOUNTS.asi), radius: TOP_MOUNTS.asi.r, title: "KNOTS", max: 800, step: 100, minorPerStep: 5, from: 15, to: 345, label: v => String(v / 100), value: s => s.indicatedAirspeedKnots },
  { x: -0.21, y: 0.764, radius: 0.027, title: "ALT", max: 10, step: 1, minorPerStep: 5, from: 0, to: 360, label: v => String(v % 10), value: s => s.altitudeMeters * 3.28084 / 100, turn: true },
  { x: -0.21, y: 0.713, radius: 0.025, title: "VSI", max: 60, step: 10, minorPerStep: 2, from: -150, to: 150, label: v => String(v / 10 - 3 < 0 ? 3 - v / 10 : v / 10 - 3), value: s => 30 + s.verticalSpeedMps * 196.85 / 100 },
  jpt(0.177, 0.745), jpt(0.238, 0.745),
  rpm(0.181, 0.793, "engineSpool", "RPM"), rpm(0.238, 0.793, "engineSpool", "RPM"),
  rpm(0.177, 0.69, "engineSpool", "RPM"), rpm(0.238, 0.69, "engineSpool", "RPM"),
  { x: 0.238, y: 0.86, radius: 0.021, title: "FUEL", max: 100, step: 20, minorPerStep: 2, from: 20, to: 340, label: v => String(v / 10), value: () => 35 },
];

const DIALS: Dial[] = GAUGES.map(gauge => {
  const angle = ratio(gauge);
  const hands: Hand[] = [];
  if (gauge.turn) {
    hands.push(hand(WHITE, 0.9, 12, 0.2, s => gauge.value(s) * 36));
    hands.push(hand(WHITE, 0.55, 22, 0, s => gauge.value(s) * 3.6));
  } else hands.push(hand(WHITE, 0.88, 12, 0.18, angle));
  return { x: gauge.x, y: gauge.y, radius: gauge.radius, face: gaugeFace(gauge), hands };
});

DIALS.push(
  { // Clock.
    x: -0.14, y: 0.925, radius: 0.032,
    face: g => { base(g); ticks(g, 60, 5, 0, 360, n => String(n === 0 ? 12 : n / 5)); },
    hands: [
      hand(WHITE, 0.5, 20, 0, () => { const d = new Date(); return ((d.getHours() % 12) + d.getMinutes() / 60) * 30; }),
      hand(WHITE, 0.82, 12, 0, () => { const d = new Date(); return (d.getMinutes() + d.getSeconds() / 60) * 6; }),
      hand(ORANGE, 0.9, 5, 0.15, () => new Date().getSeconds() * 6),
    ],
  },
  { // Standby compass: a card behind a fixed lubber line.
    x: 0.208, y: 0.918, radius: 0.03,
    face: g => { base(g); ticks(g, 72, 6, 0, 360, n => { const d = n * 5; return d % 90 === 0 ? "NESW"[d / 90 % 4] : String(d / 10); }); },
    hands: [hand(ORANGE, 0.3, 14, 0, () => 0)], card: s => s.headingRadians / DEG,
  },
);

const horizonFace = (g: CanvasRenderingContext2D): void => {
  // 512 x 1024 covering -90 to +90 degrees of pitch: sky above the horizon, ground below.
  g.fillStyle = "#aab6c0"; g.fillRect(0, 0, 512, 512);
  g.fillStyle = "#16171a"; g.fillRect(0, 512, 512, 512);
  g.strokeStyle = "#f2f2ee"; g.fillStyle = "#f2f2ee"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = "bold 22px Arial";
  for (let deg = -80; deg <= 80; deg += 5) {
    const y = 512 - deg * 1024 / 180, major = deg % 10 === 0;
    g.lineWidth = deg === 0 ? 6 : 3;
    const half = deg === 0 ? 256 : major ? 70 : 34;
    g.beginPath(); g.moveTo(256 - half, y); g.lineTo(256 + half, y); g.stroke();
    if (major && deg !== 0) { g.fillText(String(Math.abs(deg)), 256 - 100, y); g.fillText(String(Math.abs(deg)), 256 + 100, y); }
  }
};
const aircraftSymbol = (g: CanvasRenderingContext2D): void => {
  const shade = g.createRadialGradient(256, 256, 190, 256, 256, 256);
  shade.addColorStop(0, "rgba(0,0,0,0)"); shade.addColorStop(1, "rgba(0,0,0,0.45)");
  g.fillStyle = shade; g.fillRect(0, 0, 512, 512);
  g.strokeStyle = "#ff9a1e"; g.lineWidth = 12; g.lineCap = "round";
  g.beginPath(); g.moveTo(110, 256); g.lineTo(215, 256); g.moveTo(297, 256); g.lineTo(402, 256); g.moveTo(215, 256); g.lineTo(256, 290); g.lineTo(297, 256); g.stroke();
};
/** Turn and slip indicator: a miniature aeroplane that banks with the rate of turn, over an inclinometer. */
const turnIndicator = (x: number, y: number, radius: number): Dial => ({
  x, y, radius,
  face: g => {
    base(g);
    g.strokeStyle = "#f2f2ee"; g.fillStyle = "#f2f2ee"; g.lineWidth = 8; g.lineCap = "round"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = "bold 40px Arial";
    for (const side of [-1, 1]) {
      g.beginPath(); g.moveTo(256 + side * 150, 256 + 10); g.lineTo(256 + side * 215, 256 - 4); g.stroke();
      g.beginPath(); g.moveTo(256 + side * 130, 256 - 70); g.lineTo(256 + side * 190, 256 - 108); g.stroke();
      g.fillText(side < 0 ? "L" : "R", 256 + side * 175, 256 + 56);
    }
    g.fillStyle = "#e8e6dc"; g.font = "bold 28px Arial"; g.fillText("2 MIN TURN", 256, 150);
    g.fillStyle = "#050607"; g.strokeStyle = "#f2f2ee"; g.lineWidth = 6;
    g.beginPath(); g.roundRect(146, 380, 220, 52, 26); g.fill(); g.stroke();
    g.fillStyle = "#cfcfc8"; g.beginPath(); g.arc(256, 406, 20, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "#f2f2ee"; g.lineWidth = 5; g.beginPath(); g.moveTo(236, 380); g.lineTo(236, 432); g.moveTo(276, 380); g.lineTo(276, 432); g.stroke();
  },
  hands: [hand(ORANGE, 0.78, 22, 0.78, s => 90 + Math.max(-35, Math.min(35, s.angularVelocityBody.z * 57.3 / 3 * 20)))],
});
const horizon = (x: number, y: number, radius: number): Dial => ({
  x, y, radius, hands: [], window: 0.4, face: horizonFace, overlay: aircraftSymbol,
  drive: (face, texture, s) => {
    texture.vOffset = 0.5 + s.pitchRadians / Math.PI - 0.2;
    face.rotation.z = -s.rollRadians;
  },
});
const compassCard = (x: number, y: number, radius: number): Dial => ({
  x, y, radius, hands: [], card: s => -s.headingRadians / DEG,
  face: g => { base(g); ticks(g, 72, 6, 0, 360, n => { const d = n * 5; return d % 90 === 0 ? "NESW"[d / 90 % 4] : String(d / 10); }); },
  overlay: g => {
    g.fillStyle = "#ff9a1e"; g.beginPath(); g.moveTo(256, 30); g.lineTo(240, 6); g.lineTo(272, 6); g.fill();
    g.strokeStyle = "#ff9a1e"; g.lineWidth = 12; g.lineCap = "round";
    g.beginPath(); g.moveTo(256, 190); g.lineTo(256, 330); g.moveTo(206, 256); g.lineTo(306, 256); g.moveTo(236, 330); g.lineTo(276, 330); g.stroke();
  },
});
DIALS.splice(DIALS.findIndex(d => d.card), 1);
DIALS.push(horizon(-0.093, 0.735, 0.036), turnIndicator(0.105, 0.85, 0.028), compassCard(0.06, 0.735, 0.044));
for (const m of [TOP_MOUNTS.psiLeft, TOP_MOUNTS.psiRight]) {
  const x = m.x, y = mountY(m);
  const g: Gauge = { x, y, radius: m.r, title: "P.S.I.", max: 120, step: 20, minorPerStep: 4, from: 25, to: 335, label: v => String(v), value: s => 20 + 70 * s.engineSpool };
  DIALS.push({ x, y, z: TOP_Z, radius: g.radius, face: gaugeFace(g), hands: [hand(WHITE, 0.88, 12, 0.18, ratio(g))] });
}

// Standing on the top of the coaming, right of the pressure gauges: the timer and the radar altimeter.
DIALS.push(
  { z: TOP_Z, x: TOP_MOUNTS.timer.x, y: mountY(TOP_MOUNTS.timer), radius: TOP_MOUNTS.timer.r, face: g => { base(g); ticks(g, 60, 5, 0, 360, n => String(n === 0 ? 60 : n)); g.strokeStyle = "#f2f2ee"; g.lineWidth = 5; g.beginPath(); g.moveTo(206, 256); g.lineTo(306, 256); g.moveTo(256, 206); g.lineTo(256, 306); g.stroke(); },
    hands: [hand(WHITE, 0.85, 10, 0.15, s => (s.simulationTime % 60) * 6), hand(ORANGE, 0.45, 14, 0, s => (s.simulationTime / 60 % 30) * 12)] },
  // The small green line-of-sight dial beside the radar altimeter: black face, green lower arc, a white datum bar.
  { z: TOP_Z, x: TOP_MOUNTS.los.x, y: mountY(TOP_MOUNTS.los), radius: TOP_MOUNTS.los.r, face: g => {
      base(g); g.strokeStyle = "#2ee86a"; g.lineWidth = 34; g.beginPath(); g.arc(256, 256, 190, 0.18 * Math.PI, 0.82 * Math.PI); g.stroke();
      g.strokeStyle = "#f2f2ee"; g.lineWidth = 6; g.beginPath(); for (const a of [-0.25, -0.1, 0.1, 0.25]) { g.moveTo(256 + Math.sin(a * Math.PI) * 150, 256 - Math.cos(a * Math.PI) * 150); g.lineTo(256 + Math.sin(a * Math.PI) * 190, 256 - Math.cos(a * Math.PI) * 190); } g.stroke();
      g.lineWidth = 10; g.beginPath(); g.moveTo(130, 262); g.lineTo(382, 262); g.stroke(); },
    hands: [hand(WHITE, 0.7, 8, 0.1, s => 90 + Math.max(-20, Math.min(20, s.rollRadians * 40)))] },
  { z: TOP_Z, x: TOP_MOUNTS.radar.x, y: mountY(TOP_MOUNTS.radar), radius: TOP_MOUNTS.radar.r, face: g => { base(g); ticks(g, 50, 10, 20, 320, n => String(n / 10)); g.fillStyle = "#f2f2ee"; g.textAlign = "center"; g.font = "bold 26px Arial"; g.fillText("RADAR", 256, 330); g.fillText("ALTITUDE", 256, 362); },
    hands: [hand(WHITE, 0.88, 12, 0.15, s => 20 + 320 * Math.min(1, Math.max(0, s.heightAboveGroundMeters * 3.28084 / 5000)))] },
);

DIALS.find(d => d.x === TOP_MOUNTS.asi.x)!.z = TOP_Z;
for (const d of DIALS) {
  if (d.z !== TOP_Z) continue;
  const key = (Object.keys(TOP_MOUNTS) as Array<keyof typeof TOP_MOUNTS>).find(k => TOP_MOUNTS[k].x === d.x)!;
  const style = key === "psiLeft" || key === "psiRight" ? MOUNT_STYLE.psi : key === "los" ? MOUNT_STYLE.radar : MOUNT_STYLE[key];
  d.tilt = (style === MOUNT_STYLE.psi ? PSI_TILT : tiltAt(d.x)) + style.tilt;
  d.y += style.lift; d.yaw = style.yaw; d.pitch = style.pitch;
}

/** Builds raised 3D instruments over the panel's photographic dials and returns the per-frame update. */
export function buildDials(scene: Scene, parent: TransformNode): { meshes: Mesh[]; update: (s: FlightState) => void } {
  const meshes: Mesh[] = [];
  const glints: Array<{ mesh: Mesh; x: number; y: number }> = [];
  const updaters: Array<(s: FlightState) => void> = [];
  const housing = new PBRMaterial("dial-housing", scene);
  housing.backFaceCulling = false; housing.albedoColor = new Color3(POWDER_COAT.r, POWDER_COAT.g, POWDER_COAT.b); housing.metallic = POWDER_COAT.metallic; housing.roughness = POWDER_COAT.roughness;
  const glassMat = new PBRMaterial("dial-glass-3d", scene);
  glassMat.backFaceCulling = false; glassMat.albedoColor = new Color3(0.85, 0.92, 1); glassMat.metallic = 0; glassMat.roughness = 0.03; glassMat.alpha = 0.08;
  // Contact shadow: a soft dark halo around each can, where the bezel meets the panel and light cannot reach.
  const halo = new DynamicTexture("dial-contact", { width: 128, height: 128 }, scene, true);
  { const c = halo.getContext() as unknown as CanvasRenderingContext2D; const gr = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(0.62, "rgba(0,0,0,0)"); gr.addColorStop(0.675, "rgba(0,0,0,0.72)"); gr.addColorStop(0.85, "rgba(0,0,0,0.25)"); gr.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = gr; c.fillRect(0, 0, 128, 128); halo.hasAlpha = true; halo.update(); }
  const haloMat = new StandardMaterial("dial-contact-mat", scene);
  haloMat.diffuseTexture = halo; haloMat.useAlphaFromDiffuseTexture = true; haloMat.emissiveColor = Color3.Black(); haloMat.specularColor = Color3.Black(); haloMat.disableLighting = true; haloMat.backFaceCulling = false;
  // Glass sheen: a soft streak and a bright patch, as light catches the curved crystal.
  const sheen = new DynamicTexture("dial-sheen", { width: 256, height: 256 }, scene, true);
  { const c = sheen.getContext() as unknown as CanvasRenderingContext2D;
    c.clearRect(0, 0, 256, 256); c.save(); c.beginPath(); c.arc(128, 128, 126, 0, Math.PI * 2); c.clip();
    const streak = c.createLinearGradient(40, 20, 150, 150); streak.addColorStop(0, "rgba(255,255,255,0)"); streak.addColorStop(0.45, "rgba(255,255,255,0.28)"); streak.addColorStop(0.62, "rgba(255,255,255,0.05)"); streak.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = streak; c.fillRect(0, 0, 256, 256);
    const patch = c.createRadialGradient(80, 70, 0, 80, 70, 70); patch.addColorStop(0, "rgba(255,255,255,0.4)"); patch.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = patch; c.fillRect(0, 0, 256, 256);
    const rim = c.createRadialGradient(128, 128, 100, 128, 128, 128); rim.addColorStop(0, "rgba(0,0,0,0)"); rim.addColorStop(1, "rgba(0,0,0,0.5)"); c.fillStyle = rim; c.fillRect(0, 0, 256, 256); c.restore();
    sheen.hasAlpha = true; sheen.update(); }
  const sheenMat = new StandardMaterial("dial-sheen-mat", scene);
  sheenMat.diffuseTexture = sheen; sheenMat.useAlphaFromDiffuseTexture = true; sheenMat.emissiveColor = new Color3(1, 1, 1); sheenMat.emissiveTexture = sheen; sheenMat.specularColor = Color3.Black(); sheenMat.disableLighting = true; sheenMat.backFaceCulling = false;
  for (const [index, dial] of DIALS.entries()) {
    const root = new Mesh(`dial-root-${index}`, scene);
    root.parent = parent; root.position.set(dial.x, dial.y, dial.z ?? PANEL_Z); root.rotation.set(dial.pitch ?? 0, dial.yaw ?? 0, dial.tilt ?? 0); meshes.push(root);
    const at = (m: Mesh, z: number): Mesh => { m.parent = root; m.position.set(0, 0, z); meshes.push(m); return m; };
    // A short can behind the glass, so the face is recessed rather than printed flat.
    const shadowDisc = MeshBuilder.CreateDisc(`dial-contact-${index}`, { radius: dial.radius * 1.6, tessellation: 40 }, scene);
    shadowDisc.rotation.y = Math.PI; shadowDisc.material = haloMat; at(shadowDisc, -0.0012);
    const can = MeshBuilder.CreateCylinder(`dial-can-${index}`, { diameter: dial.radius * 2.04, height: 0.006, tessellation: 40 }, scene);
    can.rotation.x = Math.PI / 2; can.material = housing; at(can, -0.0025);
    const texture = new DynamicTexture(`dial-face-${index}`, { width: 512, height: dial.window ? 1024 : 512 }, scene, true);
    dial.face(texture.getContext() as unknown as CanvasRenderingContext2D);
    age(texture.getContext() as unknown as CanvasRenderingContext2D, index + 3, dial.window ? 1024 : 512);
    texture.update();
    texture.uScale = -1; texture.uOffset = 1;
    if (!dial.window) { texture.vScale = -1; texture.vOffset = 1; } // the face was upside down: 0 at the bottom, text reversed
    if (dial.window) texture.vScale = dial.window;
    if (dial.drive) texture.hasAlpha = false;
    const faceMat = new StandardMaterial(`dial-face-mat-${index}`, scene);
    faceMat.diffuseTexture = texture; faceMat.emissiveTexture = texture; faceMat.emissiveColor = new Color3(0.55, 0.55, 0.55);
    faceMat.specularColor = Color3.Black(); faceMat.backFaceCulling = false;
    const face = MeshBuilder.CreateDisc(`dial-face-disc-${index}`, { radius: dial.radius * 0.96, tessellation: 48 }, scene);
    face.rotation.y = Math.PI; face.material = faceMat; at(face, 0.003);
    if (dial.drive) updaters.push(s => (dial.drive as NonNullable<Dial["drive"]>)(face, texture, s));
    if (dial.overlay) {
      const lay = new DynamicTexture(`dial-overlay-${index}`, { width: 512, height: 512 }, scene, true);
      dial.overlay(lay.getContext() as unknown as CanvasRenderingContext2D); lay.hasAlpha = true; lay.update();
      lay.uScale = -1; lay.uOffset = 1;
      const lm = new StandardMaterial(`dial-overlay-mat-${index}`, scene);
      lm.diffuseTexture = lay; lm.emissiveTexture = lay; lm.emissiveColor = new Color3(0.8, 0.8, 0.8); lm.useAlphaFromDiffuseTexture = true; lm.specularColor = Color3.Black(); lm.backFaceCulling = false;
      const over = MeshBuilder.CreateDisc(`dial-overlay-disc-${index}`, { radius: dial.radius * 0.96, tessellation: 48 }, scene);
      over.rotation.y = Math.PI; over.material = lm; at(over, 0.0042);
    }
    if (dial.card) updaters.push(s => { face.rotation.z = (dial.card as (s: FlightState) => number)(s) * DEG; });
    dial.hands.forEach((hand, n) => {
      const pivot = new Mesh(`dial-hand-pivot-${index}-${n}`, scene);
      pivot.parent = root; pivot.position.set(0, 0, 0.0045 + n * 0.0004); meshes.push(pivot);
      const length = dial.radius * hand.length, tail = dial.radius * (hand.tail ?? 0);
      const bar = MeshBuilder.CreateBox(`dial-hand-${index}-${n}`, { width: hand.width / 512 * dial.radius * 2, height: length + tail, depth: 0.0008 }, scene);
      bar.parent = pivot; bar.position.y = (length - tail) / 2; meshes.push(bar);
      const m = new StandardMaterial(`dial-hand-mat-${index}-${n}`, scene);
      m.diffuseColor = hand.colour; m.emissiveColor = hand.colour.scale(0.5); m.specularColor = Color3.Black(); m.backFaceCulling = false;
      bar.material = m;
      updaters.push(s => { pivot.rotation.z = -hand.angle(s) * DEG; });
    });
    const glass = MeshBuilder.CreateDisc(`dial-glass-disc-${index}`, { radius: dial.radius, tessellation: 40 }, scene);
    glass.rotation.y = Math.PI; glass.material = glassMat; at(glass, 0.0065);
    const gloss = MeshBuilder.CreateDisc(`dial-sheen-disc-${index}`, { radius: dial.radius * 0.98, tessellation: 40 }, scene);
    gloss.rotation.y = Math.PI; gloss.material = sheenMat; at(gloss, 0.0069);
    gloss.visibility = 0.01; glints.push({ mesh: gloss, x: dial.x, y: dial.y });
    const ring = MeshBuilder.CreateTorus(`dial-ring-${index}`, { diameter: dial.radius * 2.05, thickness: 0.004, tessellation: 40 }, scene);
    ring.rotation.x = Math.PI / 2; ring.material = scene.getMaterialByName("cockpit-bezel"); at(ring, 0.0045);
  }
  // The glint is a mirror reflection of the sun in each crystal, so it only shows when the sun, the glass and the pilot's eye line up:
  // it moves as the aircraft changes heading, pitch and roll, and is faint in the crowded cockpit.
  const SUN_TO = new Vector3(...SUN_TOWARD);
  updaters.push(s => {
    const h = s.headingRadians, p = s.pitchRadians, r = s.rollRadians;
    const f = new Vector3(Math.cos(p) * Math.sin(h), Math.sin(p), Math.cos(p) * Math.cos(h));
    const r0 = new Vector3(Math.cos(h), 0, -Math.sin(h)), u0 = new Vector3(-Math.sin(p) * Math.sin(h), Math.cos(p), -Math.sin(p) * Math.cos(h));
    const right = r0.scale(Math.cos(r)).subtract(u0.scale(Math.sin(r))), up = u0.scale(Math.cos(r)).add(r0.scale(Math.sin(r)));
    // The sun in the cockpit's own frame: x right, y up, z aft.
    const sun = new Vector3(Vector3.Dot(SUN_TO, right), Vector3.Dot(SUN_TO, up), -Vector3.Dot(SUN_TO, f));
    const mirrored = new Vector3(-sun.x, -sun.y, sun.z);
    for (const g of glints) {
      const toEye = new Vector3(-0.033 - g.x, 1.16 - g.y, 0.5).normalize();
      const alignment = Math.max(0, Vector3.Dot(mirrored, toEye));
      g.mesh.visibility = Math.min(0.16, 0.008 + 0.6 * Math.max(0, sun.z) * Math.pow(alignment, 28));
    }
  });
  return { meshes, update: s => { for (const u of updaters) u(s); } };
}
