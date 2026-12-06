/**
 * Buccaneer S.2 pilot's cockpit, built in code from photographs and the instrument fit listed in
 * Pilot's Notes (AP 101B / 4744B, forward view). Layout and sizes are approximations by eye.
 * Geometry is in metres from the pilot's eye (x right, y up, z forward), drawn after the world.
 */
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import type { Scene } from "@babylonjs/core/scene";
import { FLAP_SETTINGS, type FlightState } from "./simulation";

/** Everything is enlarged about the eye so it stays beyond the near clip plane; the view is unchanged. */
const SCALE = 20;
const PANEL = { width: 1.24, height: 0.54, top: -0.15, z: 0.72, px: 2048, py: 892 };

type Ctx = CanvasRenderingContext2D;
const DEG = 180 / Math.PI;
const clamp = (v: number, low: number, high: number): number => Math.max(low, Math.min(high, v));

function dial(ctx: Ctx, x: number, y: number, r: number, label: string, marks: Array<[number, string]>, ticks: number, start = -135, sweep = 270): void {
  ctx.fillStyle = "#2b3134";
  ctx.beginPath(); ctx.arc(x, y, r + 10, 0, 7); ctx.fill();
  ctx.fillStyle = "#0a0c0d";
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  ctx.strokeStyle = "#d9ded8";
  ctx.lineWidth = Math.max(2, r / 40);
  for (let n = 0; n <= ticks; n += 1) {
    const a = (start + sweep * n / ticks - 90) / DEG;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r * 0.82, y + Math.sin(a) * r * 0.82);
    ctx.lineTo(x + Math.cos(a) * r * 0.94, y + Math.sin(a) * r * 0.94);
    ctx.stroke();
  }
  ctx.fillStyle = "#e7ebe4";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `bold ${Math.round(r * 0.2)}px Arial`;
  for (const [fraction, text] of marks) {
    const a = (start + sweep * fraction - 90) / DEG;
    ctx.fillText(text, x + Math.cos(a) * r * 0.64, y + Math.sin(a) * r * 0.64);
  }
  ctx.font = `${Math.round(r * 0.16)}px Arial`;
  ctx.fillStyle = "#aeb6b0";
  ctx.fillText(label, x, y + r * 0.34);
}

function needle(ctx: Ctx, x: number, y: number, r: number, fraction: number, start = -135, sweep = 270, colour = "#f4f6ee", length = 0.86): void {
  const a = (start + sweep * clamp(fraction, 0, 1) - 90) / DEG;
  ctx.strokeStyle = colour;
  ctx.lineWidth = Math.max(4, r / 18);
  ctx.beginPath();
  ctx.moveTo(x - Math.cos(a) * r * 0.14, y - Math.sin(a) * r * 0.14);
  ctx.lineTo(x + Math.cos(a) * r * length, y + Math.sin(a) * r * length);
  ctx.stroke();
  ctx.fillStyle = "#454c4f";
  ctx.beginPath(); ctx.arc(x, y, r * 0.09, 0, 7); ctx.fill();
}

function plate(ctx: Ctx, x: number, y: number, w: number, h: number, label = ""): void {
  ctx.fillStyle = "#59676d";
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = "#2c3539";
  ctx.lineWidth = 5;
  ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = "#1b2023";
  for (const [dx, dy] of [[14, 14], [w - 14, 14], [14, h - 14], [w - 14, h - 14]]) {
    ctx.beginPath(); ctx.arc(x + dx, y + dy, 6, 0, 7); ctx.fill();
  }
  if (label) {
    ctx.fillStyle = "#e4e8e2";
    ctx.font = "bold 22px Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, x + w / 2, y + 22);
  }
}

function flag(ctx: Ctx, x: number, y: number, on: boolean, text: string, colour = "#3ddc6a"): void {
  ctx.fillStyle = "#111416";
  ctx.fillRect(x - 38, y - 22, 76, 44);
  if (on) { ctx.fillStyle = colour; ctx.fillRect(x - 33, y - 17, 66, 34); }
  ctx.fillStyle = on ? "#07140b" : "#8b948e";
  ctx.font = "bold 20px Arial";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y);
}

