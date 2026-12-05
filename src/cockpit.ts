import {
  Color3,
  DynamicTexture,
  FreeCamera,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  Scene,
  StandardMaterial,
  TransformNode,
  Vector3,
} from "@babylonjs/core";
import type { FlightState } from "./simulation";

type Needle = { pivot: TransformNode; value: (state: FlightState) => number; low: number; high: number };

function makeMaterial(scene: Scene, name: string, color: Color3, metallic = 0.1): PBRMaterial {
  const material = new PBRMaterial(name, scene);
  material.albedoColor = color;
  material.metallic = metallic;
  material.roughness = metallic > 0.3 ? 0.44 : 0.91;
  return material;
}

function tube(scene: Scene, root: TransformNode, name: string, points: Vector3[], radius: number, material: PBRMaterial): Mesh {
  const mesh = MeshBuilder.CreateTube(name, { path: points, radius, tessellation: 8 }, scene);
  mesh.parent = root;
  mesh.material = material;
  return mesh;
}

function dialTexture(scene: Scene, name: string, label: string, markings: string[]): StandardMaterial {
  const texture = new DynamicTexture(`${name}-face`, { width: 256, height: 256 }, scene, false);
  const ctx = texture.getContext() as CanvasRenderingContext2D;
  // Babylon presents the camera-facing side of this disc with both UV axes
  // reversed; rotate the authored face so its labels read upright in flight.
  ctx.translate(256, 256);
  ctx.rotate(Math.PI);
  ctx.fillStyle = "#101512";
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = "#b6b9a8";
  ctx.lineWidth = 2;
  for (let index = 0; index <= 10; index += 1) {
    const angle = Math.PI * (0.75 + index * 1.5 / 10);
    const outer = 110;
    const inner = index % 2 === 0 ? 91 : 99;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(angle) * inner, 128 + Math.sin(angle) * inner);
    ctx.lineTo(128 + Math.cos(angle) * outer, 128 + Math.sin(angle) * outer);
    ctx.stroke();
  }
  ctx.textAlign = "center";
  ctx.fillStyle = "#d6d9ca";
  ctx.font = "bold 23px Arial";
  ctx.fillText(label, 128, 89);
  ctx.font = "16px Arial";
  markings.forEach((mark, index) => ctx.fillText(mark, 61 + index * 67, 190));
  texture.update();
  const material = new StandardMaterial(`${name}-dial-material`, scene);
  material.diffuseTexture = texture;
  material.emissiveTexture = texture;
  material.diffuseColor = Color3.Black();
  material.backFaceCulling = false;
  return material;
}

function createGauge(
  scene: Scene,
  root: TransformNode,
  name: string,
  x: number,
  y: number,
  radius: number,
  label: string,
  markings: string[],
  value: (state: FlightState) => number,
  low: number,
  high: number,
  bezel: PBRMaterial,
  needleMaterial: PBRMaterial,
): Needle {
  const ring = MeshBuilder.CreateTorus(`${name}-bezel`, { diameter: radius * 2, thickness: 0.018, tessellation: 36 }, scene);
  ring.rotation.x = Math.PI / 2;
  ring.position = new Vector3(x, y, 1.27);
  ring.parent = root;
  ring.material = bezel;
  const face = MeshBuilder.CreateDisc(`${name}-face`, { radius: radius - 0.01, tessellation: 36 }, scene);
  face.rotation.y = Math.PI;
  face.position = new Vector3(x, y, 1.285);
  face.parent = root;
  face.material = dialTexture(scene, name, label, markings);
  const pivot = new TransformNode(`${name}-needle-pivot`, scene);
  pivot.position = new Vector3(x, y, 1.255);
  pivot.parent = root;
  const needle = MeshBuilder.CreateBox(`${name}-needle`, { width: 0.008, height: radius * 0.78, depth: 0.006 }, scene);
  needle.position = new Vector3(0, radius * 0.32, 0);
  needle.parent = pivot;
  needle.material = needleMaterial;
  const hub = MeshBuilder.CreateSphere(`${name}-hub`, { diameter: 0.025, segments: 8 }, scene);
  hub.parent = pivot;
  hub.material = bezel;
  return { pivot, value, low, high };
}

