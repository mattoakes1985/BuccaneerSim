/**
 * Buccaneer S.2B pilot's cockpit: the FlightGear model by Vivian Meazza et al (GPL-2.0, see
 * public/cockpit), converted by scripts/build-cockpit.py. The instruments that are driven here use
 * the calibrations from the original's animation files; the rest are static.
 */
import { addCreviceDirt, addMottle, bodyLuma, normaliseToPaint } from "./weather";
import { MOUNT_STYLE, POWDER_COAT, PSI_TILT, SHROUD, TOP_MOUNTS, angleAt, innerY, mountY, outerY, tiltAt } from "./shroud";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import "@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent";
import { buildDials } from "./dials";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Curve3 } from "@babylonjs/core/Maths/math.path";
import { SceneLoader } from "@babylonjs/core/Loading/sceneLoader";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { RawCubeTexture } from "@babylonjs/core/Materials/Textures/rawCubeTexture";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import "@babylonjs/loaders/glTF";
import { FLAP_SETTINGS, type FlightState } from "./simulation";

/** Everything is enlarged about the eye so it stays beyond the near clip plane; the view is unchanged. */
export const SCALE = 20;
/** Pilot's eye in the model's own frame (x right, y up, z aft), metres. */
// The model's cockpit centreline is a little to the left of its origin.
const EYE = { x: -0.033, y: 1.16, z: -5.3 };
/** The strike sight's combining glass, centred on the pilot's eye line (metres, model frame). */
const SIGHT_GLASS = { halfWidth: 0.062, bottom: 1.03, top: 1.195, bottomZ: -5.8, topZ: -5.73 };
const DEG = 180 / Math.PI;
const clamp = (v: number, low: number, high: number): number => Math.max(low, Math.min(high, v));

interface MovingPart { kind: "rotate" | "translate"; parts: string[]; property: string; centre: number[]; axis: number[] }

/** Piecewise-linear gauge calibration. */
export function interpolate(table: ReadonlyArray<readonly [number, number]>, value: number): number {
  if (value <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i += 1) {
    const [x1, y1] = table[i];
    if (value <= x1) {
      const [x0, y0] = table[i - 1];
      return y0 + (y1 - y0) * (value - x0) / (x1 - x0);
    }
  }
  return table[table.length - 1][1];
}

const VSI: Array<[number, number]> = [[-6000, -155], [-2000, -90], [-1000, -65], [0, 0], [1000, 65], [2000, 90], [6000, 155]];
const ASI_STRIP: Array<[number, number]> = [[0, 0], [100, 0.075], [150, 0.15], [200, 0.21], [300, 0.3], [400, 0.365], [500, 0.42], [600, 0.46], [700, 0.5]];

/** Angle in degrees for each driven animation property; anything not listed stays still. */
export const READINGS: Record<string, (s: FlightState, part: string) => number> = {
  // The inner pointer turns once per 100 knots, the outer once per 1000.
  "instrumentation/airspeed-indicator/indicated-speed-kt": (s, part) => s.indicatedAirspeedKnots * (part.includes("Needle1") ? 3.6 : 0.36),
  "instrumentation/altimeter/indicated-altitude-ft": s => s.altitudeMeters * 3.28084 * 0.36,
  "instrumentation/vertical-speed-indicator/indicated-speed-fpm": s => interpolate(VSI, s.verticalSpeedMps * 196.85),
  "surface-positions/flap-pos-norm": s => 180 * flapFraction(s),
  "controls/flight/aileron-droop": s => 180 * flapFraction(s),
  "surface-positions/tail-flaps-pos-norm": s => -180 * flapFraction(s),
  "orientation/roll-deg": s => s.rollRadians * DEG,
  "instrumentation/master-reference-gyro/indicated-roll-deg": s => s.rollRadians * DEG,
  "instrumentation/master-reference-gyro/indicated-hdg-deg": s => s.headingRadians * DEG,
  "instrumentation/master-reference-gyro[1]/indicated-hdg-deg": s => s.headingRadians * DEG,
  "controls/engines/engine[0]/throttle": s => 60 * s.throttle - 60,
  "controls/engines/engine[1]/throttle": s => 60 * s.throttle - 60,
  ...Object.fromEntries(["engines/engine", "engines/engine[0]", "engines/engine[1]"].flatMap(engine =>
    ["n1", "n2"].map(spool => [`${engine}/${spool}`, (s: FlightState) => 270 * clamp(s.engineSpool, 0, 1)]))),
};

const flapFraction = (s: FlightState): number => s.flapPosition / (FLAP_SETTINGS.length - 1);

export interface PilotCockpit {
  root: TransformNode;
  /** The sight's combining glass, whose screen outline clips the sight symbology. */
  glass: Mesh;
  update: (state: FlightState, seconds: number) => void;
}

/** The rear edge of the windscreen glass, port to starboard: the bow frame rises from it (metres, model frame). */
const WINDSCREEN_ARCH = [
  [-0.452, 0.76, -5.683], [-0.438, 0.868, -5.707], [-0.41, 1.002, -5.743], [-0.355, 1.109, -5.769], [-0.287, 1.199, -5.791],
  [-0.196, 1.263, -5.809], [-0.107, 1.289, -5.812], [-0.032, 1.297, -5.815], [0.042, 1.294, -5.813], [0.132, 1.263, -5.809],
  [0.222, 1.199, -5.789], [0.29, 1.109, -5.767], [0.345, 1.002, -5.741], [0.372, 0.868, -5.705], [0.387, 0.76, -5.681],
];

/** The canopy bow: a smooth frame round the windscreen with a deep inner face and a rubber seal along its rear edge. */
function buildBow(scene: Scene, parent: TransformNode, paint: PBRMaterial): Mesh[] {
  paint.backFaceCulling = false;
  paint.twoSidedLighting = true;
  const curve = Curve3.CreateCatmullRomSpline(WINDSCREEN_ARCH.map(p => Vector3.FromArray(p)), 8, false).getPoints();
  const centre = new Vector3(-0.03, 0.55, 0);
  const section = (depth: number, outward: number): Vector3[] => curve.map(p => {
    const inward = new Vector3(centre.x - p.x, centre.y - p.y, 0).normalize();
    return new Vector3(p.x - inward.x * outward, p.y - inward.y * outward, p.z + depth);
  });
  // From the glass edge back along the inner face, out across the rear face, and round the outer edge.
  const rows = [section(0, 0), section(0.012, 0), section(0.028, 0.002), section(0.034, 0.012), section(0.034, 0.04), section(0.012, 0.045), section(0, 0.042)];
  const frame = MeshBuilder.CreateRibbon("bow-frame", { pathArray: rows, sideOrientation: Mesh.DOUBLESIDE }, scene);
  frame.material = paint;
  frame.parent = parent;
  const seal = MeshBuilder.CreateTube("bow-seal", { path: section(0.03, 0.004), radius: 0.006, tessellation: 10, cap: Mesh.CAP_ALL }, scene);
  const rubber = new PBRMaterial("bow-seal", scene);
  rubber.albedoColor = new Color3(0.02, 0.02, 0.022);
  rubber.metallic = 0;
  rubber.roughness = 0.95;
  rubber.specularIntensity = 0.38;
  seal.material = rubber;
  seal.parent = parent;
  return [frame, seal];
}

/** The windscreen's two front pillars and the sight frame, which the model does not have. */
/** Raised chrome bezels and a faint glass dome over the round dials, so they read as instruments set into the panel. */
function buildBezels(scene: Scene, parent: TransformNode): Mesh[] {
  const chrome = new PBRMaterial("cockpit-bezel", scene);
  chrome.albedoColor = new Color3(0.32, 0.33, 0.34);
  chrome.metallic = 0.9;
  chrome.roughness = 0.28;
  const glass = new PBRMaterial("cockpit-dial-glass", scene);
  glass.albedoColor = new Color3(0.8, 0.9, 1);
  glass.metallic = 0;
  glass.roughness = 0.04;
  glass.alpha = 0.07;
  const dials: number[][] = [];
  const out: Mesh[] = [];
  for (const [x, y, r] of dials) {
    const ring = MeshBuilder.CreateTorus("bezel", { diameter: r * 2 + 0.006, thickness: 0.007, tessellation: 40 }, scene);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(x, y, -5.81 + 0.004);
    ring.material = chrome;
    const dome = MeshBuilder.CreateDisc("dial-glass", { radius: r, tessellation: 40 }, scene);
    dome.position.set(x, y, -5.81 + 0.0035);
    dome.rotation.y = Math.PI;
    dome.material = glass;
    for (const m of [ring, dome]) { m.parent = parent; out.push(m); }
  }
  return out;
}