// Panel positions, in texture pixels.
const ASI = { x: 735, y: 235, r: 125 };
const ADI = { x: 1030, y: 250, r: 160 };
const ALT = { x: 1325, y: 235, r: 125 };
const RAD = { x: 735, y: 545, r: 112 };
const HDG = { x: 1030, y: 640, r: 165 };
const VSI = { x: 1325, y: 545, r: 112 };

function drawStatic(ctx: Ctx): void {
  ctx.fillStyle = "#3d484d";
  ctx.fillRect(0, 0, PANEL.px, PANEL.py);
  // Wear and grain.
  let seed = 7;
  const random = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let n = 0; n < 2600; n += 1) {
    ctx.fillStyle = random() > 0.5 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.12)";
    ctx.fillRect(random() * PANEL.px, random() * PANEL.py, 2 + random() * 8, 1 + random() * 3);
  }
  plate(ctx, 30, 30, 530, 380, "FLAPS · DROOP · TAILPLANE · BLOW");
  plate(ctx, 30, 430, 530, 430, "UNDERCARRIAGE · AIRBRAKE");
  plate(ctx, 580, 40, 900, 820);
  plate(ctx, 1500, 30, 520, 400, "ENGINES");
  plate(ctx, 1500, 450, 520, 410, "FUEL · WARNINGS");
  dial(ctx, 170, 220, 105, "FLAP / DROOP", [[0, "UP"], [0.25, "15"], [0.5, "30"], [0.75, "45"], [1, "25"]], 4, -90, 180);
  dial(ctx, 420, 220, 105, "TAILPLANE", [[0, "UP"], [1, "DN"]], 4, -90, 180);
  dial(ctx, ASI.x, ASI.y, ASI.r, "KNOTS", [[0, "0"], [1 / 7, "100"], [2 / 7, "200"], [3 / 7, "300"], [4 / 7, "400"], [5 / 7, "500"], [6 / 7, "600"]], 28, 0, 360);
  dial(ctx, ALT.x, ALT.y, ALT.r, "FEET", Array.from({ length: 10 }, (_, i) => [i / 10, String(i)] as [number, string]), 50, 0, 360);
  dial(ctx, RAD.x, RAD.y, RAD.r, "RAD ALT FT", [[0, "0"], [0.2, "100"], [0.4, "200"], [0.6, "500"], [0.8, "1K"], [1, "5K"]], 20);
  dial(ctx, VSI.x, VSI.y, VSI.r, "V/S 1000 FT/MIN", [[0, "6"], [0.25, "2"], [0.5, "0"], [0.75, "2"], [1, "6"]], 12, -225, 270);
  dial(ctx, 1630, 235, 105, "RPM 1 %", [[0, "0"], [0.5, "50"], [1, "100"]], 20);
  dial(ctx, 1890, 235, 105, "RPM 2 %", [[0, "0"], [0.5, "50"], [1, "100"]], 20);
  dial(ctx, 1650, 650, 110, "FUEL 1000 LB", [[0, "0"], [0.5, "8"], [1, "16"]], 16);
}

/** Zero-fuel mass used only for the contents gauge; an estimate. */
const ZERO_FUEL_KG = 14_600;

