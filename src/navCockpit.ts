/**
 * The navigator's place in the Buccaneer, in the observer's cabin that src/cockpit.ts loads. What works is driven here: the picture on the cabin's scope, and the dials,
 * counters, flags, lamps and chart board built by scripts/build-nav-panel.py. The arrangement is ours, not a survey of the aircraft.
 */
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { RawCubeTexture } from "@babylonjs/core/Materials/Textures/rawCubeTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { PickingInfo } from "@babylonjs/core/Collisions/pickingInfo";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { ImportMeshAsync } from "@babylonjs/core/Loading/sceneLoader";
import type { Scene } from "@babylonjs/core/scene";
import { loadAsset } from "./assetUrls";
import { COCKPIT_GROUP, EYE, lightCockpit } from "./cockpit";
import { buildDials, compassCard, gaugeDial, stopwatchDial, type Dial } from "./dials";
import type { NavView } from "./navigatorSeat";
import type { FlightState } from "./simulation";

/** The navigator's eye in the model's frame, a little right of the pilot's line, metres. */
const NAV_EYE = { x: 0, y: 1.22, z: -4.0 };
/** Where the head goes for each view, from the pilot's eye in metres, and how far down it looks on a screen with nothing over it. */
const pose = (x: number, y: number, z: number, pitch: number) => ({ right: x - EYE.x, up: y - EYE.y, forward: EYE.z - z, pitch });
export const NAV_POSES: Record<NavView, ReturnType<typeof pose>> = {
  panel: pose(NAV_EYE.x, NAV_EYE.y, NAV_EYE.z, -0.46),
  radar: pose(-0.03, 0.9, -4.24, -0.36),
  chart: pose(NAV_EYE.x, NAV_EYE.y, NAV_EYE.z, -0.9),
  out: pose(NAV_EYE.x, NAV_EYE.y + 0.05, NAV_EYE.z, -0.1),
};
/** The foot of the instrument plates, under the middle of the scope, in the model's frame. They cover the plain switch boxes of the cabin model. */
const PLATES = { x: -0.03, y: 0.5975, z: -4.541 };
const FT = 0.3048, KNOT = 1852 / 3600;
/** The scope's glass, and the sheet on the chart board, from there. */
const SCOPE = { x: 0, y: 0.2055, radius: 0.0885, z: 0.0725 };
const BOARD = { x: 0, y: 0.0425, z: 0.352, lean: 1.18, width: 0.264, height: 0.196 };
/** Where the build script leaves the bezels for them. */
const DIALS: Dial[] = [
  compassCard(-0.311, 0.222, 0.045),
  gaugeDial({ x: -0.199, y: 0.222, radius: 0.045, title: "KNOTS", max: 800, step: 100, minorPerStep: 5, from: 15, to: 345, label: v => String(v / 100), value: s => s.indicatedAirspeedKnots }),
  gaugeDial({ x: -0.311, y: 0.1, radius: 0.045, title: "1000 FT", max: 10, step: 1, minorPerStep: 5, from: 0, to: 360, label: v => String(v % 10), value: s => s.altitudeMeters / FT / 100, turn: true }),
  gaugeDial({ x: -0.199, y: 0.1, radius: 0.045, title: "FT x100", max: 50, step: 10, minorPerStep: 5, from: 20, to: 340, label: v => String(v), value: s => s.heightAboveGroundMeters / FT / 100 }),
  gaugeDial({ x: 0.199, y: 0.222, radius: 0.045, title: "KNOTS", max: 700, step: 100, minorPerStep: 5, from: 20, to: 340, label: v => String(v / 100), value: s => Math.hypot(s.velocityNed.x, s.velocityNed.y) / KNOT }),
  stopwatchDial(0.311, 0.222, 0.045),
];

export interface NavReadings { /** Nautical miles and seconds to the point being steered for. */ toGo?: { rangeNm: number; seconds?: number }; brakes: boolean; bay: boolean; hook: boolean; cleared: boolean }

