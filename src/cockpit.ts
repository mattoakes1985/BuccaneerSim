/**
 * Buccaneer S.2B pilot's cockpit: the FlightGear model by Vivian Meazza et al (GPL-2.0, see
 * public/cockpit), converted by scripts/build-cockpit.py. The instruments that are driven here use
 * the calibrations from the original's animation files; the rest are static.
 */
import { fetchAsset, loadAsset } from "./assetUrls";
import { addCreviceDirt, addMottle, bodyLuma, normaliseToPaint } from "./weather";
import { CASE, MOUNT_STYLE, POWDER_COAT, PSI_TILT, SHROUD, TOP_MOUNTS, WINDSCREEN_ARCH, angleAt, coamingCase, innerY, mountY, outerY, tiltAt, windscreenWing } from "./shroud";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import "@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent";
import { buildDials, paintPanelDialContacts, type MountedDial } from "./dials";
import { BACK_PANEL_Z, ENGINE_COLUMNS, ENGINE_ROWS, FITTED_PANEL_Z, buildCockpitLayout, usesDetailedCockpit } from "./cockpitLayout";
import { WINDSCREEN_PROFILE } from "./windscreenProfile";
import { buildCockpitWarnings } from "./cockpitWarnings";
import type { Alerts } from "./cockpitAlerts";
import { SIGHT_GLASS_ALPHA, sightGlassSlab } from "./sightGlass";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Curve3 } from "@babylonjs/core/Maths/math.path";
import { ImportMeshAsync } from "@babylonjs/core/Loading/sceneLoader";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { RawCubeTexture } from "@babylonjs/core/Materials/Textures/rawCubeTexture";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import "@babylonjs/loaders/glTF";
import { FLAP_SETTINGS, type FlightState } from "./simulation";

/** Everything is enlarged about the eye so it stays beyond the near clip plane; the view is unchanged. */
export const SCALE = 20;
/** Pilot's eye in the model's own frame (x right, y up, z aft), metres. */
// The model's cockpit centreline is a little to the left of its origin.
export const EYE = { x: -0.033, y: 1.16, z: -5.3 };
/** The sight glass and the symbology mask share the same six corners in model metres. */
const SIGHT_GLASS = { halfWidth: 0.062, bottom: 1.03, top: 1.195, bottomZ: -5.8, topZ: -5.73 };
function sightGlassOutline(): number[][] {
  const g = SIGHT_GLASS, left = EYE.x - g.halfWidth, right = EYE.x + g.halfWidth, cut = .022;
  const at = (x: number, t: number): number[] => [x, g.bottom + (g.top - g.bottom) * t, g.bottomZ + (g.topZ - g.bottomZ) * t];
  return [at(left, 0), at(right, 0), at(right, .8), at(right - cut, 1), at(left + cut, 1), at(left, .8)];
}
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

/** Drawn over the world, so terrain can never poke through. Nothing but the cockpit uses this group. */
export const COCKPIT_GROUP = 1;

export interface PilotCockpit {
  /** Stays at the scene origin and only turns with the airframe. */
  root: TransformNode;
  /** The pilot's eye relative to the root. Draws the cockpit in place of the world camera. */
  eye: FreeCamera;
  /** The sight's combining glass, whose screen outline clips the sight symbology. */
  glass: Mesh;
  /** The model's own frame, for the parts behind the pilot. */
  model?: TransformNode;
  update: (state: FlightState, seconds: number, alerts?: Alerts) => void;
}

/**
 * Draw the cockpit around the origin instead of at the aircraft's place on the map.
 * GPU positions are single precision, good to only a millimetre or two 16 km out. At arm's
 * length that shifts edges, print and shadows by visible amounts as the aircraft moves.
 */
export function createCockpitEye(scene: Scene): FreeCamera {
  const eye = new FreeCamera("cockpit-eye", Vector3.Zero(), scene, false);
  let world: Scene["activeCamera"] = null;
  const use = (camera: Scene["activeCamera"]): void => {
    scene.activeCamera = camera;
    scene.updateTransformMatrix();
    // Some WebGL2 drivers have no shared scene buffer and bind the view with each material.
    if (scene.getSceneUniformBuffer().useUbo) scene.finalizeSceneUbo();
    scene.resetCachedMaterial();
  };
  scene.onBeforeRenderingGroupObservable.add(() => {
    const camera = scene.activeCamera;
    // The shadow pass draws this group too, from the light rather than the camera.
    if (!camera || scene.getViewMatrix() !== camera.getViewMatrix()) return;
    world = camera;
    eye.fov = camera.fov;
    eye.minZ = camera.minZ;
    eye.maxZ = camera.maxZ;
    use(eye);
  }, 1 << COCKPIT_GROUP);
  scene.onAfterRenderingGroupObservable.add(() => {
    if (!world) return;
    use(world);
    world = null;
  }, 1 << COCKPIT_GROUP);
  return eye;
}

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
function buildGaugeEars(scene: Scene, parent: TransformNode, layout: boolean): Mesh[] {
  const seat = layout ? FITTED_PANEL_Z : SHROUD.panelZ - .003;
  const out: Mesh[] = [];
  const steel = new PBRMaterial("ear-steel", scene); steel.albedoColor = new Color3(0.32, 0.34, 0.37); steel.metallic = 0.7; steel.roughness = 0.5;
  const cap = new PBRMaterial("ear-cap", scene); cap.albedoColor = new Color3(0.15, 0.16, 0.18); cap.metallic = 0.3; cap.roughness = 0.6;
  const engine = [ENGINE_ROWS.jpt, ENGINE_ROWS.rpm, ENGINE_ROWS.spool].flatMap(y => ENGINE_COLUMNS.map(x => [x, y]));
  engine.forEach(([cx, cy], i) => {
    const flip = i % 2 === 0 ? 1 : -1;
    for (const [dx, dy, d] of [[-0.027 * flip, 0.021, 0.011], [0.026 * flip, -0.021, 0.009]]) {
      const base = MeshBuilder.CreateCylinder("ear-base", { diameter: d, height: 0.007, tessellation: 10 }, scene);
      base.material = steel; base.position.set(cx + (layout ? .85 * dx : dx), cy + dy, seat + .0085); base.rotation.x = Math.PI / 2; base.parent = parent; out.push(base);
      const top = MeshBuilder.CreateCylinder("ear-top", { diameter: d * 0.6, height: 0.004, tessellation: 8 }, scene);
      top.material = cap; top.position.set(cx + (layout ? .85 * dx : dx), cy + dy, seat + .0115); top.rotation.x = Math.PI / 2; top.parent = parent; out.push(top);
    }
  });
  return out;
}

