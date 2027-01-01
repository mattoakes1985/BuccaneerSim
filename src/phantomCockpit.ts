import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { RawCubeTexture } from "@babylonjs/core/Materials/Textures/rawCubeTexture";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import { loadAsset } from "./assetUrls";
import type { Scene } from "@babylonjs/core/scene";
import { definitionOf } from "./aircraftRegistry";
import { COCKPIT_GROUP, createCockpitEye, SCALE, type PilotCockpit } from "./cockpit";
import { buildCockpitWarnings } from "./cockpitWarnings";
import { buildDials, compassCard, gaugeDial, horizon, type Dial } from "./dials";
import { mountPhantomCockpitExterior } from "./phantomCockpitExterior";
import { finishPhantomCockpit } from "./phantomCockpitFinish";
import { PHANTOM_EYE } from "./phantomAirframe";
import { mountPhantomCockpitModel, PHANTOM_PANEL_Z } from "./phantomCockpitModel";
import { centrePaneEdge, quarterPaneEdge, reflectorOutline } from "./phantomWindscreen";
import type { FlightState } from "./simulation";

const DEG = 180 / Math.PI;
const percent = (v: number) => String(v / 10);
const small = { radius: .028, max: 100, step: 20, minorPerStep: 2, from: 20, to: 340 };
const DIALS: readonly Dial[] = [
  gaugeDial({ x: -.139, y: 2.504, radius: .041, title: "KNOTS", max: 800, step: 100, minorPerStep: 5, from: 15, to: 345, label: v => String(v / 100), value: s => s.indicatedAirspeedKnots }),
  horizon(0, 2.479, .049),
  gaugeDial({ x: .139, y: 2.504, radius: .040, title: "ALT", max: 10, step: 1, minorPerStep: 5, from: 0, to: 360, label: v => String(v % 10), value: s => s.altitudeMeters * 3.28084 / 100, turn: true }),
  // Angle of attack in degrees. The real gauge reads in its own units.
  gaugeDial({ x: -.233, y: 2.502, radius: .035, title: "ALPHA", max: 30, step: 5, minorPerStep: 5, from: 20, to: 340, label: String, value: s => s.angleOfAttackRadians * DEG }),
  compassCard(0, 2.351, .046),
  compassCard(-.139, 2.416, .030),
  gaugeDial({ x: .139, y: 2.410, radius: .034, title: "VSI", max: 60, step: 10, minorPerStep: 2, from: -150, to: 150, label: v => String(Math.abs(v / 10 - 3)), value: s => 30 + s.verticalSpeedMps * 196.85 / 100 }),
  gaugeDial({ x: .139, y: 2.324, radius: .031, title: "RAD ALT", max: 20, step: 5, minorPerStep: 5, from: 15, to: 345, label: String, value: s => s.heightAboveGroundMeters * 3.28084 / 100 }),
  ...[.251, .326].flatMap(x => [
    gaugeDial({ ...small, x, y: 2.522, title: "RPM", label: percent, value: s => s.engineSpool * 100 }),
    // The Buccaneer uses the same spool-based approximation for exhaust temperature.
    gaugeDial({ ...small, x, y: 2.444, title: "JPT", max: 800, step: 200, label: v => String(v / 100), value: s => 300 + 450 * s.engineSpool }),
    gaugeDial({ ...small, x, y: 2.366, title: "NOZZLE", label: percent, value: s => 15 + 75 * (s.reheat ?? 0) }),
    // Oil pressure is not modelled. Show the printed face without a live needle.
    { ...gaugeDial({ ...small, x, y: 2.289, title: "OIL", label: String, value: () => 0 }), hands: [] },
  ]),
  gaugeDial({ ...small, x: -.232, y: 2.322, title: "FUEL", label: percent, value: s => 100 * s.fuelKg / definitionOf(s).FUEL_CAPACITY_KG }),
];

export interface PhantomCockpit extends PilotCockpit {
  radarMount: TransformNode;
}

export async function createPhantomCockpit(scene: Scene, environment: RawCubeTexture, exterior: TransformNode): Promise<PhantomCockpit> {
  const [panel, cabin] = await Promise.all([
    loadAsset("/cockpit/phantom-main-panel.glb", url => LoadAssetContainerAsync(url, scene)),
    loadAsset("/cockpit/phantom-front-cabin.glb", url => LoadAssetContainerAsync(url, scene)),
  ]);
  const root = new TransformNode("cockpit-root", scene);
  const body = new TransformNode("phantom-cockpit", scene);
  body.parent = root;
  const model = mountPhantomCockpitModel(body, cabin);
  body.scaling.setAll(SCALE);
  body.position.copyFrom(PHANTOM_EYE).scaleInPlace(-SCALE);

  panel.addAllToScene();
  for (const node of panel.rootNodes) node.parent = body;
  const nearbyAirframe = mountPhantomCockpitExterior(body, exterior, environment);
  const stencils = finishPhantomCockpit(scene, body);
  const glazing = (name: string, colour: Color3, alpha: number) => {
    const material = new PBRMaterial(name, scene);
    material.albedoColor = colour;
    material.alpha = alpha;
    material.metallic = 0;
    material.roughness = .25;
    material.backFaceCulling = false;
    material.reflectionTexture = environment;
    material.environmentIntensity = .12;
    return material;
  };

  const centre = [-1, 1].map(side => centrePaneEdge(side).map(point => Vector3.FromArray(point)));
  const centreGlass = MeshBuilder.CreateRibbon("phantom-armoured-windscreen", { pathArray: centre }, scene);
  const quarterGlass = [-1, 1].map((side, i) =>
    MeshBuilder.CreateRibbon("phantom-quarter-windscreen", {
      pathArray: [quarterPaneEdge(side).map(point => Vector3.FromArray(point)), centre[i]],
    }, scene));
  const sides = glazing("phantom-quarter-glass", new Color3(.43, .55, .55), .048);
  centreGlass.material = glazing("phantom-armoured-glass", new Color3(.34, .51, .47), .10);
  for (const piece of [centreGlass, ...quarterGlass]) {
    piece.parent = body;
    piece.material ??= sides;
    piece.alphaIndex = 1;
  }

  const glass = new Mesh("phantom-optical-combiner", scene);
  const shape = new VertexData();
  const reflector = reflectorOutline();
  shape.positions = reflector.flat();
  shape.indices = reflector.slice(2).flatMap((_, i) => [0, i + 1, i + 2]);
  shape.normals = reflector.flatMap(() => [0, .38, -.92]);
  shape.applyToMesh(glass);
  glass.parent = body;
  glass.material = glazing("phantom-combiner-glass", new Color3(.47, .57, .51), .085);
  glass.alphaIndex = 2;
  const edge = MeshBuilder.CreateLines("phantom-combiner-polished-edge", {
    points: reflector.slice(1).concat([reflector[0]]).map(point => Vector3.FromArray(point)),
  }, scene);
  edge.parent = body;
  edge.color = new Color3(.55, .64, .59);
  edge.alpha = .16;
  edge.alphaIndex = 3;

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

  const rendered = [...model.meshes, ...panel.meshes.filter(mesh => mesh instanceof Mesh), stencils, centreGlass, ...quarterGlass, glass, edge, ...dials.meshes, ...warnings.meshes];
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
  fill.intensity = 1.16;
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