export function createNavCockpit(scene: Scene, model: TransformNode, environment: RawCubeTexture, scope: HTMLCanvasElement, map: () => HTMLCanvasElement | undefined) {
  const root = new TransformNode("nav-cockpit", scene);
  root.parent = model;
  root.position.set(PLATES.x, PLATES.y, PLATES.z);
  root.setEnabled(false);
  const drive: ((s: FlightState) => void)[] = [];
  const picture = (name: string, width: number, height: number, w: number, h: number, x: number, y: number, z: number) => {
    const texture = new DynamicTexture(name, { width, height }, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
    const round = name === "dial-nav-scope";
    texture.uScale = -1; texture.uOffset = 1;
    if (round) { texture.vScale = -1; texture.vOffset = 1; }
    const material = new StandardMaterial(name, scene);
    material.diffuseTexture = texture; material.disableLighting = true; material.emissiveColor = new Color3(0.8, 0.8, 0.8); material.specularColor = Color3.Black(); material.backFaceCulling = false;
    const plane = round ? MeshBuilder.CreateDisc(name, { radius: w / 2, tessellation: 64 }, scene) : MeshBuilder.CreatePlane(name, { width: w, height: h }, scene);
    plane.rotation.y = Math.PI; plane.material = material; plane.parent = root; plane.position.set(x, y, z);
    return { plane, texture, g: texture.getContext() as unknown as CanvasRenderingContext2D };
  };
  const tube = picture("dial-nav-scope", 1024, 1024, SCOPE.radius * 2, SCOPE.radius * 2, SCOPE.x, SCOPE.y, SCOPE.z);
  const chart = picture("dial-nav-chart", 1024, 760, BOARD.width, BOARD.height, BOARD.x, BOARD.y - 0.004 * Math.cos(BOARD.lean) + 0.0012 * Math.sin(BOARD.lean), BOARD.z + 0.004 * Math.sin(BOARD.lean) + 0.0012 * Math.cos(BOARD.lean));
  chart.plane.rotation.x = BOARD.lean;
  const windows = picture("dial-nav-counters", 512, 96, 0.118, 0.0175, 0.255, 0.302, 0.0012);
  const flags = picture("dial-nav-flags", 512, 96, 0.115, 0.019, -0.255, 0.302, 0.0012);
  /** The lit glass of a lamp. */
  const glow = (name: string, x: number, y: number, colour: Color3) => {
    const material = new StandardMaterial(name, scene), plane = MeshBuilder.CreateDisc(name, { radius: 0.0052, tessellation: 24 }, scene);
    material.disableLighting = true; material.emissiveColor = colour; material.specularColor = Color3.Black(); material.backFaceCulling = false;
    plane.material = material; plane.parent = root; plane.position.set(x, y, 0.0106); plane.rotation.y = Math.PI; plane.isVisible = false;
    return plane;
  };
  const released = glow("dial-nav-release", 0.317, 0.128, new Color3(1, 0.62, 0.16)), bayOpen = glow("dial-nav-bay", 0.317, 0.101, new Color3(0.3, 1, 0.45));
  let shownCounters = "", shownFlags = "", chartAt = 0;
  void loadAsset("/cockpit/nav-panel.glb", url => ImportMeshAsync(url, scene)).then(result => {
    const loader = result.meshes[0];
    for (const child of loader.getChildren()) (child as TransformNode).parent = root;
    loader.dispose(true);
    const dials = buildDials(scene, root, new Map(), false, true, DIALS, 0.0045);
    drive.push(dials.update);
    const meshes = [...result.meshes.filter((m): m is Mesh => m instanceof Mesh && !m.isDisposed() && m.getTotalVertices() > 0), ...dials.meshes.filter(m => m.material), tube.plane, windows.plane, flags.plane, chart.plane, released, bayOpen];
    for (const mesh of meshes) { mesh.renderingGroupId = COCKPIT_GROUP; mesh.alwaysSelectAsActiveMesh = true; }
    lightCockpit(scene, meshes, environment);
  }).catch(error => console.error("The navigator's panel failed to load", error));

  function counters(readings: NavReadings): void {
    const { toGo } = readings, time = toGo?.seconds === undefined ? "--:--" : `${Math.min(99, Math.floor(toGo.seconds / 60))}`.padStart(2, "0") + ":" + `${Math.floor(toGo.seconds % 60)}`.padStart(2, "0");
    const range = toGo ? toGo.rangeNm.toFixed(1).padStart(5, "0") : "---.-", now = range + time;
    if (now !== shownCounters) {
      shownCounters = now;
      const { g, texture } = windows;
      g.fillStyle = "#0b0b0b"; g.fillRect(0, 0, 512, 96);
      g.font = "bold 66px Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#e9e6d6";
      [range, time].forEach((word, side) => [...word].forEach((digit, i) => { const x = 112 + side * 287 + (i - 2) * 42; g.fillStyle = "#151515"; g.fillRect(x - 19, 8, 38, 80); g.fillStyle = "#e9e6d6"; g.fillText(digit, x, 50); }));
      texture.update();
    }
    const set = [readings.brakes, readings.bay, readings.hook], key = set.join();
    if (key !== shownFlags) {
      shownFlags = key;
      const { g, texture } = flags;
      set.forEach((on, i) => {
        const x = i * 196 - 10, w = 140;
        g.save(); g.beginPath(); g.rect(x, 0, w, 96); g.clip();
        g.fillStyle = on ? "#c9971a" : "#0b0b0b"; g.fillRect(x, 0, w, 96);
        if (!on) { g.strokeStyle = "#d8d5c4"; g.lineWidth = 15; for (let k = -2; k < 9; k++) { g.beginPath(); g.moveTo(x + k * 32, 100); g.lineTo(x + k * 32 + 60, -4); g.stroke(); } }
        else { g.fillStyle = "#14110a"; g.font = "bold 46px Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("OUT", x + w / 2, 50); }
        g.restore();
      });
      texture.update();
    }
  }
  return {
    root,
    /** Where a ray from the eye meets the tube, in the measure of its picture, or whether it meets the chart. */
    touched(pick: (is: (mesh: AbstractMesh) => boolean) => PickingInfo): { x: number; y: number } | "chart" | undefined {
      const { pickedMesh, pickedPoint } = pick(mesh => mesh === tube.plane || mesh === chart.plane);
      if (!pickedMesh || !pickedPoint) return;
      if (pickedMesh === chart.plane) return "chart";
      const at = Vector3.TransformCoordinates(pickedPoint, root.getWorldMatrix().clone().invert());
      return { x: 512 + (at.x - SCOPE.x) / SCOPE.radius * 512, y: 512 - (at.y - SCOPE.y) / SCOPE.radius * 512 };
    },
    /** `redraw` when the radar's picture has changed. */
    update(state: FlightState, readings: NavReadings, redraw: boolean): void {
      for (const apply of drive) apply(state);
      counters(readings);
      released.isVisible = readings.cleared;
      bayOpen.isVisible = readings.bay;
      const sheet = map(), now = performance.now();
      if (sheet?.width && now - chartAt > 500) {
        chartAt = now;
        // As much of the chart as fits the sheet's shape, from its middle.
        const wide = Math.min(sheet.width, sheet.height * 1024 / 760), high = wide * 760 / 1024;
        chart.g.drawImage(sheet, (sheet.width - wide) / 2, (sheet.height - high) / 2, wide, high, 0, 0, 1024, 760);
        chart.texture.update();
      }
      if (redraw) { tube.g.drawImage(scope, 0, 0, 1024, 1024); tube.texture.update(); }
    },
  };
}
