/**
 * A basic front cockpit for the Phantom: the exterior model's own cabin, canopy and airframe, with working dials
 * on its panel. The layout is a working arrangement, not the FG.1's. A proper cockpit can replace this file.
 */
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { RawCubeTexture } from "@babylonjs/core/Materials/Textures/rawCubeTexture";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { definitionOf } from "./aircraftRegistry";
import { COCKPIT_GROUP, createCockpitEye, lightCockpit, SCALE, type PilotCockpit } from "./cockpit";
import type { Alerts } from "./cockpitAlerts";
import { buildCockpitWarnings } from "./cockpitWarnings";
import { buildDials, compassCard, gaugeDial, horizon, type Dial } from "./dials";
import { loadPhantomModel, PHANTOM_EYE } from "./phantomAirframe";
import type { FlightState } from "./simulation";

const DEG = 180 / Math.PI;
/** The panel's face in the model's metres, just proud of the blank one in the file. */
const PANEL = { z: 6.585, bottom: 2.19, top: 2.62, halfWidth: 0.225 };
/** Parts of the airframe that the pilot can see. */
const SEEN = ["airframe", "canopy"];
/** The sight's glass, on top of the model's sight body. */
const GLASS = { halfWidth: 0.068, bottom: 2.875, top: 3.05, bottomZ: 6.66, topZ: 6.72 };

const percent = (v: number) => String(v / 10);
const small = { radius: 0.03, max: 100, step: 20, minorPerStep: 2, from: 20, to: 340 };
const DIALS: readonly Dial[] = [
  gaugeDial({ x: -0.155, y: 2.555, radius: 0.04, title: "KNOTS", max: 800, step: 100, minorPerStep: 5, from: 15, to: 345, label: v => String(v / 100), value: s => s.indicatedAirspeedKnots }),
  horizon(0, 2.545, 0.05, true),
  gaugeDial({ x: 0.155, y: 2.555, radius: 0.04, title: "ALT", max: 10, step: 1, minorPerStep: 5, from: 0, to: 360, label: v => String(v % 10), value: s => s.altitudeMeters * 3.28084 / 100, turn: true }),
  // Angle of attack in degrees. The real gauge reads in its own units.
  gaugeDial({ x: -0.155, y: 2.44, radius: 0.036, title: "ALPHA", max: 30, step: 5, minorPerStep: 5, from: 20, to: 340, label: String, value: s => s.angleOfAttackRadians * DEG }),
  compassCard(0, 2.43, 0.045),
  gaugeDial({ x: 0.155, y: 2.44, radius: 0.036, title: "VSI", max: 60, step: 10, minorPerStep: 2, from: -150, to: 150, label: v => String(Math.abs(v / 10 - 3)), value: s => 30 + s.verticalSpeedMps * 196.85 / 100 }),
  ...[-0.18, 0.09].map(x => gaugeDial({ ...small, x, y: 2.325, title: "RPM", label: percent, value: (s: FlightState) => s.engineSpool * 100 })),
  // The nozzles open as reheat lights.
  ...[-0.09, 0.18].map(x => gaugeDial({ ...small, x, y: 2.325, title: "NOZZLE", label: percent, value: (s: FlightState) => 15 + 75 * (s.reheat ?? 0) })),
  gaugeDial({ ...small, x: 0, y: 2.325, title: "FUEL", label: percent, value: s => 100 * s.fuelKg / definitionOf(s).FUEL_CAPACITY_KG }),
];

export function createPhantomCockpit(scene: Scene, environment: RawCubeTexture): PilotCockpit {
  const root = new TransformNode("cockpit-root", scene);
  /** Enlarged about the eye, as the Buccaneer's is, to stay beyond the near clip plane. */
  const body = new TransformNode("phantom-cockpit", scene);
  body.parent = root;
  body.scaling.setAll(SCALE);
  body.position.copyFrom(PHANTOM_EYE).scaleInPlace(-SCALE);

  const glass = new Mesh("sight-glass-shape", scene), g = GLASS, shape = new VertexData();
  shape.positions = [[-1, 0], [1, 0], [1, 0.8], [0.7, 1], [-0.7, 1], [-1, 0.8]].flatMap(([x, t]) => [x * g.halfWidth, g.bottom + (g.top - g.bottom) * t, g.bottomZ + (g.topZ - g.bottomZ) * t]);
  shape.indices = [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5];
  shape.normals = Array.from({ length: 6 }, () => [0, 0, -1]).flat();
  shape.applyToMesh(glass);
  glass.parent = body;
  const pane = new PBRMaterial("sight-combiner", scene);
  pane.albedoColor = new Color3(0.35, 0.5, 0.45);
  pane.alpha = 0.1;
  pane.metallic = 0;
  pane.roughness = 0.1;
  pane.backFaceCulling = false;
  glass.material = pane;

  const paint = new PBRMaterial("phantom-panel", scene);
  paint.albedoColor = new Color3(0.075, 0.08, 0.085);
  paint.metallic = 0.05;
  paint.roughness = 0.8;
  const plate = MeshBuilder.CreateBox("phantom-panel", { width: 2 * PANEL.halfWidth, height: PANEL.top - PANEL.bottom, depth: 0.006 }, scene);
  plate.material = paint;
  plate.parent = body;
  plate.position.set(0, (PANEL.top + PANEL.bottom) / 2, PANEL.z + 0.003);

  // Dials and warnings are drawn in the Buccaneer cockpit's frame, where +Z points aft.
  const facing = new TransformNode("phantom-panel-face", scene);
  facing.parent = body;
  facing.scaling.z = -1;
  facing.position.z = PANEL.z;
  const dials = buildDials(scene, facing, new Map(), false, true, DIALS, 0.004);
  const alertsAt = new TransformNode("phantom-warnings", scene);
  alertsAt.parent = facing;
  alertsAt.position.set(0, 1.69, 5.715);
  const warnings = buildCockpitWarnings(scene, alertsAt, 0);

  const fitted = [glass, plate, ...dials.meshes, ...warnings.meshes];
  const group = (meshes: readonly Mesh[]) => {
    for (const mesh of meshes) {
      mesh.renderingGroupId = COCKPIT_GROUP;
      mesh.alwaysSelectAsActiveMesh = true;
      mesh.isPickable = false;
    }
  };
  group(fitted);
  // A second copy of the model, because the cockpit has its own lights and is drawn at another scale.
  loadPhantomModel(scene).then(container => {
    container.addAllToScene();
    const seen: Mesh[] = [];
    for (const node of container.rootNodes) {
      node.parent = body;
      for (const part of node.getChildren()) {
        if (SEEN.includes(part.name)) seen.push(...[part, ...part.getChildMeshes()].filter((m): m is Mesh => m instanceof Mesh && m.getTotalVertices() > 0));
        else part.dispose();
      }
    }
    for (const { material } of seen) if (material instanceof PBRMaterial && material.needAlphaBlending()) material.alpha = Math.min(material.alpha, 0.07);
    group(seen);
    lightCockpit(scene, [...fitted, ...seen], environment);
  }).catch(error => console.error("Phantom cockpit failed to load", error));

  let seconds = 0;
  return {
    root, glass, eye: createCockpitEye(scene),
    update: (state: FlightState, elapsed: number, alerts?: Alerts) => {
      seconds += elapsed;
      dials.update(state);
      warnings.update(alerts, seconds);
    },
  };
}