export function createPilotCockpit(scene: Scene, camera: FreeCamera): { root: TransformNode; update: (state: FlightState) => void } {
  const root = new TransformNode("s2-pilot-cockpit", scene);
  root.parent = camera;
  const instruments = new TransformNode("pilot-instrument-bank", scene);
  instruments.position.y = 0.13;
  instruments.parent = root;
  const structure = makeMaterial(scene, "cockpit-structure", new Color3(0.055, 0.075, 0.072));
  const panelMaterial = makeMaterial(scene, "cockpit-panel", new Color3(0.026, 0.039, 0.036));
  const trim = makeMaterial(scene, "cockpit-trim", new Color3(0.16, 0.18, 0.17), 0.42);
  const needleMaterial = makeMaterial(scene, "instrument-needle", new Color3(0.91, 0.9, 0.79));
  const glass = new StandardMaterial("reflector-glass", scene);
  glass.diffuseColor = new Color3(0.25, 0.39, 0.36);
  glass.alpha = 0.09;
  glass.backFaceCulling = false;

  // The broad canopy bow is a tube in the world, so it responds to aircraft
  // attitude and parallax rather than remaining a screen-space drawing.
  const bowPoints: Vector3[] = [];
  for (let step = 0; step <= 24; step += 1) {
    const angle = Math.PI * step / 24;
    bowPoints.push(new Vector3(0.74 * Math.cos(angle), -0.09 + 0.72 * Math.sin(angle), 1.05));
  }
  tube(scene, root, "pilot-canopy-bow", bowPoints, 0.047, structure);
  for (const side of [-1, 1]) {
    tube(scene, root, `canopy-sill-${side}`, [new Vector3(side * 0.74, -0.09, 1.05), new Vector3(side * 0.88, -0.21, 1.6)], 0.055, structure);
    const console = MeshBuilder.CreateBox(`side-console-${side}`, { width: 0.29, height: 0.16, depth: 1.1 }, scene);
    console.position = new Vector3(side * 0.96, -0.57, 0.9);
    console.rotation.z = side * 0.16;
    console.parent = root;
    console.material = panelMaterial;
    for (let row = 0; row < 3; row += 1) for (let column = 0; column < 4; column += 1) {
      const switchTop = MeshBuilder.CreateCylinder(`console-switch-${side}-${row}-${column}`, { diameter: 0.024, height: 0.027, tessellation: 8 }, scene);
      switchTop.position = new Vector3(side * (0.88 + column * 0.045), -0.47, 0.57 + row * 0.18);
      switchTop.parent = root;
      switchTop.material = row === 0 ? trim : structure;
    }
  }

  const coaming = MeshBuilder.CreateBox("glareshield", { width: 1.96, height: 0.13, depth: 0.3 }, scene);
  coaming.position = new Vector3(0, -0.22, 1.49);
  coaming.parent = instruments;
  coaming.material = structure;

  const panel = MeshBuilder.CreateBox("pilot-instrument-panel", { width: 1.82, height: 0.68, depth: 0.07 }, scene);
  panel.position = new Vector3(0, -0.54, 1.39);
  panel.parent = instruments;
  panel.material = panelMaterial;
  const centralPlate = MeshBuilder.CreateBox("central-instrument-plate", { width: 0.7, height: 0.55, depth: 0.035 }, scene);
  centralPlate.position = new Vector3(0, -0.51, 1.345);
  centralPlate.parent = instruments;
  centralPlate.material = trim;
  for (const x of [-0.32, 0.32]) for (const y of [-0.75, -0.27]) {
    const fastener = MeshBuilder.CreateSphere(`central-panel-fastener-${x}-${y}`, { diameter: 0.018, segments: 6 }, scene);
    fastener.position = new Vector3(x, y, 1.315);
    fastener.parent = instruments;
    fastener.material = needleMaterial;
  }

  const needles: Needle[] = [];
  const degrees = (radians: number): number => radians * 180 / Math.PI;
  needles.push(createGauge(scene, instruments, "airspeed", -0.67, -0.39, 0.13, "IAS", ["0", "300", "600"], (state) => state.indicatedAirspeedKnots, 0, 600, trim, needleMaterial));
  needles.push(createGauge(scene, instruments, "engine", -0.67, -0.68, 0.12, "RPM", ["0", "50", "100"], (state) => state.engineSpool * 100, 0, 100, trim, needleMaterial));
  needles.push(createGauge(scene, instruments, "attitude-pitch", -0.18, -0.39, 0.13, "PITCH", ["-30", "0", "+30"], (state) => degrees(state.pitchRadians), -30, 30, trim, needleMaterial));
  needles.push(createGauge(scene, instruments, "heading", 0.18, -0.39, 0.13, "HDG", ["0", "180", "360"], (state) => (degrees(state.headingRadians) + 360) % 360, 0, 360, trim, needleMaterial));
  needles.push(createGauge(scene, instruments, "radar-altitude", -0.18, -0.65, 0.12, "RAD ALT", ["0", "1", "2K"], (state) => state.heightAboveGroundMeters * 3.28084, 0, 2000, trim, needleMaterial));
  needles.push(createGauge(scene, instruments, "vertical-speed", 0.18, -0.65, 0.12, "V/S", ["-6", "0", "+6"], (state) => state.verticalSpeedMps * 196.85, -6000, 6000, trim, needleMaterial));
  needles.push(createGauge(scene, instruments, "load-factor", 0.67, -0.39, 0.12, "G", ["-2", "3", "8"], (state) => state.loadFactor, -2, 8, trim, needleMaterial));
  needles.push(createGauge(scene, instruments, "angle-of-attack", 0.67, -0.68, 0.12, "AOA", ["-10", "10", "30"], (state) => degrees(state.angleOfAttackRadians), -10, 30, trim, needleMaterial));

  // A compact optical sight sits above the central plate, as in the supplied
  // pilot photographs. Its reflector is translucent and has a physical frame.
  const reflector = MeshBuilder.CreateBox("sight-reflector", { width: 0.24, height: 0.22, depth: 0.006 }, scene);
  reflector.position = new Vector3(0, 0.035, 1.29);
  reflector.parent = root;
  reflector.material = glass;
  tube(scene, root, "sight-top", [new Vector3(-0.13, 0.15, 1.28), new Vector3(0.13, 0.15, 1.28)], 0.01, trim);
  for (const side of [-1, 1]) tube(scene, root, `sight-side-${side}`, [new Vector3(side * 0.13, -0.08, 1.28), new Vector3(side * 0.13, 0.15, 1.28)], 0.01, trim);
  const sightBase = MeshBuilder.CreateBox("sight-base", { width: 0.32, height: 0.08, depth: 0.21 }, scene);
  sightBase.position = new Vector3(0, -0.12, 1.38);
  sightBase.parent = root;
  sightBase.material = structure;

  return {
    root,
    update: (state) => {
      for (const needle of needles) {
        const normalised = Math.max(0, Math.min(1, (needle.value(state) - needle.low) / (needle.high - needle.low)));
        needle.pivot.rotation.z = Math.PI * (0.75 - normalised * 1.5);
      }
    },
  };
}