/** The starboard console: a sloped panel of switches, lights and a keypad, plus a hose. */
function buildConsole(scene: Scene, parent: TransformNode): Mesh[] {
  const metal = (name: string, r: number, g: number, b: number, rough = 0.6, metallic = 0.3): PBRMaterial => {
    const m = new PBRMaterial(name, scene);
    m.albedoColor = new Color3(r, g, b); m.metallic = metallic; m.roughness = rough;
    return m;
  };
  const body = metal("console-body", 0.1, 0.11, 0.115), plate = metal("console-plate", 0.17, 0.18, 0.18);
  const chrome = metal("console-chrome", 0.5, 0.5, 0.5, 0.25, 0.9), hose = metal("console-hose", 0.35, 0.16, 0.09, 0.7, 0);
  const out: Mesh[] = [];
  const add = (mesh: Mesh, material: PBRMaterial, tilt = 0): Mesh => {
    mesh.material = material; mesh.parent = parent; mesh.rotation.z = tilt; out.push(mesh); return mesh;
  };
  const box = (name: string, w: number, h: number, d: number, x: number, y: number, z: number, material: PBRMaterial, tilt = 0): Mesh => {
    const m = MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene);
    m.position.set(x, y, z);
    return add(m, material, tilt);
  };
  // Sloped console body and the plate that carries the switches.
  box("console-body", 0.3, 0.1, 1.5, 0.34, 0.6, -4.9, body);
  box("console-plate", 0.26, 0.012, 1.45, 0.34, 0.655, -4.9, plate);
  box("console-lip", 0.012, 0.05, 1.5, 0.215, 0.675, -4.9, chrome);
  // Rows of toggle switches along the plate.
  const toggle = MeshBuilder.CreateCylinder("toggle", { diameter: 0.012, height: 0.018, tessellation: 8 }, scene);
  const light = MeshBuilder.CreateSphere("lamp", { diameter: 0.014, segments: 6 }, scene);
  toggle.material = chrome; light.material = metal("console-lamp", 0.9, 0.55, 0.1, 0.3, 0);
  (light.material as PBRMaterial).emissiveColor = new Color3(0.9, 0.35, 0.05);
  const place = (mesh: Mesh, list: Matrix[]): void => {
    for (const m of list) mesh.thinInstanceAdd(m);
    mesh.parent = parent; out.push(mesh);
  };
  const toggles: Matrix[] = [], lamps: Matrix[] = [];
  for (let row = 0; row < 3; row += 1) {
    for (let n = 0; n < 12; n += 1) {
      const at = new Vector3(0.27 + row * 0.07, 0.671, -5.5 + n * 0.115);
      (n % 3 === 2 ? lamps : toggles).push(Matrix.Translation(at.x, at.y, at.z));
    }
  }
  place(toggle, toggles); place(light, lamps);
  // A coiled hose on the console side, and a flying-control pressure gauge box near the sill like the real one.
  const tube = MeshBuilder.CreateTube("console-hose", {
    path: [[0.25, 0.5, -5.2], [0.3, 0.45, -5.0], [0.22, 0.42, -4.7], [0.28, 0.4, -4.4], [0.2, 0.43, -4.2]].map(p => Vector3.FromArray(p)),
    radius: 0.018, tessellation: 10,
  }, scene);
  add(tube, hose);
  return out;
}

/** Navy-grey painted panel metal (the reference photos' colour once the flash is taken out). */
const NAVY_GREY = { r: 0.42, g: 0.47, b: 0.56 };
/** The one painted-body colour (0..255, as baked into textures) that every panel, surround and the plate are brought to. */
const PAINT_BODY = { r: 72, g: 79, b: 95 };

/** Paints years of use over a canvas: drips, smudges, grease halos, dust, scuffs and chipped edges. Strength 0..1. */
function paintGrime(g: CanvasRenderingContext2D, w: number, h: number, seed0: number, strength: number, neutral = false): void {
  let sd = seed0; const rnd = (): number => (sd = (sd * 16807) % 2147483647) / 2147483647;
  if (neutral) { g.fillStyle = "rgb(128,128,128)"; g.fillRect(0, 0, w, h); }
  const smudge = (x: number, y: number, r: number, rgb: string, a: number): void => {
    const b = g.createRadialGradient(x, y, 0, x, y, r); b.addColorStop(0, `rgba(${rgb},${a})`); b.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = b; g.fillRect(x - r, y - r, r * 2, r * 2);
  };
  const dark = neutral ? "20,18,14" : "46,42,36", light = neutral ? "190,186,176" : "170,172,176", stain = neutral ? "64,56,40" : "70,64,52"; // grease and nicotine staining
  for (let i = 0; i < 40 * strength; i += 1) smudge(rnd() * w, rnd() * h, w * (0.04 + rnd() * 0.14), rnd() < 0.3 ? stain : dark, 0.3 + rnd() * 0.4);
  for (let i = 0; i < 18 * strength; i += 1) smudge(rnd() * w, rnd() * h, w * (0.02 + rnd() * 0.05), light, 0.08 + rnd() * 0.12);
  g.lineCap = "round";
  for (let i = 0; i < 26 * strength; i += 1) { // drip and wipe streaks, mostly vertical
    const x = rnd() * w, y = rnd() * h, l = h * (0.05 + rnd() * 0.2);
    const grad = g.createLinearGradient(x, y, x, y + l); grad.addColorStop(0, `rgba(${dark},${0.4 + rnd() * 0.3})`); grad.addColorStop(1, `rgba(${dark},0)`);
    g.strokeStyle = grad; g.lineWidth = 2 + rnd() * 6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 6, y + l); g.stroke();
  }
  for (let i = 0; i < 160 * strength; i += 1) { // scuffs and chips showing bare metal
    g.strokeStyle = `rgba(${light},${0.15 + rnd() * 0.4})`; g.lineWidth = 0.5 + rnd(); const x = rnd() * w, y = rnd() * h, a = rnd() * Math.PI, l = 3 + rnd() * 22;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  for (let i = 0; i < 9000 * strength; i += 1) { g.fillStyle = `rgba(${rnd() < 0.5 ? dark : light},${0.08 + rnd() * 0.2})`; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 1.5, 1 + rnd() * 1.5); }
  const vig = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.75); // dirt gathers toward the edges
  vig.addColorStop(0, `rgba(${dark},0)`); vig.addColorStop(1, `rgba(${dark},${Math.min(0.6, 0.2 * strength)})`); g.fillStyle = vig; g.fillRect(0, 0, w, h);
}

/** The instrument panel plate: dark painted metal with fine grain, panel seams and screw heads, cut to the measured outline. */
/** Set-knobs and caps beside the engine gauges, as photographed: each bezel has a pair of small grey knobs at its corners. */
function buildGaugeEars(scene: Scene, parent: TransformNode): Mesh[] {
  const out: Mesh[] = [];
  const steel = new PBRMaterial("ear-steel", scene); steel.albedoColor = new Color3(0.32, 0.34, 0.37); steel.metallic = 0.7; steel.roughness = 0.5;
  const cap = new PBRMaterial("ear-cap", scene); cap.albedoColor = new Color3(0.15, 0.16, 0.18); cap.metallic = 0.3; cap.roughness = 0.6;
  const engine = [[0.177, 0.745], [0.238, 0.745], [0.181, 0.793], [0.238, 0.793], [0.177, 0.69], [0.238, 0.69]];
  engine.forEach(([cx, cy], i) => {
    const flip = i % 2 === 0 ? 1 : -1;
    for (const [dx, dy, d] of [[-0.027 * flip, 0.021, 0.011], [0.026 * flip, -0.021, 0.009]]) {
      const base = MeshBuilder.CreateCylinder("ear-base", { diameter: d, height: 0.007, tessellation: 10 }, scene);
      base.material = steel; base.position.set(cx + dx, cy + dy, -5.8045); base.rotation.x = Math.PI / 2; base.parent = parent; out.push(base);
      const top = MeshBuilder.CreateCylinder("ear-top", { diameter: d * 0.6, height: 0.004, tessellation: 8 }, scene);
      top.material = cap; top.position.set(cx + dx, cy + dy, -5.8015); top.rotation.x = Math.PI / 2; top.parent = parent; out.push(top);
    }
  });
  return out;
}