function drawDynamic(ctx: Ctx, state: FlightState): void {
  const flapFraction = state.flapPosition / (FLAP_SETTINGS.length - 1);
  needle(ctx, 170, 220, 105, flapFraction, -90, 180);
  needle(ctx, 420, 220, 105, flapFraction, -90, 180);
  flag(ctx, 205, 360, state.blow, "BLOW", "#f2c230");
  flag(ctx, 390, 360, state.flapPosition > 0.1, "DROOP", "#f2c230");
  const gearDown = state.gearPosition > 0.98;
  const travelling = state.gearPosition > 0.02 && !gearDown;
  for (const [i, label] of ["L", "NOSE", "R"].entries()) flag(ctx, 180 + i * 115, 540, gearDown || travelling, label, travelling ? "#e0433a" : "#3ddc6a");
  ctx.fillStyle = "#111416"; ctx.fillRect(110, 660, 370, 70);
  ctx.fillStyle = "#e9ede6"; ctx.fillRect(116, 668, 358 * state.airbrakePosition, 54);
  ctx.font = "bold 26px Arial"; ctx.textAlign = "center"; ctx.fillStyle = "#e4e8e2";
  ctx.fillText(`AIRBRAKE ${Math.round(state.airbrakePosition * 100)}%`, 295, 770);

  needle(ctx, ASI.x, ASI.y, ASI.r, state.indicatedAirspeedKnots / 700, 0, 360);
  const mach = state.airspeedKnots * 0.514444 / 340;
  ctx.fillStyle = "#f4f6ee"; ctx.font = "bold 30px Arial"; ctx.textAlign = "center";
  ctx.fillText(`M ${mach.toFixed(2)}`, ASI.x, ASI.y - 40);

  const feet = state.altitudeMeters * 3.28084;
  needle(ctx, ALT.x, ALT.y, ALT.r, (((feet % 1000) + 1000) % 1000) / 1000, 0, 360);
  ctx.fillStyle = "#f4f6ee"; ctx.fillText(String(Math.round(feet / 10) * 10), ALT.x, ALT.y - 40);

  const radar = state.heightAboveGroundMeters * 3.28084;
  const stops = [0, 100, 200, 500, 1000, 5000];
  let segment = 0;
  while (segment < 4 && radar > stops[segment + 1]) segment += 1;
  needle(ctx, RAD.x, RAD.y, RAD.r, (segment + clamp((radar - stops[segment]) / (stops[segment + 1] - stops[segment]), 0, 1)) / 5);

  const climb = state.verticalSpeedMps * 196.85 / 1000;
  needle(ctx, VSI.x, VSI.y, VSI.r, 0.5 + Math.sign(climb) * Math.sqrt(Math.min(6, Math.abs(climb)) / 6) / 2, -225, 270);

  // Attitude director: sky and ground ball.
  const { x, y, r } = ADI;
  ctx.fillStyle = "#2b3134"; ctx.beginPath(); ctx.arc(x, y, r + 14, 0, 7); ctx.fill();
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.clip();
  ctx.translate(x, y);
  ctx.rotate(-state.rollRadians);
  const perDegree = r / 32;
  const offset = state.pitchRadians * DEG * perDegree;
  ctx.fillStyle = "#8fa9bd"; ctx.fillRect(-2 * r, -8 * r + offset, 4 * r, 8 * r);
  ctx.fillStyle = "#17191a"; ctx.fillRect(-2 * r, offset, 4 * r, 8 * r);
  ctx.strokeStyle = "#f4f6ee"; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(-r, offset); ctx.lineTo(r, offset); ctx.stroke();
  ctx.font = "bold 24px Arial"; ctx.textBaseline = "middle";
  for (let p = -80; p <= 80; p += 10) {
    if (!p) continue;
    const at = offset - p * perDegree;
    const half = r * (p % 20 ? 0.2 : 0.34);
    ctx.strokeStyle = ctx.fillStyle = p > 0 ? "#14202a" : "#e9ede6";
    ctx.beginPath(); ctx.moveTo(-half, at); ctx.lineTo(half, at); ctx.stroke();
    ctx.fillText(String(Math.abs(p)), -half - 26, at);
  }
  ctx.restore();
  ctx.strokeStyle = "#ffb02e"; ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(x - r * 0.6, y); ctx.lineTo(x - r * 0.2, y); ctx.lineTo(x, y + r * 0.13); ctx.lineTo(x + r * 0.2, y); ctx.lineTo(x + r * 0.6, y);
  ctx.stroke();
  for (const bank of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) {
    const a = (bank - 90) / DEG;
    ctx.strokeStyle = "#e9ede6"; ctx.lineWidth = bank % 30 ? 3 : 6;
    ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * (r + 2), y + Math.sin(a) * (r + 2)); ctx.lineTo(x + Math.cos(a) * (r + 13), y + Math.sin(a) * (r + 13)); ctx.stroke();
  }
  // Bank pointer: a small triangle riding inside the roll scale.
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-state.rollRadians);
  ctx.fillStyle = "#ffb02e";
  ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(-13, -r + 24); ctx.lineTo(13, -r + 24); ctx.fill();
  ctx.restore();

  // Heading card turns under a fixed lubber line.
  const h = HDG;
  dial(ctx, h.x, h.y, h.r, "", [], 36, 0, 360);
  ctx.save();
  ctx.translate(h.x, h.y);
  ctx.rotate(-state.headingRadians);
  ctx.fillStyle = "#e7ebe4"; ctx.font = "bold 30px Arial"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  for (let d = 0; d < 360; d += 30) {
    ctx.save(); ctx.rotate(d / DEG);
    ctx.fillText(d === 0 ? "N" : d === 90 ? "E" : d === 180 ? "S" : d === 270 ? "W" : String(d / 10), 0, -h.r * 0.66);
    ctx.restore();
  }
  ctx.restore();
  ctx.fillStyle = "#ffb02e";
  ctx.beginPath(); ctx.moveTo(h.x, h.y - h.r + 26); ctx.lineTo(h.x - 14, h.y - h.r); ctx.lineTo(h.x + 14, h.y - h.r); ctx.fill();
  ctx.fillRect(h.x - 4, h.y - 40, 8, 80); ctx.fillRect(h.x - 34, h.y - 6, 68, 10);

  for (const rpmX of [1630, 1890]) needle(ctx, rpmX, 235, 105, state.engineSpool);
  const fuelPounds = Math.max(0, state.massKg - ZERO_FUEL_KG) * 2.20462 / 1000;
  needle(ctx, 1650, 650, 110, fuelPounds / 16);
  flag(ctx, 1880, 560, state.angleOfAttackRadians * DEG > 15, "STALL", "#e0433a");
  flag(ctx, 1880, 630, radar < 100 && !state.onGround, "LOW HT", "#e0433a");
  flag(ctx, 1880, 700, state.gearPosition < 0.5 && state.indicatedAirspeedKnots < 180 && !state.onGround, "U/C", "#e0433a");
  flag(ctx, 1880, 770, fuelPounds < 3, "FUEL", "#f2c230");
}

