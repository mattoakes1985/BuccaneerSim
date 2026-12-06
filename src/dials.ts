import { Color3 } from "@babylonjs/core/Maths/math.color";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { Scene } from "@babylonjs/core/scene";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { FlightState } from "./simulation";

/** Panel plane (model frame): dials face the pilot, towards +z. */
const PANEL_Z = -5.81;
const DEG = Math.PI / 180;

interface Hand { length: number; width: number; colour: Color3; tail?: number; angle: (s: FlightState) => number }
interface Dial {
  x: number; y: number; radius: number;
  /** Draws the face on a 512 px canvas whose centre is (256, 256). */
  face: (g: CanvasRenderingContext2D) => void;
  hands: Hand[];
  /** A card that turns behind the glass instead of hands, in degrees. */
  card?: (s: FlightState) => number;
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

const base = (g: CanvasRenderingContext2D): void => {
  g.fillStyle = "#0d0e0f"; g.fillRect(0, 0, 512, 512);
  const shade = g.createRadialGradient(256, 256, 120, 256, 256, 256);
  shade.addColorStop(0, "rgba(255,255,255,0.03)"); shade.addColorStop(1, "rgba(0,0,0,0.35)");
  g.fillStyle = shade; g.fillRect(0, 0, 512, 512);
};

const DIALS: Dial[] = [
  { // Altimeter: long hand a thousand feet a turn, short hand ten thousand.
    x: -0.212, y: 0.89, radius: 0.04,
    face: g => { base(g); ticks(g, 50, 5, 0, 360, n => String(n / 5 % 10)); g.fillStyle = "#f2f2ee"; g.font = "bold 28px Arial"; g.fillText("ALT", 256, 360); g.font = "22px Arial"; g.fillText("FEET", 256, 392); },
    hands: [
      { length: 0.9, width: 12, colour: new Color3(0.95, 0.95, 0.9), tail: 0.2, angle: s => s.altitudeMeters * 3.28084 * 0.36 },
      { length: 0.55, width: 22, colour: new Color3(0.95, 0.95, 0.9), angle: s => s.altitudeMeters * 3.28084 * 0.036 },
    ],
  },
];

/** Builds raised 3D instruments over the panel's photographic dials and returns the per-frame update. */
export function buildDials(scene: Scene, parent: TransformNode): { meshes: Mesh[]; update: (s: FlightState) => void } {
  const meshes: Mesh[] = [];
  const updaters: Array<(s: FlightState) => void> = [];
  const housing = new PBRMaterial("dial-housing", scene);
  housing.backFaceCulling = false; housing.albedoColor = new Color3(0.07, 0.075, 0.08); housing.metallic = 0.6; housing.roughness = 0.4;
  const glassMat = new PBRMaterial("dial-glass-3d", scene);
  glassMat.backFaceCulling = false; glassMat.albedoColor = new Color3(0.85, 0.92, 1); glassMat.metallic = 0; glassMat.roughness = 0.03; glassMat.alpha = 0.08;
  for (const [index, dial] of DIALS.entries()) {
    const at = (m: Mesh, z: number): Mesh => { m.parent = parent; m.position.set(dial.x, dial.y, PANEL_Z + z); meshes.push(m); return m; };
    // A short can behind the glass, so the face is recessed rather than printed flat.
    const can = MeshBuilder.CreateCylinder(`dial-can-${index}`, { diameter: dial.radius * 2.1, height: 0.016, tessellation: 40 }, scene);
    can.rotation.x = Math.PI / 2; can.material = housing; at(can, 0.012);
    const texture = new DynamicTexture(`dial-face-${index}`, { width: 512, height: 512 }, scene, true);
    dial.face(texture.getContext() as unknown as CanvasRenderingContext2D);
    texture.update();
    texture.uScale = -1; texture.uOffset = 1;
    const faceMat = new StandardMaterial(`dial-face-mat-${index}`, scene);
    faceMat.diffuseTexture = texture; faceMat.emissiveTexture = texture; faceMat.emissiveColor = new Color3(0.55, 0.55, 0.55);
    faceMat.specularColor = Color3.Black(); faceMat.backFaceCulling = false;
    const face = MeshBuilder.CreateDisc(`dial-face-disc-${index}`, { radius: dial.radius * 0.96, tessellation: 48 }, scene);
    face.rotation.y = Math.PI; face.material = faceMat; at(face, 0.0215);
    if (dial.card) updaters.push(s => { face.rotation.z = (dial.card as (s: FlightState) => number)(s) * DEG; });
    dial.hands.forEach((hand, n) => {
      const pivot = new Mesh(`dial-hand-pivot-${index}-${n}`, scene);
      pivot.parent = parent; pivot.position.set(dial.x, dial.y, PANEL_Z + 0.025 + n * 0.0012); meshes.push(pivot);
      const length = dial.radius * hand.length, tail = dial.radius * (hand.tail ?? 0);
      const bar = MeshBuilder.CreateBox(`dial-hand-${index}-${n}`, { width: hand.width / 512 * dial.radius * 2, height: length + tail, depth: 0.0008 }, scene);
      bar.parent = pivot; bar.position.y = (length - tail) / 2; meshes.push(bar);
      const m = new StandardMaterial(`dial-hand-mat-${index}-${n}`, scene);
      m.diffuseColor = hand.colour; m.emissiveColor = hand.colour.scale(0.5); m.specularColor = Color3.Black(); m.backFaceCulling = false;
      bar.material = m;
      updaters.push(s => { pivot.rotation.z = -hand.angle(s) * DEG; });
    });
    const glass = MeshBuilder.CreateDisc(`dial-glass-disc-${index}`, { radius: dial.radius, tessellation: 40 }, scene);
    glass.rotation.y = Math.PI; glass.material = glassMat; at(glass, 0.028);
    const ring = MeshBuilder.CreateTorus(`dial-ring-${index}`, { diameter: dial.radius * 2.05, thickness: 0.006, tessellation: 40 }, scene);
    ring.rotation.x = Math.PI / 2; ring.material = scene.getMaterialByName("cockpit-bezel"); at(ring, 0.026);
  }
  return { meshes, update: s => { for (const u of updaters) u(s); } };
}