const PANEL_LEFT = -0.7, PANEL_RIGHT = 0.66, PANEL_BOTTOM = 0.5, PANEL_TOP = 1.03;

function paintPanelPlate(scene: Scene): DynamicTexture {
  const W = 1376, H = 848;
  const texture = new DynamicTexture("panel-plate", { width: W, height: H }, scene, true);
  const g = texture.getContext() as unknown as CanvasRenderingContext2D;
  const px = (x: number): number => (x - PANEL_LEFT) / (PANEL_RIGHT - PANEL_LEFT) * W, py = (y: number): number => (PANEL_TOP - y) / (PANEL_TOP - PANEL_BOTTOM) * H;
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
  paintPanelDialContacts(g, px, py);
  // Put the coaming's shade on the plate rather than on a second nearly
  // coplanar surface over the printed markings.
  for (let x = 0; x < W; x++) {
    const top = py(innerY(PANEL_LEFT + (PANEL_RIGHT - PANEL_LEFT) * x / W));
    const gradient = g.createLinearGradient(0, top, 0, top + H * 0.32);
    gradient.addColorStop(0, "rgba(0,0,0,0.55)");
    gradient.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gradient;
    g.fillRect(x, top, 1, H * 0.32);
  }
  texture.update();
  return texture;
}

function buildPanelPlate(scene: Scene, parent: TransformNode, layout: boolean): Mesh[] {
  const arc: number[][] = [];
  for (let x = SHROUD.ends.left; x <= SHROUD.ends.right + 1e-9; x += 0.04) arc.push([x, innerY(x)]);
  const top = [[-0.66, 0.5], ...arc, [0.62, 0.5]];
  // The panel's lower edge is raised across the middle, leaving the footwell open beneath it, as in the photographs.
  const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const bottomY = (x: number): number => 0.5 + 0.145 * smooth(-0.42, -0.38, x) * (1 - smooth(0.4, 0.44, x));
  const edge = Curve3.CreateCatmullRomSpline(top.map(([x, y]) => new Vector3(x, y, layout ? BACK_PANEL_Z : -5.8115)), 8, false).getPoints();
  const plate = new Mesh("panel-plate", scene);
  const vd = new VertexData(), positions: number[] = [], uv: number[] = [], indices: number[] = [], normals: number[] = [];
  edge.forEach((p, i) => {
    positions.push(p.x, bottomY(p.x), p.z, p.x, p.y, p.z);
    uv.push((p.x - PANEL_LEFT) / (PANEL_RIGHT - PANEL_LEFT), (bottomY(p.x) - PANEL_BOTTOM) / (PANEL_TOP - PANEL_BOTTOM), (p.x - PANEL_LEFT) / (PANEL_RIGHT - PANEL_LEFT), (p.y - PANEL_BOTTOM) / (PANEL_TOP - PANEL_BOTTOM));
    normals.push(0, 0, -1, 0, 0, -1);
    if (i > 0) { const a = (i - 1) * 2; indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  });
  vd.positions = positions; vd.uvs = uv; vd.indices = indices; vd.normals = normals;
  vd.applyToMesh(plate);
  const mat = new PBRMaterial("panel-plate-mat", scene);
  mat.albedoTexture = paintPanelPlate(scene);
  mat.albedoColor = Color3.White();
  mat.roughness = 0.78;
  mat.metallic = 0.05;
  mat.backFaceCulling = false;
  if (layout) mat.specularIntensity = .28;
  plate.material = mat; plate.parent = parent;
  return [plate];
}

/** The sight's black tube housing and its combining glass, and the shade over the instrument panel. */
function buildHudAndHood(scene: Scene, parent: TransformNode, mounts: Map<number, MountedDial>, layout: boolean, authored: boolean): Mesh[] {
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
  const wear = authored ? null : makeWear(11, "#6f7b94", 1.8);
  if (wear) {
    satin.albedoTexture = wear;
    satin.albedoColor = Color3.White();
  } else {
    satin.albedoColor = new Color3(.025, .029, .027);
    satin.roughness = .64;
    satin.specularIntensity = .23;
  }
  const shade = pbr("panel-shade", 0.03, 0.033, 0.037, 0.6, 0.2);
  shade.unlit = true;
  shade.backFaceCulling = false;
  const out: Mesh[] = [];
  const keep = <T extends Mesh>(mesh: T, material: PBRMaterial, x: number, y: number, z: number): T => {
    mesh.material = material; mesh.position.set(x, y, z); mesh.parent = parent; out.push(mesh); return mesh;
  };
  const gl = SIGHT_GLASS, gx = EYE.x;
  if (!authored) {
    // The sight head, after the museum photographs: a fat black padded block facing the pilot, a steel bowl behind it
    // that the glass rises out of, and a thin dark frame round the glass. Everything is one solid assembly on the shroud.
    const steel = pbr("hud-steel", 0.9, 0.9, 0.92, 0.6, 0.6); steel.albedoTexture = wear; steel.albedoColor = new Color3(0.7, 0.72, 0.76);
    // The big black padded block in front of the glass base, as in the museum photographs: matt black, soft rounded edges.
    const rubber = pbr("hud-pad", layout ? .012 : .03, layout ? .014 : .031, layout ? .019 : .036, 0.88, 0);
    // Tapered: wide where it meets the shroud, narrower at the top, with soft corners.
    const rr = (hwBot: number, hwTop: number, hh: number, rad: number): Vector3[] => {
      const pts: Vector3[] = [];
      for (const [ox, oy, a0] of [[hwTop - rad, hh - rad, 0], [-hwTop + rad, hh - rad, 90], [-hwBot + rad, -hh + rad, 180], [hwBot - rad, -hh + rad, 270]] as const) {
        for (let k = 0; k <= 6; k += 1) { const a = (a0 + 90 * k / 6) * Math.PI / 180; pts.push(new Vector3(ox + Math.cos(a) * rad, oy + Math.sin(a) * rad, 0)); }
      }
      pts.push(pts[0].clone()); return pts;
    };
    const padTop = gl.bottom - 0.014, padBottom = layout ? 0.936 : 0.948;
    const pad = MeshBuilder.ExtrudeShape("hud-pad", { shape: rr(0.078, 0.062, (padTop - padBottom) / 2, 0.02), path: [new Vector3(0, 0, -0.04), new Vector3(0, 0, layout ? 0.087 : 0.018)], cap: Mesh.CAP_ALL, sideOrientation: Mesh.DOUBLESIDE }, scene);
    keep(pad, rubber, gx, (padTop + padBottom) / 2, gl.bottomZ + 0.004);
    // Steel bowl on top of the pad that the glass rises from, with a dark lens inside.
    const bowl = MeshBuilder.CreateCylinder("hud-bowl", { diameter: 0.098, height: 0.016, tessellation: 28 }, scene);
    keep(bowl, steel, gx, padTop + 0.002, gl.bottomZ + 0.004);
    keep(MeshBuilder.CreateCylinder("hud-bowl-lens", { diameter: 0.078, height: 0.004, tessellation: 28 }, scene), pbr("hud-bowl-glass", 0.01, 0.03, 0.035, 0.1, 0.5), gx, padTop + 0.011, gl.bottomZ + 0.004);
    // Two slim posts carry the glass; nothing surrounds it. Each stands on a small base plate on the shroud.
    const slope = Math.atan2(gl.topZ - gl.bottomZ, gl.top - gl.bottom);
    for (const side of [-1, 1]) {
      const x = gx + side * (gl.halfWidth - 0.006);
      keep(MeshBuilder.CreateCylinder("hud-post-base", { diameter: 0.026, height: 0.008, tessellation: 14 }, scene), steel, x, gl.bottom - 0.034, gl.bottomZ + 0.004);
      const post = keep(MeshBuilder.CreateBox("hud-post", { width: 0.008, height: 0.06, depth: 0.008 }, scene), steel, x, gl.bottom - 0.004, gl.bottomZ + 0.002);
      post.rotation.x = -slope;
      keep(MeshBuilder.CreateBox("hud-clamp", { width: 0.016, height: 0.022, depth: 0.014 }, scene), steel, x, gl.bottom + 0.012, gl.bottomZ + 0.004).rotation.x = -slope;
    }
    if (layout) {
      const casting = pbr("sight-casting", .033, .041, .050, .83, .06);
      const mount = pbr("sight-mounts", .073, .089, .100, .77, .12);
      const metal = pbr("sight-fasteners", .18, .19, .18, .72, .27);
      const box = (name: string, w: number, h: number, d: number, x: number, y: number, z: number, material: PBRMaterial) =>
        keep(MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene), material, x, y, z);
      const bracket = box("sight-projector-base", .123, .054, .121, gx, .935, -5.756, casting);
      bracket.rotation.x = -.12;
      const cover = box("sight-projector-face", .103, .036, .013, gx, .944, -5.689, casting);
      cover.rotation.x = -.12;
      for (const side of [-1, 1]) {
        const foot = gx + side * .075;
        box("sight-mount-foot", .024, .013, .049, foot, .968, -5.711, mount);
        box("sight-mount-upright", .010, .069, .022, foot, .997, -5.707, mount);
        box("sight-mount-bridge", .012, .012, .091, foot, 1.037, -5.745, mount);
        const shaft = keep(MeshBuilder.CreateCylinder("sight-pivot", { diameter: .022, height: .027, tessellation: 12 }, scene),
          metal, foot, 1.034, -5.781);
        shaft.rotation.z = Math.PI / 2;
        const screw = keep(MeshBuilder.CreateCylinder("sight-face-screw", { diameter: .010, height: .005, tessellation: 8 }, scene),
          metal, gx + side * .038, .948, -5.679);
        screw.rotation.x = Math.PI / 2;
      }
      for (const [dx, size] of [[-.023,.016],[.004,.011],[.024,.014]]) {
        const knob = keep(MeshBuilder.CreateCylinder("sight-adjustment", { diameter: size, height: .012, tessellation: 12 }, scene),
          mount, gx + dx, .931, -5.675);
        knob.rotation.x = Math.PI / 2;
      }
    }
  }
  // The combining glass: a flip-up pane with cut top corners, leaning towards the pilot, with no frame.
  const g = SIGHT_GLASS, outline = sightGlassOutline();
  const pane = new Mesh("hud-pane", scene);
  const facing = new Vector3(0, g.bottomZ - g.topZ, g.top - g.bottom).normalize(), nrm = facing.scale(.007);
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
  if (authored) {
    Object.assign(vd, sightGlassSlab(outline, facing.asArray()));
    pane.hasVertexAlpha = true;
  }
  vd.applyToMesh(pane);
  if (!authored) {
    const crt = MeshBuilder.CreatePlane("hud-crt", { width: 0.075, height: 0.05 }, scene);
    const crtMat = new StandardMaterial("hud-crt-mat", scene);
    crtMat.diffuseColor = Color3.Black(); crtMat.specularColor = Color3.Black(); crtMat.emissiveColor = new Color3(0.03, 0.2, 0.12);
    crt.material = crtMat; crt.rotation.x = Math.PI / 2; crt.position.set(gx, gl.bottom - .020, gl.bottomZ); crt.parent = parent; out.push(crt);
  }
  if (!authored) {
    const edgeVd = new VertexData();
    edgeVd.positions = [front[4], front[3], back[3], back[4]].flat();
    edgeVd.indices = [0, 1, 2, 0, 2, 3]; edgeVd.normals = [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0];
    const edgeMesh = new Mesh("hud-pane-edge", scene); edgeVd.applyToMesh(edgeMesh);
    const edgeMat = new StandardMaterial("hud-pane-edge-mat", scene);
    edgeMat.diffuseColor = Color3.Black(); edgeMat.specularColor = Color3.Black();
    edgeMat.emissiveColor = layout ? new Color3(.13, .28, .24) : new Color3(.5, .95, .8);
    edgeMat.backFaceCulling = false;
    edgeMesh.material = edgeMat; edgeMesh.parent = parent; out.push(edgeMesh);
  }
  const tint = new PBRMaterial(authored ? "sight-combiner" : "hud-pane-tint", scene);
  tint.albedoColor = new Color3(0.55, 0.85, 0.8); tint.alpha = layout ? .13 : .22; tint.metallic = 0; tint.roughness = 0.03; tint.backFaceCulling = false;
  if (authored) {
    tint.albedoColor = Color3.White(); // tinted per vertex, so the cut edge can be denser than the faces
    tint.alpha = SIGHT_GLASS_ALPHA;
    tint.roughness = .19;
    tint.specularIntensity = .15;
  }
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
  if (layout) {
    wall.diffuseColor = new Color3(.35, .37, .40);
    wall.specularColor = new Color3(.027, .029, .034);
  }
  if (authored) {
    wall.diffuseColor = new Color3(.057, .065, .065);
    wall.specularColor = new Color3(.014, .015, .015);
  }
  solidMesh.material = wall; solidMesh.receiveShadows = false; solidMesh.parent = parent;
  if (!location.search.includes("bare")) out.push(solidMesh); else solidMesh.dispose();
  // Cases the top-mounted instruments stand in, resting on the outer surface.
  const housing = (name: string, cx: number, cy: number, halfW: number, halfH: number, tilt: number,
    style: typeof MOUNT_STYLE[keyof typeof MOUNT_STYLE], instruments: readonly { x: number; r: number }[]): void => {
    const lip = .0035, faceZ = CASE.face, brimZ = layout ? CASE.rim : .0165 + style.hood;
    const seated = layout ? coamingCase(name === "radar-block" ? "radar" : name === "psi-case" ? "psi" : name === "top-case-asi" ? "asi" : "timer") : undefined;
    if (seated) ({ tilt, halfW, halfH } = seated);
    const backZ = seated?.back ?? -.025;

    const loop = (w: number, h: number, z: number) => {
      const radius = Math.min(w, h) * (0.15 + 0.3 * style.round);
      const points: Vector3[] = [];
      for (const [x, y, start] of [[w - radius, h - radius, 0], [-w + radius, h - radius, 90], [-w + radius, -h + radius, 180], [w - radius, -h + radius, 270]]) {
        for (let i = 0; i <= 5; i++) {
          const angle = (start + i * 18) * Math.PI / 180;
          points.push(new Vector3(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius, z));
        }
      }
      points.push(points[0].clone());
      return points;
    };
    const rear = loop(halfW, halfH, backZ);
    const face = loop(halfW - lip, halfH - lip, faceZ);
    // The outer body rolls over the hood rim and ends at the recessed
    // faceplate. These surfaces meet at edges and never overlap.
    const shell = MeshBuilder.CreateRibbon(`${name}-shell`, { sideOrientation: Mesh.DOUBLESIDE,
      pathArray: [rear, loop(halfW, halfH, brimZ), loop(halfW - lip, halfH - lip, brimZ), face] }, scene);
    const cap = (edge: Vector3[], z: number, front: boolean) => {
      const mesh = new Mesh(`${name}-${front ? "fascia" : "back"}`, scene);
      const data = new VertexData();
      data.positions = [0, 0, z, ...edge.flatMap(point => [point.x, point.y, z])];
      data.uvs = [0.5, 0.5, ...edge.flatMap(point => [0.5 + 0.5 * point.x / halfW, 0.5 + 0.5 * point.y / halfH])];
      data.normals = Array.from({ length: edge.length + 1 }, () => [0, 0, front ? 1 : -1]).flat();
      data.indices = [];
      for (let i = 1; i < edge.length; i++) {
        if (front) data.indices.push(0, i + 1, i);
        else data.indices.push(0, i, i + 1);
      }
      data.applyToMesh(mesh);
      return mesh;
    };
    const body = Mesh.MergeMeshes([shell, cap(rear, backZ, false), cap(face, faceZ, true)], true, true)!;
    body.name = name;
    const mat = satin;
    mat.backFaceCulling = false;
    keep(body, mat, seated?.x ?? cx, seated?.y ?? cy, seated?.z ?? -5.8085);
    body.rotation.set(layout ? CASE.pitch : style.pitch, seated?.yaw ?? style.yaw, tilt);

    const cos = Math.cos(tilt), sin = Math.sin(tilt);
    for (const instrument of instruments) {
      if (seated) {
        const key = (Object.keys(TOP_MOUNTS) as (keyof typeof TOP_MOUNTS)[]).find(k => TOP_MOUNTS[k].x === instrument.x)!;
        mounts.set(instrument.x, { parent: body, x: seated.dials[key]!, y: 0, z: faceZ + 0.004, roll: -tilt });
        continue;
      }
      const x = instrument.x - cx, y = mountY(instrument) + style.lift - cy;
      mounts.set(instrument.x, { parent: body, x: x * cos + y * sin, y: y * cos - x * sin, z: faceZ + 0.004 });
    }
    // Hardware and fittings that make each casing its own: bolts, lugs, a connector with its lead, a stepped lip.
    const fit = <T extends Mesh>(m: T, material: PBRMaterial, x: number, y: number, z: number): T => { m.material = material; m.position.set(x, y, z); m.parent = body; out.push(m); return m; };
    const boltMat = authored ? pbr("coaming-oxidised-fastener", .11, .095, .072, .69, .30)
      : pbr(`${name}-bolt`, .55, .56, .58, .45, .8);
    const bolt = (x: number, y: number): void => {
      const boltHead = MeshBuilder.CreateCylinder(`${name}-bolt`,
        { diameter: authored ? .0045 : .0075, height: authored ? .0025 : .005, tessellation: 8 }, scene);
      fit(boltHead, boltMat, x, y, authored ? .023 : .0275).rotation.x = Math.PI / 2;
    };
    if (name.includes("timer")) for (const sx of [-1, 1]) for (const sy of [-1, 1]) bolt(sx * (halfW - 0.007), sy * (halfH - 0.007));
    if (name.includes("radar")) {
      bolt(-halfW + 0.006, halfH - 0.007); bolt(halfW - 0.006, halfH - 0.007);
    }
    if (name.includes("asi")) {
      const plug = fit(MeshBuilder.CreateBox(`${name}-plug`, { width: 0.014, height: 0.022, depth: 0.026 }, scene), pbr(`${name}-plug-mat`, 0.02, 0.02, 0.024, 0.7, 0.2), -halfW - 0.006, -halfH * 0.25, 0);
      plug.rotation.z = 0.1;
      const lead = MeshBuilder.CreateTube(`${name}-lead`, { path: [new Vector3(-halfW - 0.01, -halfH * 0.25 - 0.01, 0), new Vector3(-halfW - 0.03, -halfH * 0.25 - 0.035, 0.004), new Vector3(-halfW - 0.034, -halfH * 0.25 - 0.08, -0.004)], radius: 0.0028, tessellation: 6 }, scene);
      lead.material = plug.material; lead.parent = body; out.push(lead);
    }
    if (name.includes("psi")) for (const sx of [-0.6, 0.15]) fit(MeshBuilder.CreateCylinder(`${name}-lug`, { diameter: 0.009, height: 0.012, tessellation: 8 }, scene), boltMat, sx * halfW, halfH + 0.004, 0.005);
    if (!authored && name.includes("radar-block")) for (let n = 0; n < 7; n += 1) bolt(-halfW + 0.012 + n * (2 * halfW - 0.024) / 6, halfH - 0.004);
  };
  for (const [key, m] of Object.entries(TOP_MOUNTS)) {
    if (key === "psiRight" || key === "los") continue;
    if (key === "radar") {
      // One wide housing carries the small LOS dial and the radar altimeter, with a heavy overhanging hood and a row of rivets.
      const st = MOUNT_STYLE.radar, l = TOP_MOUNTS.los, left = l.x - l.r, right = m.x + m.r, mx = (left + right) / 2;
      housing("radar-block", mx, (mountY(l) + mountY(m)) / 2 + st.lift, (right - left) / 2 + st.padX, m.r + st.padY, tiltAt(mx) + st.tilt, st, [l, m]);
      continue;
    }
    if (key === "psiLeft") {
      const st = MOUNT_STYLE.psi, r = TOP_MOUNTS.psiRight, mx = (m.x + r.x) / 2, my = (mountY(m) + mountY(r)) / 2;
      housing("psi-case", mx, my, (r.x - m.x) / 2 / Math.cos(PSI_TILT) + m.r + st.padX, m.r + st.padY, PSI_TILT, st, [m, r]);
    } else {
      const st = MOUNT_STYLE[key as "asi" | "timer"];
      housing(`top-case-${key}`, m.x, mountY(m) + st.lift, m.r + st.padX, m.r + st.padY, tiltAt(m.x) + st.tilt, st, [m]);
    }
  }
  // The terrain-warning placard that stands beside the airspeed indicator in the photographs: a small dark box with a round lens.
  {
    const seated = layout ? coamingCase("placard") : undefined, a = TOP_MOUNTS.asi, along = a.x + a.r + .034;
    const px = seated?.x ?? along, py = seated?.y ?? outerY(along) + .026, tilt = seated?.tilt ?? tiltAt(along), depth = layout ? -5.822 : -5.79;
    const box = MeshBuilder.CreateBox("terrain-placard", { width: layout ? .024 : .030, height: 0.05, depth: 0.026 }, scene);
    keep(box, pbr("terrain-placard-mat", 0.025, 0.027, 0.032, 0.7, 0.2), px, py, depth); box.rotation.z = tilt;
    const lens = MeshBuilder.CreateCylinder("terrain-lens", { diameter: 0.014, height: 0.01, tessellation: 14 }, scene);
    keep(lens, pbr("terrain-lens-mat", 0.5, 0.5, 0.52, 0.35, 0.8), px + Math.sin(tilt) * .003, py - Math.cos(tilt) * .003, depth + .013); lens.rotation.x = Math.PI / 2;
  }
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

function buildCurvedWindscreen(scene: Scene, parent: TransformNode, paint: PBRMaterial): Mesh[] {
  const [port, starboard] = WINDSCREEN_PROFILE;
  const outline = [...port, ...starboard.slice(1, -1).reverse()];
  const divisions = 6;
  const closed = Curve3.CreateCatmullRomSpline(outline.map(p => Vector3.FromArray(p)), divisions, true).getPoints();
  // Babylon starts a closed Catmull–Rom spline at the second control point.
  const crown = (outline.length - 1) * divisions;
  const curve = [...closed.slice(crown, -1), ...closed.slice(0, crown + 1)];
  const sill = (port.length - 1) * divisions;
  const seamPort = curve.slice(0, sill + 1);
  const seamStarboard = curve.slice(sill).reverse();
  const rim = MeshBuilder.CreateTube("model-windscreen-rim", { path: curve, radius: .009, tessellation: 10 }, scene);
  rim.material = paint;

  const glass = new PBRMaterial("curved-windscreen-glass", scene);
  glass.albedoColor = new Color3(.55, .68, .70);
  glass.alpha = .048;
  glass.metallic = 0;
  glass.roughness = .17;
  glass.backFaceCulling = false;
  const wing = (side: -1 | 1): Vector3[] => {
    // The outer edge meets the existing canopy bow and wraps around the sill.
    return Curve3.CreateCatmullRomSpline(windscreenWing(side, port[port.length - 1]).map(p => Vector3.FromArray(p)), divisions, false).getPoints();
  };
  const panes = [
    MeshBuilder.CreateRibbon("model-windscreen-centre", { pathArray: [seamPort, seamStarboard] }, scene),
    MeshBuilder.CreateRibbon("model-windscreen-port", { pathArray: [wing(-1), seamPort] }, scene),
    MeshBuilder.CreateRibbon("model-windscreen-starboard", { pathArray: [seamStarboard, wing(1)] }, scene),
  ];
  rim.parent = parent;
  for (const pane of panes) {
    pane.material = glass;
    pane.parent = parent;
  }
  return [rim, ...panes];
}

function buildFrames(scene: Scene, parent: TransformNode, mounts: Map<number, MountedDial>, layout: boolean, authored: boolean): Mesh[] {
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
  const frames = [
    ...(layout ? buildCockpitLayout(scene, parent, authored) : buildConsole(scene, parent)),
    ...buildHudAndHood(scene, parent, mounts, layout, authored),
    // The wiper remains attached to the scuttle.
    tube("wiper-spindle", [[0.099, 0.7, -6.7], [0.099, 0.77, -6.616]], 0.0085),
    tube("wiper-housing", [[0.099, 0.688, -6.71], [0.099, 0.74, -6.652]], 0.0185),
  ];
  frames.push(...buildBow(scene, parent, paint));
  if (layout) frames.push(...buildCurvedWindscreen(scene, parent, paint));
  else frames.push(
    tube("pillar-left", [[-0.248, 0.687, -6.699], [-0.187, 0.8, -6.565], [-0.147, 1.052, -6.189], [-0.107, 1.289, -5.812], [-0.103, 1.326, -5.806]], 0.011),
    tube("pillar-right", [[0.188, 0.687, -6.698], [0.126, 0.8, -6.565], [0.084, 1.052, -6.188], [0.042, 1.289, -5.812], [0.039, 1.326, -5.806]], 0.011),
  );
  // Dark clamp feet where the bow meets the sill.
  for (const [x, y, z] of [[-0.495, 0.7, -5.69], [0.435, 0.7, -5.688]]) {
    const foot = MeshBuilder.CreateBox("bow-foot", { width: 0.05, height: 0.07, depth: 0.05 }, scene);
    foot.position.set(x, y, z);
    foot.material = paint;
    foot.parent = parent;
    frames.push(foot);
  }
  return frames;
}

/**
 * The cockpit has its own sun and sky fill, matching the world's directions, so that the canopy
 * frame and coaming cast shadows that move across the panel as the aircraft turns.
 */
export function lightCockpit(scene: Scene, meshes: Mesh[], environment: RawCubeTexture): void {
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
  const glow = scene.getGlowLayerByName("glow");
  for (const mesh of meshes) {
    // The shallow instrument layers use controlled print lighting. They should
    // neither pick up shadow-map noise nor be treated as luminous objects.
    if (mesh.name.startsWith("dial-")) {
      glow?.addExcludedMesh(mesh);
      continue;
    }
    const material = mesh.material as PBRMaterial;
    if (material.alpha < 1 || material.needAlphaBlending()) {
      if (material instanceof PBRMaterial && (material.name === "sight-combiner" || material.name === "curved-windscreen-glass")) {
        material.reflectionTexture = environment;
        material.environmentIntensity = .13;
      }
      continue;
    }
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

/** The converter merges stationary parts by material into static/solid.
 * The bounds below identify the original lower instrument plates in model metres. */
function isLegacyInstrumentPlate(mesh: Mesh, layout: boolean): boolean {
  if (!mesh.name.startsWith("static/solid") || !mesh.getTotalVertices()) return false;
  const { minimum: lo, maximum: hi } = mesh.getBoundingInfo().boundingBox;
  if (lo.z < -5.862 || hi.z > -5.797) return false;
  // The original HSI's rectangular surround projects ahead of the fitted compass plate.
  if (layout && lo.x >= -.01 && hi.x <= .131 && lo.y >= .692 && hi.y <= .790) return true;
  return [
    [-0.250, -0.170, 0.674, 0.796], // altimeter and rate of climb
    [-0.170, -0.016, 0.675, 0.795], // attitude
    [-0.233,  0.020, 0.742, 0.788], // upper lip of the existing lower instrument strip
    [-0.010,  0.129, 0.695, 0.789], // heading display
    [ 0.061,  0.150, 0.810, 0.891], // bank indicator
    [ 0.148,  0.268, 0.665, 0.885], // engine instruments
  ].some(([left, right, bottom, top]) => lo.x >= left && hi.x <= right && lo.y >= bottom && hi.y <= top);
}

/** The FlightGear conversion groups all glazing. Its forward panes have
 * triangle centres ahead of z = -5.75 m, clear of the sliding canopy glass. */
function removeLegacyWindscreen(meshes: readonly AbstractMesh[]): void {
  for (const mesh of meshes) {
    if (!(mesh instanceof Mesh) || !mesh.name.startsWith("static/glass")) continue;
    const positions = mesh.getVerticesData("position");
    if (!positions) continue;
    const original = mesh.getIndices();
    const indices = original?.length ? original : Array.from({ length: positions.length / 3 }, (_, index) => index);
    const rear: number[] = [];
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i], b = indices[i + 1], c = indices[i + 2];
      const centreZ = (positions[a * 3 + 2] + positions[b * 3 + 2] + positions[c * 3 + 2]) / 3;
      if (centreZ >= -5.75) rear.push(a, b, c);
    }
    if (rear.length < indices.length) {
      mesh.isUnIndexed = false;
      mesh.setIndices(rear);
    }
  }
}

/** Remnants of the source model's own gauges, merged with parts that stay: [left, right, bottom, top, back, front] in model metres. */
const GAUGE_REMNANTS = [
  [-.174, -.110, .850, .955, -5.836, -5.80], // clock surround, setting knob, stopwatch arm and bracket
  [.214, .262, .836, .884, -5.803, -5.797], // fuel gauge rim
  [-.250, -.220, .724, .741, -5.809, -5.807], // blank white label backs beside the altimeter
  [-.030, .020, .660, .700, -5.809, -5.807], // the same under the heading display
];
function removeLegacyFittings(meshes: readonly AbstractMesh[], observerFitted: boolean): void {
  for (const mesh of meshes) {
    if (!(mesh instanceof Mesh) || mesh.isDisposed() || !mesh.name.startsWith("static/solid")) continue;
    const positions = mesh.getVerticesData("position");
    if (!positions) continue;
    const original = mesh.getIndices();
    const indices = original?.length ? original : Array.from({ length: positions.length / 3 }, (_, index) => index);
    const { minimum: lo, maximum: hi } = mesh.getBoundingInfo().boundingBox;
    // The blast-shield frame faces are separate from its transparent pane.
    if (observerFitted && lo.z >= -4.50 && hi.z <= -4.27 && lo.y >= .88 && hi.y <= 1.20 &&
        lo.x >= -.412 && hi.x <= .346 && hi.x - lo.x > .74) {
      mesh.dispose();
      continue;
    }
    // The source batches both seats by material. Remove only aft triangles
    // from its seat and pull-handle batches when the authored seat loaded.
    const seatBatch = observerFitted && lo.z < -4.85 && hi.z > -4.16 &&
      lo.x > -.39 && hi.x < .36 &&
      ((lo.y < .075 && hi.y > 1.45) || (hi.y > 1.37 && hi.y < 1.40));
    const linerBatch = observerFitted && lo.x < -.70 && hi.x > .70 && hi.y > 1.12 && hi.y < 1.20;
    // The forward-facing observer bow is a band within the shared canopy skin.
    const canopyBatch = observerFitted && lo.z < -8.5 && hi.z > -3.1 && hi.y > 1.56 &&
      lo.x > -.51 && hi.x < .46;
    const within = (v: number): number => {
      const x = positions[v * 3], y = positions[v * 3 + 1], z = positions[v * 3 + 2];
      if (seatBatch && z > -4.40) return GAUGE_REMNANTS.length;
      // A second legacy cushion was merged into the sidewall atlas.
      if (linerBatch && x > -.29 && x < .29 && y > .30 && z > -4.50 && z < -3.70) {
        return GAUGE_REMNANTS.length + 1;
      }
      if (canopyBatch && y > .85 && z > -4.78 && z < -4.43) return GAUGE_REMNANTS.length + 2;
      return GAUGE_REMNANTS.findIndex(([left, right, bottom, top, back, front]) => {
        return x >= left && x <= right && y >= bottom && y <= top && z >= back && z <= front;
      });
    };
    const kept: number[] = [];
    for (let i = 0; i < indices.length; i += 3) {
      const box = within(indices[i]);
      if (box < 0 || within(indices[i + 1]) !== box || within(indices[i + 2]) !== box) kept.push(indices[i], indices[i + 1], indices[i + 2]);
    }
    if (kept.length === indices.length) continue;
    if (!kept.length) { mesh.dispose(); continue; }
    mesh.isUnIndexed = false;
    mesh.setIndices(kept);
  }
}

export function createPilotCockpit(scene: Scene, environment: RawCubeTexture, lowMemory = false): PilotCockpit {
  const root = new TransformNode("pilot-cockpit", scene);
  const layout = usesDetailedCockpit(new URLSearchParams(location.search));
  // Model frame to cockpit frame: z forward, enlarged about the eye.
  const model = new TransformNode("cockpit-model", scene);
  model.parent = root;
  model.scaling.set(SCALE, SCALE, -SCALE);
  model.position.set(-EYE.x * SCALE, -EYE.y * SCALE, EYE.z * SCALE);

  const quad = new Mesh("sight-glass-shape", scene);
  const mask = new VertexData();
  mask.positions = sightGlassOutline().flat();
  mask.indices = [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5];
  mask.applyToMesh(quad);
  quad.isVisible = false;
  quad.parent = model;

  const updaters: Array<(state: FlightState) => void> = [];
  let current: Alerts | undefined;
  const load = async (): Promise<void> => {
    const [result, moving, reference, observer, portDetails] = await Promise.all([
      loadAsset("/cockpit/buccaneer-cockpit.glb", url => ImportMeshAsync(url, scene)),
      fetchAsset("/cockpit/buccaneer-cockpit.json", r => r.json() as Promise<MovingPart[]>),
      layout ? loadAsset("/cockpit/pilot-instruments.glb", url => ImportMeshAsync(url, scene)).catch(error => {
        console.warn("Using the fitted cockpit instrument assemblies", error);
        return null;
      }) : null,
      loadAsset("/cockpit/buccaneer-observer.glb", url => ImportMeshAsync(url, scene)).catch(error => {
        console.warn("Using the shared Buccaneer cabin without observer fittings", error);
        return null;
      }),
      layout ? loadAsset("/cockpit/buccaneer-port-details.glb", url => ImportMeshAsync(url, scene)).catch(error => {
        console.warn("Using the standard Buccaneer port console finish", error);
        return null;
      }) : null,
    ]);
    const referenceMeshes = reference?.meshes.filter((mesh): mesh is Mesh =>
      mesh instanceof Mesh && mesh.getTotalVertices() > 0) ?? [];
    const observerMeshes = observer?.meshes.filter((mesh): mesh is Mesh =>
      mesh instanceof Mesh && mesh.getTotalVertices() > 0) ?? [];
    const detailMeshes = portDetails?.meshes.filter((mesh): mesh is Mesh =>
      mesh instanceof Mesh && mesh.getTotalVertices() > 0) ?? [];
    for (const overlay of [reference, observer, portDetails]) {
      if (!overlay) continue;
      const overlayRoot = overlay.meshes[0];
      for (const child of overlayRoot.getChildren()) child.parent = model;
      overlayRoot.dispose(true);
    }
    const authored = referenceMeshes.length > 0;
    const loaderRoot = result.meshes[0];
    for (const child of loaderRoot.getChildren()) (child as TransformNode).parent = model;
    loaderRoot.dispose(true);
    if (layout) removeLegacyWindscreen(result.meshes);
    removeLegacyFittings(result.meshes, observerMeshes.length > 0);
    // Keep the original controls and airspeed strip, but remove the legacy
    // faces and pointers now driven by buildDials. Their planes sit within a
    // few millimetres of the new plate, even when hidden behind the new faces.
    const replaced = /^(?:attitude_rb\/|standby_ai\/bankline|altimeter_vsi\/(?:rect|disk)|nav_display\/(?:heading_pointer|compass_card)|clock\/|exh[12]\/|rpm[2-4]?\/|fuel-flow-rate\/)/;
    for (const mesh of result.meshes) {
      if (replaced.test(mesh.name) || (mesh instanceof Mesh && isLegacyInstrumentPlate(mesh, layout))) mesh.dispose();
      else if (layout && /^(?:nav_display\/(?:day_night_switch|dg_select|cylinder)|altimeter_vsi\/alt_knob)/.test(mesh.name)) {
        mesh.position.z += FITTED_PANEL_Z + .005 - SHROUD.panelZ;
      }
    }

    for (const mesh of result.meshes) {
      if (mesh.isDisposed()) continue;
      mesh.renderingGroupId = COCKPIT_GROUP;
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
    // The detailed station uses neutral grey painted structure and charcoal
    // switch plates. Match the legacy atlases to those authored finishes.
    const atlasTint = layout ? { r: .45, g: .46, b: .48 } : NAVY_GREY;
    const paintBody = layout ? { r: 77, g: 81, b: 86 } : PAINT_BODY;
    for (const mat of new Set(result.meshes.map(m => m.material))) {
      if (!(mat instanceof PBRMaterial) || mat.alpha < 1) continue;
      if ((mat.metallic ?? 0) < 0.4) { mat.roughness = Math.max(mat.roughness ?? 0.6, 0.7); mat.metallic = Math.min(mat.metallic ?? 0, 0.25); } // painted metal stays dull; chrome keeps its shine
      const src = mat.albedoTexture as Texture | null;
      if (!src) continue;
      mat.albedoColor = new Color3(atlasTint.r, atlasTint.g, atlasTint.b);
      if (lowMemory) continue;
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
        if (isPaint(body)) normaliseToPaint(bytes, paintBody);
        addCreviceDirt(bytes, width, height, isPaint(body) ? 0.85 : 0.5); addMottle(bytes, width, height, grimeSeed + 3, layout ? 0.20 : isPaint(body) ? 0.5 : 0.3);
        const cv = document.createElement("canvas"); cv.width = width; cv.height = height;
        const cg = cv.getContext("2d")!;
        cg.putImageData(new ImageData(bytes, width, height), 0, 0);
        const grime = document.createElement("canvas"); grime.width = grime.height = 512;
        paintGrime(grime.getContext("2d")!, 512, 512, grimeSeed, layout ? .72 : 2.5 + (grimeSeed % 5) * 0.7, true);
        cg.globalCompositeOperation = "overlay"; cg.globalAlpha = 1;
        for (let ty = 0; ty < 2; ty += 1) for (let tx = 0; tx < 2; tx += 1) cg.drawImage(grime, tx * cv.width / 2, ty * cv.height / 2, cv.width / 2, cv.height / 2);
        dirty = new Texture(cv.toDataURL("image/png"), scene, false, false, src.samplingMode);
        dirty.wrapU = src.wrapU; dirty.wrapV = src.wrapV; dirty.uScale = src.uScale; dirty.vScale = src.vScale; dirty.uOffset = src.uOffset; dirty.vOffset = src.vOffset;
        done.set(src, dirty);
      }
      mat.albedoTexture = dirty;
      if (isPaint(body)) mat.albedoColor = new Color3(1, 1, 1);
    }
    const mounts = new Map<number, MountedDial>();
    const frames = [...referenceMeshes, ...observerMeshes, ...detailMeshes, ...buildFrames(scene, model, mounts, layout, authored), ...buildPanelPlate(scene, model, layout)];
    if (!authored) frames.push(...buildGaugeEars(scene, model, layout));
    const dials = buildDials(scene, model, mounts, layout, authored);
    updaters.push(dials.update);
    frames.push(...dials.meshes.filter(m => m.material));
    const warnings = buildCockpitWarnings(scene, model, EYE.x);
    updaters.push(s => warnings.update(current, s.simulationTime));
    frames.push(...warnings.meshes);
    for (const frame of frames) { frame.renderingGroupId = COCKPIT_GROUP; frame.alwaysSelectAsActiveMesh = true; frame.isPickable = false; }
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
    eye: createCockpitEye(scene),
    glass: quad,
    model,
    update: (state, seconds, alerts) => {
      current = alerts;
      sinceUpdate += seconds;
      if (sinceUpdate < 1 / 60) return;
      sinceUpdate = 0;
      for (const apply of updaters) apply(state);
    },
  };
}