export interface PilotCockpit {
  root: TransformNode;
  /** The sight's combining glass, whose screen outline clips the sight symbology. */
  glass: Mesh;
  update: (state: FlightState, seconds: number) => void;
}

export function createPilotCockpit(scene: Scene): PilotCockpit {
  const root = new TransformNode("s2-pilot-cockpit", scene);
  root.scaling.setAll(SCALE);

  const material = (name: string, colour: [number, number, number], glow = 0.12): StandardMaterial => {
    const m = new StandardMaterial(`cockpit-${name}`, scene);
    m.diffuseColor = new Color3(...colour);
    m.emissiveColor = new Color3(...colour).scale(glow);
    m.specularColor = new Color3(0.03, 0.03, 0.03);
    m.fogEnabled = false;
    return m;
  };
  const frame = material("frame", [0.17, 0.2, 0.21]);
  const black = material("coaming", [0.035, 0.04, 0.042]);
  const metal = material("metal", [0.27, 0.31, 0.33]);
  const hazard = material("hazard", [0.66, 0.52, 0.05], 0.1);
  const red = material("red", [0.55, 0.07, 0.05], 0.25);
  const white = material("white", [0.75, 0.76, 0.72], 0.2);

  const adopt = <T extends Mesh>(mesh: T, m: StandardMaterial, parent: TransformNode = root): T => {
    mesh.parent = parent;
    mesh.material = m;
    mesh.renderingGroupId = 1; // drawn over the world, so terrain can never poke through
    mesh.isPickable = false;
    mesh.alwaysSelectAsActiveMesh = true;
    return mesh;
  };
  const box = (name: string, w: number, h: number, d: number, x: number, y: number, z: number, m: StandardMaterial, parent?: TransformNode): Mesh => {
    const mesh = adopt(MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene), m, parent);
    mesh.position.set(x, y, z);
    return mesh;
  };
  const tube = (name: string, points: Array<[number, number, number]>, radius: number, m: StandardMaterial): Mesh =>
    adopt(MeshBuilder.CreateTube(name, { path: points.map(p => new Vector3(...p)), radius, tessellation: 10, cap: Mesh.CAP_ALL }, scene), m);

  // Instrument panel with a painted, live face.
  const texture = new DynamicTexture("panel-face", { width: PANEL.px, height: PANEL.py }, scene, true);
  texture.anisotropicFilteringLevel = 8;
  const context = texture.getContext() as unknown as Ctx;
  const background = document.createElement("canvas");
  background.width = PANEL.px;
  background.height = PANEL.py;
  drawStatic(background.getContext("2d")!);
  const face = new StandardMaterial("panel-face-material", scene);
  face.diffuseColor = Color3.Black();
  face.specularColor = Color3.Black();
  face.emissiveTexture = texture;
  face.backFaceCulling = false;
  face.fogEnabled = false;
  const panel = adopt(MeshBuilder.CreatePlane("instrument-panel", { width: PANEL.width, height: PANEL.height }, scene), face);
  panel.position.set(0, PANEL.top - PANEL.height / 2, PANEL.z);
  box("panel-back", PANEL.width + 0.06, PANEL.height, 0.02, 0, PANEL.top - PANEL.height / 2, PANEL.z + 0.02, black);

  // Glareshield, with the coaming-top instruments seen in the photographs.
  box("coaming", 1.32, 0.035, 0.2, 0, PANEL.top + 0.012, PANEL.z + 0.06, black);
  tube("coaming-lip", [[-0.66, PANEL.top + 0.005, PANEL.z - 0.04], [0.66, PANEL.top + 0.005, PANEL.z - 0.04]], 0.014, frame);
  const topGauge = (name: string, x: number, label: string, marks: Array<[number, string]>): ((fraction: number, text: string) => void) => {
    const face2 = new DynamicTexture(`${name}-face`, { width: 256, height: 256 }, scene, true);
    const ctx = face2.getContext() as unknown as Ctx;
    const m = new StandardMaterial(`${name}-material`, scene);
    m.diffuseColor = Color3.Black();
    m.specularColor = Color3.Black();
    m.emissiveTexture = face2;
    m.opacityTexture = null;
    m.backFaceCulling = false;
    m.fogEnabled = false;
    const disc = adopt(MeshBuilder.CreatePlane(name, { size: 0.105 }, scene), m);
    disc.position.set(x, PANEL.top + 0.082, PANEL.z - 0.03);
    box(`${name}-case`, 0.12, 0.115, 0.06, x, PANEL.top + 0.082, PANEL.z + 0.005, black);
    return (fraction, text) => {
      ctx.fillStyle = "#2b3134"; ctx.fillRect(0, 0, 256, 256);
      dial(ctx, 128, 128, 112, label, marks, 20);
      needle(ctx, 128, 128, 112, fraction);
      ctx.fillStyle = "#f4f6ee"; ctx.font = "bold 28px Arial"; ctx.textAlign = "center"; ctx.fillText(text, 128, 205);
      face2.update();
    };
  };
  const incidence = topGauge("incidence", -0.29, "INCIDENCE", [[0, "0"], [0.5, "10"], [1, "20"]]);
  const standbySpeed = topGauge("standby-speed", -0.41, "KNOTS", [[0, "0"], [0.5, "300"], [1, "600"]]);
  const accelerometer = topGauge("accelerometer", 0.29, "G", [[0, "-2"], [0.2, "0"], [0.5, "3"], [1, "8"]]);

  // Strike sight: pedestal, uprights and the combining glass above it.
  box("sight-body", 0.13, 0.05, 0.1, 0, PANEL.top + 0.045, PANEL.z - 0.02, black);
  const glassMaterial = material("glass", [0.35, 0.55, 0.45], 0.2);
  glassMaterial.alpha = 0.07;
  glassMaterial.backFaceCulling = false;
  const GLASS = { half: 0.112, bottom: -0.082, top: 0.085, z: 0.66 };
  const glass = adopt(MeshBuilder.CreatePlane("sight-glass", { width: GLASS.half * 2, height: GLASS.top - GLASS.bottom }, scene), glassMaterial);
  glass.position.set(0, (GLASS.top + GLASS.bottom) / 2, GLASS.z);
  for (const side of [-1, 1]) tube(`sight-upright-${side}`, [[side * 0.117, PANEL.top + 0.02, 0.68], [side * 0.117, GLASS.top, GLASS.z]], 0.006, black);
  tube("sight-brow", [[-0.117, GLASS.top, GLASS.z], [0.117, GLASS.top, GLASS.z]], 0.008, black);

  // Windscreen: flat centre panel, quarter lights and the canopy arch.
  for (const side of [-1, 1]) {
    tube(`screen-post-${side}`, [[side * 0.2, PANEL.top + 0.02, 0.86], [side * 0.17, 0.2, 0.72], [side * 0.15, 0.37, 0.56]], 0.018, frame);
    tube(`sill-${side}`, [[side * 0.2, PANEL.top + 0.02, 0.88], [side * 0.66, -0.13, 0.78], [side * 0.76, -0.17, 0.45], [side * 0.74, -0.2, 0], [side * 0.7, -0.22, -0.5]], 0.028, frame);
    box(`wall-${side}`, 0.05, 0.8, 1.6, side * 0.79, -0.6, 0.04, black);
    box(`panel-cheek-${side}`, 0.19, 0.56, 0.03, side * 0.715, PANEL.top - PANEL.height / 2, 0.8, frame);
    for (let n = 0; n < 4; n += 1) box(`wall-box-${side}-${n}`, 0.03, 0.09, 0.2, side * 0.75, -0.36 - (n % 2) * 0.05, -0.2 + n * 0.25, metal);
    box(`console-${side}`, 0.2, 0.05, 0.8, side * 0.62, -0.66, 0.2, black);
    for (let row = 0; row < 6; row += 1) for (let column = 0; column < 3; column += 1) {
      const x = side * (0.57 + column * 0.055);
      box(`switch-${side}-${row}-${column}`, 0.016, 0.022, 0.016, x, -0.625, -0.04 + row * 0.1, (row * 3 + column) % 7 === 0 ? white : black);
    }
  }
  const arch: Array<[number, number, number]> = Array.from({ length: 25 }, (_, i) => {
    const a = Math.PI * i / 24;
    return [0.76 * Math.cos(a), -0.18 + 0.68 * Math.sin(a), 0.42];
  });
  tube("canopy-arch", arch, 0.035, frame);
  tube("screen-top", [[-0.15, 0.37, 0.56], [0, 0.385, 0.55], [0.15, 0.37, 0.56]], 0.016, frame);
  tube("canopy-spine", [[0, 0.385, 0.55], [0, 0.46, 0.4]], 0.014, frame);
  // Yellow and black emergency handle on the left coaming.
  for (let n = 0; n < 7; n += 1) box(`handle-${n}`, 0.022, 0.022, 0.022, -0.54 + n * 0.022, PANEL.top + 0.045, PANEL.z - 0.05, n % 2 ? black : hazard);

  // Floor, stick and throttles move with the controls.
  box("floor", 1.63, 0.03, 1.7, 0, -0.99, 0.05, black);
  box("footwell", 1.63, 0.32, 0.03, 0, -0.84, 0.84, black);
  box("rear-bulkhead", 1.63, 0.75, 0.04, 0, -0.62, -0.76, black);
  const stick = new TransformNode("control-column", scene);
  stick.parent = root;
  stick.position.set(0, -0.92, 0.42);
  const column = adopt(MeshBuilder.CreateCylinder("column", { diameter: 0.035, height: 0.4 }, scene), metal, stick);
  column.position.y = 0.2;
  box("grip", 0.055, 0.12, 0.05, 0, 0.44, 0, black, stick);
  box("trigger", 0.02, 0.02, 0.02, -0.018, 0.5, -0.022, red, stick);
  const throttles = [-0.64, -0.58].map((x, n) => {
    const lever = new TransformNode(`throttle-${n}`, scene);
    lever.parent = root;
    lever.position.set(x, -0.66, 0.33);
    box(`lever-${n}`, 0.018, 0.14, 0.018, 0, 0.07, 0, metal, lever);
    box(`knob-${n}`, 0.045, 0.035, 0.05, 0, 0.145, 0, black, lever);
    return lever;
  });

  let sinceRedraw = 1;
  return {
    root,
    glass,
    update: (state, seconds) => {
      stick.rotation.set(-state.elevator * 0.22, 0, -state.aileron * 0.22);
      for (const lever of throttles) lever.rotation.x = -0.5 + state.throttle;
      // Repainting the faces is the costly part; 20 Hz is enough for needles.
      sinceRedraw += seconds;
      if (sinceRedraw < 0.05) return;
      sinceRedraw = 0;
      context.drawImage(background, 0, 0);
      drawDynamic(context, state);
      texture.update();
      const alpha = state.angleOfAttackRadians * DEG;
      incidence(alpha / 20, alpha.toFixed(1));
      standbySpeed(state.indicatedAirspeedKnots / 600, String(Math.round(state.indicatedAirspeedKnots)));
      accelerometer((state.loadFactor + 2) / 10, state.loadFactor.toFixed(1));
    },
  };
}