function buildPanelPlate(scene: Scene, parent: TransformNode): Mesh[] {
  const X0 = -0.7, X1 = 0.66, Y0 = 0.5, Y1 = 1.03, W = 1376, H = 848;
  const arc: number[][] = [];
  for (let x = SHROUD.ends.left; x <= SHROUD.ends.right + 1e-9; x += 0.04) arc.push([x, innerY(x)]);
  const top = [[-0.66, 0.5], ...arc, [0.62, 0.5]];
  // The panel's lower edge is raised across the middle, leaving the footwell open beneath it, as in the photographs.
  const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const bottomY = (x: number): number => 0.5 + 0.145 * smooth(-0.42, -0.38, x) * (1 - smooth(0.4, 0.44, x));
  const texture = new DynamicTexture("panel-plate", { width: W, height: H }, scene, true);
  const g = texture.getContext() as unknown as CanvasRenderingContext2D;
  const px = (x: number): number => (x - X0) / (X1 - X0) * W, py = (y: number): number => (Y1 - y) / (Y1 - Y0) * H;
  g.fillStyle = "#a3aec4"; g.fillRect(0, 0, W, H);
  let seed = 7; const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let n = 0; n < 60000; n += 1) { const v = 70 + rnd() * 60; g.fillStyle = `rgba(${v},${v + 4},${v + 14},0.4)`; g.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 2, 1); }
  g.strokeStyle = "rgba(0,0,0,0.75)"; g.lineWidth = 3;
  const seam = (x0: number, y0: number, x1: number, y1: number): void => { g.beginPath(); g.moveTo(px(x0), py(y0)); g.lineTo(px(x1), py(y1)); g.stroke(); g.strokeStyle = "rgba(120,130,145,0.22)"; g.beginPath(); g.moveTo(px(x0) + 2, py(y0) + 2); g.lineTo(px(x1) + 2, py(y1) + 2); g.stroke(); g.strokeStyle = "rgba(0,0,0,0.75)"; };
  seam(-0.46, 0.6, 0.4, 0.6); seam(-0.25, 0.5, -0.25, 1.03); seam(0.12, 0.5, 0.12, 1.03); seam(-0.46, 0.8, -0.25, 0.8); seam(0.25, 0.6, 0.25, 1.03);
  // More panelling, as in the museum photographs: the panel is a patchwork of plates, each with its own edge and fasteners.
  const rivets = (x0: number, y0: number, x1: number, y1: number, n: number): void => {
    for (let k = 0; k <= n; k += 1) {
      const cx = px(x0 + (x1 - x0) * k / n), cy = py(y0 + (y1 - y0) * k / n);
      g.fillStyle = "rgba(150,156,166,0.55)"; g.beginPath(); g.arc(cx, cy, 3.2, 0, Math.PI * 2); g.fill();
      g.fillStyle = "rgba(10,12,16,0.7)"; g.beginPath(); g.arc(cx + 1.2, cy + 1.2, 2.2, 0, Math.PI * 2); g.fill();
    }
  };
  const box = (x0: number, y0: number, x1: number, y1: number, n: number): void => {
    seam(x0, y0, x1, y0); seam(x1, y0, x1, y1); seam(x1, y1, x0, y1); seam(x0, y1, x0, y0);
    rivets(x0 + 0.008, y0 - 0.008, x1 - 0.008, y0 - 0.008, n); rivets(x0 + 0.008, y1 + 0.008, x1 - 0.008, y1 + 0.008, n);
  };
  box(-0.29, 0.86, -0.02, 0.985, 11);        // the plate under the clock and the airspeed strip
  box(0.14, 0.62, 0.28, 0.9, 6);             // the engine-gauge cluster's own panel
  box(0.07, 0.8, 0.14, 0.92, 4);             // turn indicator plate
  box(-0.46, 0.67, -0.3, 0.78, 5);           // left console upper plate
  box(-0.46, 0.84, -0.3, 0.97, 5);           // left console lower plate
  box(0.3, 0.62, 0.45, 0.8, 5);              // right-hand switch panel
  seam(-0.3, 0.55, -0.3, 0.97); seam(0.28, 0.55, 0.28, 0.97); seam(-0.02, 0.62, -0.02, 0.97); seam(-0.46, 0.55, 0.45, 0.55);
  rivets(-0.46, 0.57, 0.45, 0.57, 28);
  for (const [fx, fy] of [[-0.31, 0.9], [-0.02, 0.9], [0.14, 0.64], [0.27, 0.64], [0.07, 0.82], [0.31, 0.64], [-0.45, 0.69], [-0.31, 0.7]]) { // quarter-turn fasteners
    const cxp = px(fx), cyp = py(fy); g.fillStyle = "rgba(120,126,136,0.75)"; g.beginPath(); g.arc(cxp, cyp, 7, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "rgba(10,12,16,0.9)"; g.lineWidth = 2; g.beginPath(); g.moveTo(cxp - 5, cyp - 1); g.lineTo(cxp + 5, cyp + 1); g.stroke(); g.lineWidth = 3;
  }
  for (const [sx, sy] of [[-0.44, 0.55], [-0.2, 0.55], [0.07, 0.55], [0.18, 0.55], [0.38, 0.55], [-0.44, 0.65], [0.38, 0.7], [-0.3, 0.9], [0.0, 0.97], [0.22, 0.96], [-0.2, 0.62], [0.14, 0.62]]) {
    const cxp = px(sx), cyp = py(sy), screw = g.createRadialGradient(cxp - 2, cyp - 2, 1, cxp, cyp, 8);
    screw.addColorStop(0, "#b8bcc2"); screw.addColorStop(1, "#40444a"); g.fillStyle = screw; g.beginPath(); g.arc(cxp, cyp, 8, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "#15171a"; g.lineWidth = 2; g.beginPath(); g.moveTo(cxp - 5, cyp - 2); g.lineTo(cxp + 5, cyp + 2); g.stroke(); g.lineWidth = 3; g.strokeStyle = "rgba(0,0,0,0.75)";
  }
  paintGrime(g, W, H, 91, 3.2);
  { // Same finish as the panel surrounds: one shared body colour, dirt in the seams and round the screws, then mottling and streaks.
    const image = g.getImageData(0, 0, W, H);
    // The plate sits deep in the barrel's shadow, so it is baked brighter to read the same as the surrounds in front of it.
    normaliseToPaint(image.data, { r: PAINT_BODY.r * 1.75, g: PAINT_BODY.g * 1.75, b: PAINT_BODY.b * 1.75 }); addCreviceDirt(image.data, W, H, 0.9); addMottle(image.data, W, H, 17, 0.55);
    g.putImageData(image, 0, 0);
  }
  texture.update();
  const edge = Curve3.CreateCatmullRomSpline(top.map(([x, y]) => new Vector3(x, y, -5.8115)), 8, false).getPoints();
  const plate = new Mesh("panel-plate", scene);
  const vd = new VertexData(), positions: number[] = [], uv: number[] = [], indices: number[] = [], normals: number[] = [];
  edge.forEach((p, i) => {
    positions.push(p.x, bottomY(p.x), p.z, p.x, p.y, p.z);
    uv.push((p.x - X0) / (X1 - X0), (bottomY(p.x) - Y0) / (Y1 - Y0), (p.x - X0) / (X1 - X0), (p.y - Y0) / (Y1 - Y0));
    normals.push(0, 0, -1, 0, 0, -1);
    if (i > 0) { const a = (i - 1) * 2; indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  });
  vd.positions = positions; vd.uvs = uv; vd.indices = indices; vd.normals = normals;
  vd.applyToMesh(plate);
  const mat = new PBRMaterial("panel-plate-mat", scene);
  mat.albedoTexture = texture; mat.albedoColor = new Color3(1, 1, 1); mat.roughness = 0.78; mat.metallic = 0.05; mat.backFaceCulling = false;
  plate.material = mat; plate.parent = parent;
  return [plate];
}

/** The sight's black tube housing and its combining glass, and the shade over the instrument panel. */
function buildHudAndHood(scene: Scene, parent: TransformNode): Mesh[] {
  const pbr = (name: string, r: number, g: number, b: number, rough: number, metallic: number): PBRMaterial => {
    const m = new PBRMaterial(name, scene); m.albedoColor = new Color3(r, g, b); m.roughness = rough; m.metallic = metallic; return m;
  };
  const satin = pbr("hud-satin", POWDER_COAT.r, POWDER_COAT.g, POWDER_COAT.b, POWDER_COAT.roughness, POWDER_COAT.metallic);
  // Used paint: grain, scuffs, worn edges and grime, shared by every casing.
  // Each casing gets its own worn paint (own colour, dirt and chips), so no two look alike.
  const makeWear = (seed: number, base: string, strength: number): DynamicTexture => {
    const tex = new DynamicTexture(`casing-wear-${seed}`, { width: 256, height: 256 }, scene, true);
    const wg = tex.getContext() as unknown as CanvasRenderingContext2D;
    wg.fillStyle = base; wg.fillRect(0, 0, 256, 256);
    let wseed = seed; const wr = (): number => (wseed = (wseed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 5000; i += 1) { const v = 40 + wr() * 60; wg.fillStyle = `rgba(${v},${v + 4},${v + 12},0.3)`; wg.fillRect(wr() * 256, wr() * 256, 1 + wr() * 2, 1); }
    wg.lineCap = "round";
    for (let i = 0; i < 40 + wr() * 80; i += 1) { wg.strokeStyle = `rgba(190,190,186,${0.1 + wr() * 0.4})`; wg.lineWidth = 0.6 + wr() * 1.4; const x = wr() * 256, y = wr() * 256, an = wr() * Math.PI, l = 6 + wr() * 30; wg.beginPath(); wg.moveTo(x, y); wg.lineTo(x + Math.cos(an) * l, y + Math.sin(an) * l); wg.stroke(); }
    for (let i = 0; i < 6 + wr() * 8; i += 1) { const x = wr() * 256, y = wr() * 256, r = 4 + wr() * 14; wg.fillStyle = "rgba(150,152,150,0.8)"; wg.beginPath(); wg.arc(x, y, r, 0, 7); wg.fill(); wg.fillStyle = "rgba(60,40,26,0.55)"; wg.beginPath(); wg.arc(x + 1, y + 1, r * 0.6, 0, 7); wg.fill(); } // chips down to primer and rust
    paintGrime(wg, 256, 256, seed, strength);
    tex.update(); tex.uScale = 3; tex.vScale = 3;
    return tex;
  };
  const wear = makeWear(11, "#6f7b94", 1.8);
  satin.albedoTexture = wear; satin.albedoColor = new Color3(1, 1, 1);
  const shade = pbr("panel-shade", 0.03, 0.033, 0.037, 0.6, 0.2);
  shade.unlit = true;
  shade.backFaceCulling = false;
  const out: Mesh[] = [];
  const keep = <T extends Mesh>(mesh: T, material: PBRMaterial, x: number, y: number, z: number): T => {
    mesh.material = material; mesh.position.set(x, y, z); mesh.parent = parent; out.push(mesh); return mesh;
  };
  // The sight head, after the museum photographs: a fat black padded block facing the pilot, a steel bowl behind it
  // that the glass rises out of, and a thin dark frame round the glass. Everything is one solid assembly on the shroud.
  const gl = SIGHT_GLASS, gx = EYE.x;
  const steel = pbr("hud-steel", 0.9, 0.9, 0.92, 0.6, 0.6); steel.albedoTexture = wear; steel.albedoColor = new Color3(0.7, 0.72, 0.76);
  // The big black padded block in front of the glass base, as in the museum photographs: matt black, soft rounded edges.
  const rubber = pbr("hud-pad", 0.03, 0.031, 0.036, 0.88, 0);
  // Tapered: wide where it meets the shroud, narrower at the top, with soft corners.
  const rr = (hwBot: number, hwTop: number, hh: number, rad: number): Vector3[] => {
    const pts: Vector3[] = [];
    for (const [ox, oy, a0] of [[hwTop - rad, hh - rad, 0], [-hwTop + rad, hh - rad, 90], [-hwBot + rad, -hh + rad, 180], [hwBot - rad, -hh + rad, 270]] as const) {
      for (let k = 0; k <= 6; k += 1) { const a = (a0 + 90 * k / 6) * Math.PI / 180; pts.push(new Vector3(ox + Math.cos(a) * rad, oy + Math.sin(a) * rad, 0)); }
    }
    pts.push(pts[0].clone()); return pts;
  };
  const padTop = gl.bottom - 0.014, padBottom = 0.948;
  const pad = MeshBuilder.ExtrudeShape("hud-pad", { shape: rr(0.078, 0.062, (padTop - padBottom) / 2, 0.02), path: [new Vector3(0, 0, -0.04), new Vector3(0, 0, 0.018)], cap: Mesh.CAP_ALL, sideOrientation: Mesh.DOUBLESIDE }, scene);
  keep(pad, rubber, gx, (padTop + padBottom) / 2, gl.bottomZ + 0.004);
  // Steel bowl on top of the pad that the glass rises from, with a dark lens inside.
  const bowl = MeshBuilder.CreateCylinder("hud-bowl", { diameter: 0.098, height: 0.016, tessellation: 28 }, scene);
  keep(bowl, steel, gx, padTop + 0.002, gl.bottomZ + 0.004);
  keep(MeshBuilder.CreateCylinder("hud-bowl-lens", { diameter: 0.078, height: 0.004, tessellation: 28 }, scene), pbr("hud-bowl-glass", 0.01, 0.03, 0.035, 0.1, 0.5), gx, padTop + 0.011, gl.bottomZ + 0.004);
  // Two slim posts carry the glass; nothing surrounds it. Each stands on a small base plate on the shroud.
  const slope = Math.atan2(gl.topZ - gl.bottomZ, gl.top - gl.bottom);
  const bowlY = gl.bottom - 0.012;
  for (const side of [-1, 1]) {
    const x = gx + side * (gl.halfWidth - 0.006);
    keep(MeshBuilder.CreateCylinder("hud-post-base", { diameter: 0.026, height: 0.008, tessellation: 14 }, scene), steel, x, gl.bottom - 0.034, gl.bottomZ + 0.004);
    const post = keep(MeshBuilder.CreateBox("hud-post", { width: 0.008, height: 0.06, depth: 0.008 }, scene), steel, x, gl.bottom - 0.004, gl.bottomZ + 0.002);
    post.rotation.x = -slope;
    keep(MeshBuilder.CreateBox("hud-clamp", { width: 0.016, height: 0.022, depth: 0.014 }, scene), steel, x, gl.bottom + 0.012, gl.bottomZ + 0.004).rotation.x = -slope;
  }
  // The combining glass: a flip-up pane with cut top corners, leaning towards the pilot, with no frame.
  const g = SIGHT_GLASS, left = EYE.x - g.halfWidth, right = EYE.x + g.halfWidth, cut = 0.022;
  const at = (x: number, t: number): number[] => [x, g.bottom + (g.top - g.bottom) * t, g.bottomZ + (g.topZ - g.bottomZ) * t];
  const outline = [at(left, 0), at(right, 0), at(right, 0.8), at(right - cut, 1), at(left + cut, 1), at(left, 0.8)];
  const pane = new Mesh("hud-pane", scene);
  const nrm = new Vector3(0, g.bottomZ - g.topZ, g.top - g.bottom).normalize().scale(0.007);
  const front = outline.map(p => [p[0] + nrm.x, p[1] + nrm.y, p[2] + nrm.z]), back = outline.map(p => [p[0] - nrm.x, p[1] - nrm.y, p[2] - nrm.z]);
  const vd = new VertexData();
  const verts = [...front, ...back];
  vd.positions = verts.flat();
  const idx: number[] = [];
  for (const [i, j, k] of [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 5]]) { idx.push(i, j, k); idx.push(6 + i, 6 + k, 6 + j); }
  for (let i = 0; i < 6; i += 1) { const j = (i + 1) % 6; idx.push(i, 6 + i, 6 + j, i, 6 + j, j); }
  vd.indices = idx;
  const outNormals: number[] = [];
  VertexData.ComputeNormals(vd.positions, idx, outNormals);
  vd.normals = outNormals;
  vd.applyToMesh(pane);
  const crt = MeshBuilder.CreatePlane("hud-crt", { width: 0.075, height: 0.05 }, scene);
  const crtMat = new StandardMaterial("hud-crt-mat", scene);
  crtMat.diffuseColor = Color3.Black(); crtMat.specularColor = Color3.Black(); crtMat.emissiveColor = new Color3(0.03, 0.2, 0.12);
  crt.material = crtMat; crt.rotation.x = Math.PI / 2; crt.position.set(gx, bowlY - 0.008, gl.bottomZ); crt.parent = parent; out.push(crt);
  const edgeVd = new VertexData();
  edgeVd.positions = [front[4], front[3], back[3], back[4]].flat();
  edgeVd.indices = [0, 1, 2, 0, 2, 3]; edgeVd.normals = [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0];
  const edgeMesh = new Mesh("hud-pane-edge", scene); edgeVd.applyToMesh(edgeMesh);
  const edgeMat = new StandardMaterial("hud-pane-edge-mat", scene);
  edgeMat.diffuseColor = Color3.Black(); edgeMat.specularColor = Color3.Black(); edgeMat.emissiveColor = new Color3(0.5, 0.95, 0.8); edgeMat.backFaceCulling = false;
  edgeMesh.material = edgeMat; edgeMesh.parent = parent; out.push(edgeMesh);
  const tint = new PBRMaterial("hud-pane-tint", scene);
  tint.albedoColor = new Color3(0.55, 0.85, 0.8); tint.alpha = 0.22; tint.metallic = 0; tint.roughness = 0.03; tint.backFaceCulling = false;
  pane.material = tint; pane.parent = parent; out.push(pane);
  // The shroud: the top arc of the barrel the nose cuts into the cockpit. A thick wall with a rounded rear edge,
  // swept round the barrel axis in two runs either side of the HUD housing; the panel sits inside its mouth.
  const { cx: bx, cy: by, R, t, zFront, zRear } = SHROUD;
  const section: Array<[number, number]> = [[0, zFront], [0, zRear - t / 2]];
  for (let k = 1; k <= 10; k += 1) { const phi = Math.PI * (1 - k / 10); section.push([t / 2 + (t / 2) * Math.cos(phi), zRear - t / 2 + (t / 2) * Math.sin(phi)]); }
  section.push([t, zFront], [0, zFront]);
  const run = (from: number, to: number, tag: string, freeEnd: "from" | "to"): Mesh => {
    const steps = 24, zr = zRear - t / 2;
    // The free end fades away: the wall thins and slides back to its rear edge, so it dissolves into the body.
    const fade = (i: number): number => { const d = freeEnd === "from" ? i / steps : 1 - i / steps, k = Math.min(1, d / 0.15); return k * k * (3 - 2 * k); };
    const around = (u: number, z: number, i: number): Vector3 => { const a = from + (to - from) * i / steps, f = fade(i); return new Vector3(bx + (R + u * f) * Math.cos(a), by + (R + u * f) * Math.sin(a), zr + (z - zr) * f); };
    const rings = section.map(([u, z]) => Array.from({ length: steps + 1 }, (_, i) => around(u, z, i)));
    const pieces = [MeshBuilder.CreateRibbon(`panel-shroud-${tag}`, { pathArray: rings }, scene)];
    for (const i of [0, steps]) {
      const ring = section.map(([u, z]) => around(u, z, i));
      const mid = ring.reduce((acc, v) => acc.add(v), Vector3.Zero()).scale(1 / ring.length);
      pieces.push(MeshBuilder.CreateRibbon(`panel-shroud-cap-${tag}-${i}`, { pathArray: [ring, ring.map(() => mid.clone())] }, scene));
    }
    return Mesh.MergeMeshes(pieces, true, true) as Mesh;
  };
  const leftRun = run(SHROUD.endAngle.left, angleAt(SHROUD.notch.left), "left", "from");
  const rightRun = run(angleAt(SHROUD.notch.right), SHROUD.endAngle.right, "right", "to");
  const solidMesh = Mesh.MergeMeshes([leftRun, rightRun], true, true) as Mesh;
  solidMesh.name = "panel-shroud";
  const wall = new StandardMaterial("shroud-wall", scene);
  wall.diffuseColor = new Color3(0.55, 0.55, 0.57); wall.diffuseTexture = wear; wall.specularColor = new Color3(0.12, 0.12, 0.14); wall.specularPower = 16; wall.backFaceCulling = false; wall.twoSidedLighting = true;
  solidMesh.material = wall; solidMesh.receiveShadows = false; solidMesh.parent = parent;
  if (!location.search.includes("bare")) out.push(solidMesh); else solidMesh.dispose();
  // Cases the top-mounted instruments stand in, resting on the outer surface.
  let casingCount = 0;
  const housing = (name: string, cx: number, cy: number, halfW: number, halfH: number, tilt: number, round = 0.6, hoodLen = 0.032, yaw = 0, pitch = 0): void => {
    const rad = Math.min(halfW, halfH) * (0.15 + 0.3 * round), pts: Vector3[] = [];
    for (const [ox, oy, a0] of [[halfW - rad, halfH - rad, 0], [-halfW + rad, halfH - rad, 90], [-halfW + rad, -halfH + rad, 180], [halfW - rad, -halfH + rad, 270]] as const) {
      for (let k = 0; k <= 5; k += 1) { const a = (a0 + k * 18) * Math.PI / 180; pts.push(new Vector3(ox + Math.cos(a) * rad, oy + Math.sin(a) * rad, 0)); }
    }
    pts.push(pts[0].clone());
    const body = MeshBuilder.ExtrudeShape(name, { shape: pts, path: [new Vector3(0, 0, -0.025), new Vector3(0, 0, 0.025)], cap: Mesh.CAP_ALL, sideOrientation: Mesh.DOUBLESIDE }, scene);
    const ci = casingCount++, mat = pbr(`${name}-paint`, 1, 1, 1, 0.5 + (ci % 3) * 0.12, POWDER_COAT.metallic);
    mat.albedoTexture = makeWear(31 + ci * 17, ["#6f7b94", "#566379", "#7d8798", "#4d596c", "#75808f"][ci % 5], 1.4 + (ci % 4) * 0.7);
    keep(body, mat, cx, cy, -5.8085); body.rotation.set(pitch, yaw, tilt);
    // Hardware and fittings that make each casing its own: bolts, lugs, a connector with its lead, a stepped lip.
    const fit = <T extends Mesh>(m: T, material: PBRMaterial, x: number, y: number, z: number): T => { m.material = material; m.position.set(x, y, z); m.parent = body; out.push(m); return m; };
    const boltMat = pbr(`${name}-bolt`, 0.55, 0.56, 0.58, 0.45, 0.8);
    const bolt = (x: number, y: number): void => { fit(MeshBuilder.CreateCylinder(`${name}-bolt`, { diameter: 0.0075, height: 0.005, tessellation: 6 }, scene), boltMat, x, y, 0.0275).rotation.x = Math.PI / 2; };
    if (name.includes("timer")) for (const sx of [-1, 1]) for (const sy of [-1, 1]) bolt(sx * (halfW - 0.007), sy * (halfH - 0.007));
    if (name.includes("radar")) {
      fit(MeshBuilder.CreateBox(`${name}-lip`, { width: halfW * 2 + 0.014, height: halfH * 2 + 0.014, depth: 0.008 }, scene), mat, 0, 0, -0.026);
      bolt(-halfW + 0.006, halfH - 0.007); bolt(halfW - 0.006, halfH - 0.007);
    }
    if (name.includes("asi")) {
      const plug = fit(MeshBuilder.CreateBox(`${name}-plug`, { width: 0.014, height: 0.022, depth: 0.026 }, scene), pbr(`${name}-plug-mat`, 0.02, 0.02, 0.024, 0.7, 0.2), -halfW - 0.006, -halfH * 0.25, 0);
      plug.rotation.z = 0.1;
      const lead = MeshBuilder.CreateTube(`${name}-lead`, { path: [new Vector3(-halfW - 0.01, -halfH * 0.25 - 0.01, 0), new Vector3(-halfW - 0.03, -halfH * 0.25 - 0.035, 0.004), new Vector3(-halfW - 0.034, -halfH * 0.25 - 0.08, -0.004)], radius: 0.0028, tessellation: 6 }, scene);
      lead.material = plug.material; lead.parent = body; out.push(lead);
    }
    if (name.includes("psi")) for (const sx of [-0.6, 0.15]) fit(MeshBuilder.CreateCylinder(`${name}-lug`, { diameter: 0.009, height: 0.012, tessellation: 8 }, scene), boltMat, sx * halfW, halfH + 0.004, 0.005);
    if (name.includes("radar-block")) for (let n = 0; n < 7; n += 1) bolt(-halfW + 0.012 + n * (2 * halfW - 0.024) / 6, halfH - 0.004);
    // The instrument's own hood: a short collar standing proud of the face, so each dial sits in a visor.
    const loop = (hw: number, hh: number, z: number): Vector3[] => {
      const rr = Math.min(hw, hh) * (0.15 + 0.3 * round), out2: Vector3[] = [];
      for (const [ox, oy, a0] of [[hw - rr, hh - rr, 0], [-hw + rr, hh - rr, 90], [-hw + rr, -hh + rr, 180], [hw - rr, -hh + rr, 270]] as const) {
        for (let k = 0; k <= 5; k += 1) { const a = (a0 + k * 18) * Math.PI / 180; out2.push(new Vector3(ox + Math.cos(a) * rr, oy + Math.sin(a) * rr, z)); }
      }
      out2.push(out2[0].clone()); return out2;
    };
    const wall = 0.005, z0 = -0.012, z1 = z0 + hoodLen;
    const hood = MeshBuilder.CreateRibbon(`${name}-hood`, { pathArray: [loop(halfW, halfH, z0), loop(halfW, halfH, z1), loop(halfW - wall, halfH - wall, z1), loop(halfW - wall, halfH - wall, z0)], sideOrientation: Mesh.DOUBLESIDE }, scene);
    hood.material = mat; hood.position.set(cx, cy, -5.78); hood.rotation.set(pitch, yaw, tilt); hood.parent = parent; out.push(hood);
  };
  for (const [key, m] of Object.entries(TOP_MOUNTS)) {
    if (key === "psiRight" || key === "los") continue;
    if (key === "radar") {
      // One wide housing carries the small LOS dial and the radar altimeter, with a heavy overhanging hood and a row of rivets.
      const st = MOUNT_STYLE.radar, l = TOP_MOUNTS.los, left = l.x - l.r, right = m.x + m.r, mx = (left + right) / 2;
      housing("radar-block", mx, (mountY(l) + mountY(m)) / 2 + st.lift, (right - left) / 2 + st.padX, m.r + st.padY, tiltAt(mx) + st.tilt, st.round, st.hood, st.yaw, st.pitch);
      continue;
    }
    if (key === "psiLeft") {
      const st = MOUNT_STYLE.psi, r = TOP_MOUNTS.psiRight, mx = (m.x + r.x) / 2, my = (mountY(m) + mountY(r)) / 2;
      housing("psi-case", mx, my, (r.x - m.x) / 2 / Math.cos(PSI_TILT) + m.r + st.padX, m.r + st.padY, PSI_TILT, st.round, st.hood, st.yaw, st.pitch);
    } else {
      const st = MOUNT_STYLE[key as "asi" | "timer"];
      housing(`top-case-${key}`, m.x, mountY(m) + st.lift, m.r + st.padX, m.r + st.padY, tiltAt(m.x) + st.tilt, st.round, st.hood, st.yaw, st.pitch);
    }
  }
  // The terrain-warning placard that stands beside the airspeed indicator in the photographs: a small dark box with a round lens.
  { const a = TOP_MOUNTS.asi, px = a.x + a.r + 0.034, py = outerY(px) + 0.026;
    const box = MeshBuilder.CreateBox("terrain-placard", { width: 0.03, height: 0.05, depth: 0.026 }, scene);
    keep(box, pbr("terrain-placard-mat", 0.025, 0.027, 0.032, 0.7, 0.2), px, py, -5.79); box.rotation.z = tiltAt(px);
    const lens = MeshBuilder.CreateCylinder("terrain-lens", { diameter: 0.014, height: 0.01, tessellation: 14 }, scene);
    keep(lens, pbr("terrain-lens-mat", 0.5, 0.5, 0.52, 0.35, 0.8), px, py - 0.012, -5.777); lens.rotation.x = Math.PI / 2; lens.rotation.z = tiltAt(px); }
  // A soft shadow under the arc, across the upper instruments: follows the ceiling's curve.
  const gradient = new DynamicTexture("panel-shadow-gradient", { width: 8, height: 128 }, scene, false);
  const gc = gradient.getContext() as unknown as CanvasRenderingContext2D;
  const fade = gc.createLinearGradient(0, 0, 0, 128);
  fade.addColorStop(0, "rgba(0,0,0,0.88)"); fade.addColorStop(0.35, "rgba(0,0,0,0.55)"); fade.addColorStop(1, "rgba(0,0,0,0)");
  gc.fillStyle = fade; gc.fillRect(0, 0, 8, 128); gradient.hasAlpha = true; gradient.update();
  const shadow = new Mesh("panel-shadow", scene);
  const sv = new VertexData(), sp: number[] = [], suv: number[] = [], si: number[] = [], sn: number[] = [];
  for (let i = 0; i <= 24; i += 1) {
    const x = SHROUD.ends.left + (SHROUD.ends.right - SHROUD.ends.left) * i / 24, top = innerY(x);
    sp.push(x, top, -5.8104, x, top - 0.17, -5.8104); suv.push(i / 24, 0, i / 24, 1); sn.push(0, 0, 1, 0, 0, 1);
    if (i > 0) { const a = (i - 1) * 2; si.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  sv.positions = sp; sv.uvs = suv; sv.indices = si; sv.normals = sn; sv.applyToMesh(shadow);
  const sm = new StandardMaterial("panel-shadow-mat", scene);
  sm.diffuseTexture = gradient; sm.useAlphaFromDiffuseTexture = true; sm.emissiveColor = Color3.Black(); sm.specularColor = Color3.Black(); sm.backFaceCulling = false; sm.disableLighting = true;
  shadow.material = sm; shadow.parent = parent; out.push(shadow);
  // The striped handle at the front of the shroud, left side.
  const yellow = pbr("handle-yellow", 0.8, 0.62, 0.05, 0.5, 0), black = pbr("handle-black", 0.03, 0.03, 0.03, 0.6, 0);
  const from = new Vector3(-0.415, 0.86, -5.795), to = new Vector3(-0.34, 0.925, -5.77);
  for (let n = 0; n < 8; n += 1) {
    const a = Vector3.Lerp(from, to, n / 8), b = Vector3.Lerp(from, to, (n + 1) / 8 + 0.003);
    const seg = MeshBuilder.CreateTube(`handle-${n}`, { path: [a, b], radius: 0.009, tessellation: 12, cap: Mesh.CAP_ALL }, scene);
    seg.material = n % 2 ? black : yellow; seg.parent = parent; out.push(seg);
  }
  return out;
}

function buildFrames(scene: Scene, parent: TransformNode): Mesh[] {
  const paint = new PBRMaterial("cockpit-frame", scene);
  paint.albedoColor = new Color3(POWDER_COAT.r, POWDER_COAT.g, POWDER_COAT.b);
  paint.metallic = 0;
  paint.roughness = POWDER_COAT.roughness;
  paint.specularIntensity = 0.65;
  const tube = (name: string, points: number[][], radius: number): Mesh => {
    const mesh = MeshBuilder.CreateTube(name, { path: points.map(p => Vector3.FromArray(p)), radius, tessellation: 12, cap: Mesh.CAP_ALL }, scene);
    mesh.material = paint;
    mesh.parent = parent;
    return mesh;
  };
  // Pillar paths follow the creases of the model's windscreen glass.
  const bow = buildBow(scene, parent, paint);
  return [
    ...bow,
    ...buildBezels(scene, parent),
    ...buildConsole(scene, parent),
    ...buildHudAndHood(scene, parent),
    // Dark clamp feet where the bow meets the sill, hiding the loose grey blocks at its ends.
    ...[[-0.495, 0.7, -5.69], [0.435, 0.7, -5.688]].map(([x, y, z], n) => {
      const foot = MeshBuilder.CreateBox(`bow-foot-${n}`, { width: 0.05, height: 0.07, depth: 0.05 }, scene);
      foot.position.set(x, y, z); foot.material = paint; foot.parent = parent; return foot;
    }),
    // The wiper's spindle and housing, so its arm starts on the scuttle instead of in mid air.
    tube("wiper-spindle", [[0.099, 0.7, -6.7], [0.099, 0.77, -6.616]], 0.0085),
    tube("wiper-housing", [[0.099, 0.688, -6.71], [0.099, 0.74, -6.652]], 0.0185),
    tube("pillar-left", [[-0.248, 0.687, -6.699], [-0.187, 0.8, -6.565], [-0.147, 1.052, -6.189], [-0.107, 1.289, -5.812], [-0.103, 1.326, -5.806]], 0.011),
    tube("pillar-right", [[0.188, 0.687, -6.698], [0.126, 0.8, -6.565], [0.084, 1.052, -6.188], [0.042, 1.289, -5.812], [0.039, 1.326, -5.806]], 0.011),
  ];
}

/**
 * The cockpit has its own sun and sky fill, matching the world's directions, so that the canopy
 * frame and coaming cast shadows that move across the panel as the aircraft turns.
 */
function lightCockpit(scene: Scene, meshes: Mesh[], environment: RawCubeTexture): void {
  const worldSun = scene.getLightByName("sun") as DirectionalLight | null;
  const worldSky = scene.getLightByName("sky-fill");
  worldSun?.excludedMeshes.push(...meshes);
  worldSky?.excludedMeshes.push(...meshes);

  const sun = new DirectionalLight("cockpit-sun", worldSun?.direction.clone() ?? new Vector3(-0.27, -0.28, 0.92), scene);
  sun.intensity = 4.2;
  sun.diffuse = new Color3(1, 0.93, 0.82);
  sun.autoCalcShadowZBounds = true;
  const sky = new HemisphericLight("cockpit-sky", new Vector3(0, 1, 0), scene);
  sky.intensity = 0.75;
  sky.diffuse = new Color3(0.75, 0.84, 1);
  sky.groundColor = new Color3(0.22, 0.2, 0.17);
  sun.includedOnlyMeshes = meshes;
  sky.includedOnlyMeshes = meshes;

  const shadows = new ShadowGenerator(window.matchMedia("(pointer: coarse)").matches ? 1024 : 2048, sun);
  shadows.usePercentageCloserFiltering = true;
  shadows.bias = 0.002;
  shadows.normalBias = 0.02;
  for (const mesh of meshes) {
    const material = mesh.material as PBRMaterial;
    if (material.alpha < 1 || material.needAlphaBlending()) continue; // glass casts nothing
    material.environmentIntensity = 0.5;
    // A restricted sky reflection makes bare hardware readable in shade
    // without adding the same glare to painted casings or printed dials.
    const bareHardware = material.name === "console-chrome" || material.name === "ear-steel" || material.name.endsWith("-bolt");
    if (material instanceof PBRMaterial && bareHardware) {
      material.reflectionTexture = environment;
      material.environmentIntensity = 0.28;
    }
    shadows.addShadowCaster(mesh, false);
    mesh.receiveShadows = true;
  }
}

export function createPilotCockpit(scene: Scene, environment: RawCubeTexture): PilotCockpit {
  const root = new TransformNode("pilot-cockpit", scene);
  // Model frame to cockpit frame: z forward, enlarged about the eye.
  const model = new TransformNode("cockpit-model", scene);
  model.parent = root;
  model.scaling.set(SCALE, SCALE, -SCALE);
  model.position.set(-EYE.x * SCALE, -EYE.y * SCALE, EYE.z * SCALE);

  const g = SIGHT_GLASS, left = EYE.x - g.halfWidth, right = EYE.x + g.halfWidth;
  const quad = MeshBuilder.CreatePlane("sight-glass-shape", { size: 1, updatable: true }, scene);
  quad.updateVerticesData("position", [left, g.bottom, g.bottomZ, right, g.bottom, g.bottomZ, right, g.top, g.topZ, left, g.top, g.topZ]);
  quad.isVisible = false;
  quad.parent = model;

  const updaters: Array<(state: FlightState) => void> = [];
  const load = async (): Promise<void> => {
    const [result, moving] = await Promise.all([
      SceneLoader.ImportMeshAsync("", "/cockpit/", "buccaneer-cockpit.glb", scene),
      fetch("/cockpit/buccaneer-cockpit.json").then(r => r.json() as Promise<MovingPart[]>),
    ]);
    // The loader's own handedness node is replaced by ours.
    const loaderRoot = result.meshes[0];
    for (const child of loaderRoot.getChildren()) (child as TransformNode).parent = model;
    loaderRoot.dispose(true);
    for (const mesh of result.meshes) {
      if (mesh.isDisposed()) continue;
      mesh.renderingGroupId = 1; // drawn over the world, so terrain can never poke through
      mesh.alwaysSelectAsActiveMesh = true;
      mesh.isPickable = false;
    }
    // Plain grey casing paint in the model becomes the cockpit's single powder-coat finish; printed faces keep their textures.
    const seen = new Set<unknown>();
    for (const mesh of result.meshes) {
      const mat = mesh.material;
      if (!mat || seen.has(mat) || !(mat instanceof PBRMaterial) || mat.albedoTexture || mat.alpha < 1) continue;
      seen.add(mat);
      const c = mat.albedoColor;
      if (Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b) < 0.1 && c.r > 0.15 && c.r < 0.75 && (mat.metallic ?? 0) < 0.5) {
        mat.albedoColor = new Color3(POWDER_COAT.r, POWDER_COAT.g, POWDER_COAT.b); mat.metallic = POWDER_COAT.metallic; mat.roughness = POWDER_COAT.roughness;
      }
    }
    // The reference photos were taken with flash: real panels are a muted, darker grey under the shroud.
    // Panel paint: navy grey, dull and dusty, with years of grime worked into the printed textures themselves.
    const animated = new Set(result.meshes.filter(m => m.name.startsWith("speed_display/") || m.name.startsWith("attitude_rb/")).map(m => m.material));
    let grimeSeed = 23;
    const done = new Map<unknown, Texture>();
    const bytesOf = new Map<unknown, { bytes: Uint8ClampedArray; width: number; height: number } | null>();
    const read = async (src: Texture): Promise<{ bytes: Uint8ClampedArray; width: number; height: number } | null> => {
      if (bytesOf.has(src)) return bytesOf.get(src) ?? null;
      let found: { bytes: Uint8ClampedArray; width: number; height: number } | null = null;
      try {
        const size = src.getSize();
        const pixels = await Promise.race([src.readPixels(), new Promise<null>(resolve => setTimeout(() => resolve(null), 4000))]);
        if (pixels && size.width * size.height * 4 <= pixels.byteLength) {
          const bytes = new Uint8ClampedArray(size.width * size.height * 4); bytes.set(new Uint8Array(pixels.buffer as ArrayBuffer, pixels.byteOffset, bytes.length));
          found = { bytes, width: size.width, height: size.height };
        }
      } catch { /* leave it unreadable */ }
      bytesOf.set(src, found);
      return found;
    };
    // Light painted surrounds and panels are brought to the one body colour; black dial faces stay black.
    const isPaint = (body: number): boolean => body >= 70;
    for (const mat of new Set(result.meshes.map(m => m.material))) {
      if (!(mat instanceof PBRMaterial) || mat.alpha < 1) continue;
      if ((mat.metallic ?? 0) < 0.4) { mat.roughness = Math.max(mat.roughness ?? 0.6, 0.7); mat.metallic = Math.min(mat.metallic ?? 0, 0.25); } // painted metal stays dull; chrome keeps its shine
      const src = mat.albedoTexture as Texture | null;
      if (!src) continue;
      mat.albedoColor = new Color3(NAVY_GREY.r, NAVY_GREY.g, NAVY_GREY.b);
      const raw = await read(src);
      if (!raw) continue;
      const body = bodyLuma(raw.bytes);
      if (animated.has(mat) || src.hasAlpha) {
        // These textures move or are see-through, so they cannot be re-baked: tint them to the same body colour instead.
        // (These catch more light than the baked ones, hence the 0.72.)
        if (isPaint(body)) mat.albedoColor = new Color3(Math.min(1, 0.72 * PAINT_BODY.r / body), Math.min(1, 0.72 * PAINT_BODY.g / body), Math.min(1, 0.72 * PAINT_BODY.b / body));
        continue;
      }
      let dirty = done.get(src);
      if (!dirty) {
        const { width, height } = raw, bytes = new Uint8ClampedArray(raw.bytes);
        grimeSeed += 37; // every panel gets its own dirt
        if (isPaint(body)) normaliseToPaint(bytes, PAINT_BODY);
        addCreviceDirt(bytes, width, height, isPaint(body) ? 0.85 : 0.5); addMottle(bytes, width, height, grimeSeed + 3, isPaint(body) ? 0.5 : 0.3);
        const cv = document.createElement("canvas"); cv.width = width; cv.height = height;
        const cg = cv.getContext("2d")!;
        cg.putImageData(new ImageData(bytes, width, height), 0, 0);
        const grime = document.createElement("canvas"); grime.width = grime.height = 512;
        paintGrime(grime.getContext("2d")!, 512, 512, grimeSeed, 2.5 + (grimeSeed % 5) * 0.7, true);
        cg.globalCompositeOperation = "overlay"; cg.globalAlpha = 1;
        for (let ty = 0; ty < 2; ty += 1) for (let tx = 0; tx < 2; tx += 1) cg.drawImage(grime, tx * cv.width / 2, ty * cv.height / 2, cv.width / 2, cv.height / 2);
        dirty = new Texture(cv.toDataURL("image/png"), scene, false, false, src.samplingMode);
        dirty.wrapU = src.wrapU; dirty.wrapV = src.wrapV; dirty.uScale = src.uScale; dirty.vScale = src.vScale; dirty.uOffset = src.uOffset; dirty.vOffset = src.vOffset;
        done.set(src, dirty);
      }
      mat.albedoTexture = dirty;
      if (isPaint(body)) mat.albedoColor = new Color3(1, 1, 1);
    }
    const frames = [...buildFrames(scene, model), ...buildPanelPlate(scene, model), ...buildGaugeEars(scene, model)];
    const dials = buildDials(scene, model);
    updaters.push(dials.update);
    frames.push(...dials.meshes.filter(m => m.material));
    for (const frame of frames) { frame.renderingGroupId = 1; frame.alwaysSelectAsActiveMesh = true; frame.isPickable = false; }
    lightCockpit(scene, [...frames, ...result.meshes.filter((m): m is Mesh => m instanceof Mesh && !m.isDisposed() && m.getTotalVertices() > 0)], environment);
    const nodes = [...result.meshes, ...result.transformNodes].filter(n => !n.isDisposed());
    for (const node of nodes.filter(n => n.name.startsWith("speed_display/scale_background"))) {
      const meshes = node instanceof Mesh ? [node] : node.getChildMeshes();
      for (const mesh of meshes) {
        const material = mesh.material?.clone(`${mesh.name}-material`) as PBRMaterial | undefined;
        const texture = material?.albedoTexture?.clone() as Texture | undefined;
        if (!material || !texture) continue;
        material.albedoTexture = texture;
        mesh.material = material;
        updaters.push(s => { texture.uOffset = interpolate(ASI_STRIP, s.indicatedAirspeedKnots); });
      }
    }
    // Main attitude indicator: a roller-blind disc the original leaves still. It rolls with the
    // horizon and its picture scrolls with pitch (white sky above, black ground below).
    for (const node of nodes.filter(n => n.name.startsWith("attitude_rb/face#"))) {
      const mesh = node instanceof Mesh ? node : node.getChildMeshes()[0] as Mesh;
      const material = mesh.material?.clone("horizon-material") as PBRMaterial | undefined;
      const texture = material?.albedoTexture?.clone() as Texture | undefined;
      if (!material || !texture) continue;
      material.albedoTexture = texture;
      mesh.material = material;
      const centre = new Vector3(-0.093, 0.735, -5.815), axis = new Vector3(0, 0, 1);
      updaters.push(s => {
        const rotation = Quaternion.RotationAxis(axis, s.rollRadians);
        const matrix = new Matrix();
        Matrix.FromQuaternionToRef(rotation, matrix);
        node.rotationQuaternion = rotation;
        node.position.copyFrom(centre.subtract(Vector3.TransformCoordinates(centre, matrix)));
        texture.vOffset = -clamp(s.pitchRadians * DEG, -23, 23) * 0.01;
      });
    }
    const named = (name: string): TransformNode[] => nodes.filter(n => n.name === name);

    /** Rotate a part about a point and axis given in the model frame. */
    const turner = (node: TransformNode, centre: Vector3, axis: Vector3): ((degrees: number) => void) => (degrees) => {
      const rotation = Quaternion.RotationAxis(axis, degrees / DEG);
      const matrix = new Matrix();
      Matrix.FromQuaternionToRef(rotation, matrix);
      node.rotationQuaternion = rotation;
      node.position.copyFrom(centre.subtract(Vector3.TransformCoordinates(centre, matrix)));
    };

    // Control column: roll turns it and pitch slides it, as the original's animation has it.
    const column = moving.filter(entry => entry.property.startsWith("controls/flight/") && entry.parts[0].startsWith("stick/"));
    const roll = column.find(entry => entry.kind === "rotate");
    const slide = column.find(entry => entry.kind === "translate");
    if (roll && slide) {
      const centre = Vector3.FromArray(roll.centre), spin = Vector3.FromArray(roll.axis), along = Vector3.FromArray(slide.axis);
      for (const node of roll.parts.flatMap(named)) {
        const turn = turner(node, centre, spin);
        updaters.push(s => {
          turn(35 * s.aileron);
          node.position.addInPlace(along.scale(0.05 * s.elevator));
        });
      }
    }
    for (const entry of moving) {
      if (entry.kind !== "rotate" || entry.parts[0].startsWith("stick/")) continue;
      for (const part of entry.parts) {
        for (const node of named(part)) {
          if (part.startsWith("asi/Needle") || part.startsWith("standby_heading_indicator/")) { node.setEnabled(false); continue; } // rebuilt on the shroud
          const turn = turner(node, Vector3.FromArray(entry.centre), Vector3.FromArray(entry.axis));
          const read = READINGS[entry.property];
          if (read) updaters.push(s => turn(read(s, part)));
        }
      }
    }
  };
  load().catch(error => console.error("Cockpit model failed to load", error));

  let sinceUpdate = 1;
  return {
    root,
    glass: quad,
    update: (state, seconds) => {
      sinceUpdate += seconds;
      if (sinceUpdate < 1 / 60) return;
      sinceUpdate = 0;
      for (const apply of updaters) apply(state);
    },
  };
}
