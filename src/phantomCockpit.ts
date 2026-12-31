import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { RawCubeTexture } from "@babylonjs/core/Materials/Textures/rawCubeTexture";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { definitionOf } from "./aircraftRegistry";
import { COCKPIT_GROUP, createCockpitEye, SCALE, type PilotCockpit } from "./cockpit";
import { buildCockpitWarnings } from "./cockpitWarnings";
import { buildDials, compassCard, gaugeDial, horizon, type Dial } from "./dials";
import { mountPhantomCockpitExterior } from "./phantomCockpitExterior";
import { finishPhantomCockpit } from "./phantomCockpitFinish";
import { PHANTOM_EYE } from "./phantomAirframe";
import { buildPhantomCockpitModel, PHANTOM_PANEL_Z } from "./phantomCockpitModel";
import type { FlightState } from "./simulation";

const DEG = 180 / Math.PI;
const GLASS = { bottomWidth: .080, topWidth: .069, bottom: 2.854, top: 2.980, bottomZ: 6.589, topZ: 6.641 };

const percent = (v: number) => String(v / 10);
const small = { radius: 0.03, max: 100, step: 20, minorPerStep: 2, from: 20, to: 340 };
const DIALS: readonly Dial[] = [
  gaugeDial({ x: -.169, y: 2.618, radius: 0.04, title: "KNOTS", max: 800, step: 100, minorPerStep: 5, from: 15, to: 345, label: v => String(v / 100), value: s => s.indicatedAirspeedKnots }),
  horizon(0, 2.464, .05),
  gaugeDial({ x: .169, y: 2.618, radius: 0.04, title: "ALT", max: 10, step: 1, minorPerStep: 5, from: 0, to: 360, label: v => String(v % 10), value: s => s.altitudeMeters * 3.28084 / 100, turn: true }),
  // Angle of attack in degrees. The real gauge reads in its own units.
  gaugeDial({ x: -.235, y: 2.515, radius: 0.036, title: "ALPHA", max: 30, step: 5, minorPerStep: 5, from: 20, to: 340, label: String, value: s => s.angleOfAttackRadians * DEG }),
  compassCard(0, 2.341, .045),
  gaugeDial({ x: .179, y: 2.509, radius: 0.036, title: "VSI", max: 60, step: 10, minorPerStep: 2, from: -150, to: 150, label: v => String(Math.abs(v / 10 - 3)), value: s => 30 + s.verticalSpeedMps * 196.85 / 100 }),
  ...[.270, .352].map(x => gaugeDial({ ...small, x, y: 2.498, title: "RPM", label: percent, value: (s: FlightState) => s.engineSpool * 100 })),
  // The nozzles open as reheat lights.
  ...[.270, .352].map(x => gaugeDial({ ...small, x, y: 2.413, title: "NOZZLE", label: percent, value: (s: FlightState) => 15 + 75 * (s.reheat ?? 0) })),
  gaugeDial({ ...small, x: .291, y: 2.590, title: "FUEL", label: percent, value: s => 100 * s.fuelKg / definitionOf(s).FUEL_CAPACITY_KG }),
];

export interface PhantomCockpit extends PilotCockpit {
  radarMount: TransformNode;
}

export function createPhantomCockpit(scene: Scene, environment: RawCubeTexture, exterior: TransformNode): PhantomCockpit {
  const root = new TransformNode("cockpit-root", scene);
  const body = new TransformNode("phantom-cockpit", scene);
  body.parent = root;
  body.scaling.setAll(SCALE);
  body.position.copyFrom(PHANTOM_EYE).scaleInPlace(-SCALE);

  const model = buildPhantomCockpitModel(scene, body);
  const nearbyAirframe = mountPhantomCockpitExterior(body, exterior, environment);
  const stencils = finishPhantomCockpit(scene, body, model.meshes);
  const glass = new Mesh("phantom-optical-combiner", scene), g = GLASS, shape = new VertexData();
  shape.positions = [[-1, 0], [1, 0], [1, .84], [.83, 1], [-.83, 1], [-1, .84]].flatMap(([x, t]) =>
    [x * (g.bottomWidth + (g.topWidth - g.bottomWidth) * t),
      g.bottom + (g.top - g.bottom) * t, g.bottomZ + (g.topZ - g.bottomZ) * t]);
  shape.indices = [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5];
  shape.normals = Array.from({ length: 6 }, () => [0, 0, -1]).flat();
  shape.applyToMesh(glass);
  glass.parent = body;
  const pane = new PBRMaterial("phantom-combiner-glass", scene);
  pane.albedoColor = new Color3(.44, .55, .51);
  pane.alpha = .058;
  pane.metallic = 0;
  pane.roughness = .15;
  pane.backFaceCulling = false;
  pane.reflectionTexture = environment;
  pane.environmentIntensity = .12;
  glass.material = pane;
  glass.alphaIndex = 2;
  const outline = MeshBuilder.CreateLines("phantom-combiner-edge", {
    points: [...Array.from({ length: 6 }, (_, i) => Vector3.FromArray(shape.positions!, 3 * i)),
      Vector3.FromArray(shape.positions)],
  }, scene);
  outline.parent = body;
  outline.color = new Color3(.60, .70, .66);
  outline.alpha = .19;
  outline.alphaIndex = 3;

  // The shared artwork and needle drives face +Z in their own space.
  const facing = new TransformNode("phantom-panel-face", scene);
  facing.parent = body;
  facing.scaling.z = -1;
  facing.position.z = PHANTOM_PANEL_Z;
  const dials = buildDials(scene, facing, new Map(), false, true, DIALS, .005);
  const alertsAt = new TransformNode("phantom-warnings", scene);
  alertsAt.parent = facing;
  alertsAt.scaling.setAll(.53);
  alertsAt.position.set(.297, 2.142, 3.045);
  const warnings = buildCockpitWarnings(scene, alertsAt, 0);

  const rendered = [...model.meshes, stencils, glass, outline, ...dials.meshes, ...warnings.meshes];
  const lit = rendered.filter(mesh => mesh.material);
  const glow = scene.getGlowLayerByName("glow");
  for (const mesh of [...rendered, ...nearbyAirframe.meshes]) {
    mesh.renderingGroupId = COCKPIT_GROUP;
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.isPickable = false;
    if (mesh.material) glow?.addExcludedMesh(mesh);
  }
  // One fill for the front station. The shared world lights provide
  // direction; a second cockpit shadow map would duplicate that render pass.
  const fill = new HemisphericLight("phantom-cockpit-fill", new Vector3(-.2, .94, -.3), scene);
  fill.intensity = .82;
  fill.groundColor = new Color3(.35, .36, .37);
  fill.includedOnlyMeshes = lit;

  let seconds = 0;
  return {
    root, glass, eye: createCockpitEye(scene), radarMount: model.radarMount,
    update: (state: FlightState, elapsed: number, alerts) => {
      seconds += elapsed;
      model.stick.rotation.x = -.20 * state.elevator;
      model.stick.rotation.z = -.23 * state.aileron;
      for (const throttle of model.throttles) throttle.rotation.x = -.33 + .72 * state.throttle;
      nearbyAirframe.update();
      dials.update(state);
      warnings.update(alerts, seconds);
    },
  };
}
