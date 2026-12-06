/**
 * Buccaneer S.2B pilot's cockpit: the FlightGear model by Vivian Meazza et al (GPL-2.0, see
 * public/cockpit), converted by scripts/build-cockpit.py. The instruments that are driven here use
 * the calibrations from the original's animation files; the rest are static.
 */
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { SceneLoader } from "@babylonjs/core/Loading/sceneLoader";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import "@babylonjs/loaders/glTF";
import { FLAP_SETTINGS, type FlightState } from "./simulation";

/** Everything is enlarged about the eye so it stays beyond the near clip plane; the view is unchanged. */
const SCALE = 20;
/** Pilot's eye in the model's own frame (x right, y up, z aft), metres. */
const EYE = { x: 0, y: 1.19, z: -5.3 };
/** Area the sight symbology may occupy (metres): the model's "hud-glass", enlarged so it can be read. */
const SIGHT_GLASS = { left: -0.11, right: 0.04, bottom: 0.99, top: 1.14, bottomZ: -5.83, topZ: -5.68 };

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

export function createPilotCockpit(scene: Scene): PilotCockpit {
  const root = new TransformNode("pilot-cockpit", scene);
  // Model frame to cockpit frame: z forward, enlarged about the eye.
  const model = new TransformNode("cockpit-model", scene);
  model.parent = root;
  model.scaling.set(SCALE, SCALE, -SCALE);
  model.position.set(-EYE.x * SCALE, -EYE.y * SCALE, EYE.z * SCALE);

  const g = SIGHT_GLASS;
  const quad = MeshBuilder.CreatePlane("sight-glass-shape", { size: 1, updatable: true }, scene);
  quad.updateVerticesData("position", [g.left, g.bottom, g.bottomZ, g.right, g.bottom, g.bottomZ, g.right, g.top, g.topZ, g.left, g.top, g.topZ]);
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

    for (const entry of moving) {
      if (entry.kind !== "rotate") continue;
      for (const part of entry.parts) {
        for (const node of named(part)) {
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
      if (sinceUpdate < 1 / 30) return;
      sinceUpdate = 0;
      for (const apply of updaters) apply(state);
    },
  };
}
