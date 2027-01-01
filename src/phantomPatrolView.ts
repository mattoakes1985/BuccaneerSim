import { configurationForPhase } from "./aiAircraftConfiguration";
import { bindPhantomRig } from "./phantomRig";
import { loadAsset } from "./assetUrls";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import type { Scene } from "@babylonjs/core/scene";
import { shadeScenery, type Atmosphere } from "./atmosphere";
import type { AutonomousAircraft } from "./autonomousAircraft";
import { createPropellers } from "./propellers";
import { createAircraftShadow } from "./shadow";
import { SUN_TOWARD } from "./sun";

const VISIBLE_METRES = 15000, SHADOW_METRES = 3000;
/** Hinges of legs named in the model: main legs fold inward, the nose leg aft. Models without them stay as they are. */
const LEGS: Record<string, { axis: Vector3; turn: number }> = {
  gear_left: { axis: new Vector3(0, 0, 1), turn: -1.5 },
  gear_right: { axis: new Vector3(0, 0, 1), turn: 1.5 },
  gear_nose: { axis: new Vector3(1, 0, 0), turn: 1.5 },
};

/** Faint disc swept by turning propellers, shared by every aircraft. */
const blurs = new WeakMap<Scene, StandardMaterial>();
function blurMaterial(scene: Scene, air: Atmosphere): StandardMaterial {
  let blur = blurs.get(scene);
  if (!blur) {
    blur = new StandardMaterial("propeller-blur", scene);
    blur.diffuseColor = new Color3(.12, .12, .13);
    blur.specularColor = Color3.Black();
    blur.alpha = .1;
    blur.backFaceCulling = false;
    shadeScenery([blur], air);
    blurs.set(scene, blur);
  }
  return blur;
}

/** Aircraft of one type share a single download, geometry and materials. */
const shared = new WeakMap<Scene, Map<string, Promise<AssetContainer>>>();
function loadModel(scene: Scene, air: Atmosphere, model: string): Promise<AssetContainer> {
  const models = shared.get(scene) ?? new Map<string, Promise<AssetContainer>>();
  shared.set(scene, models);
  const known = models.get(model);
  if (known) return known;
  const loading = loadAsset(model, url => LoadAssetContainerAsync(url, scene)).then(container => {
    container.addAllToScene();
    shadeScenery(container.materials, air);
    for (const root of container.rootNodes) (root as TransformNode).setEnabled(false);
    return container;
  });
  models.set(model, loading);
  return loading;
}

export function createPhantomPatrolView(scene: Scene, air: Atmosphere, model: string, label: string, inspect = false, ground?: (x: number, z: number) => number) {
  let body: TransformNode | undefined;
  let shade: TransformNode | undefined;
  let drawShadow: ((aircraft: TransformNode) => void) | undefined;
  let started = false;
  const legs: { node: TransformNode; axis: Vector3; turn: number }[] = [];
  const removableGear: TransformNode[] = [];
  let rig: ReturnType<typeof bindPhantomRig> | undefined;
  let turnPropellers: ((seconds: number) => void) | undefined;
  const status = inspect ? document.createElement("div") : undefined;
  if (status) {
    status.style.cssText = "position:fixed;top:12px;left:12px;z-index:9999;background:#111;color:white;padding:10px;font:14px monospace;pointer-events:none";
    status.textContent = `${label}: awaiting contact`;
    document.body.append(status);
  }
  return (state: AutonomousAircraft | undefined, eye: Vector3) => {
    const distance = state ? Math.hypot(state.east-eye.x,state.north-eye.z,state.altitude-eye.y) : Infinity;
    const nearby = distance < VISIBLE_METRES;
    if (nearby && !started) {
      started = true;
      if (status) status.textContent = `${label}: loading GLB`;
      void loadModel(scene, air, model).then(container => {
        body = new TransformNode(label, scene);
        for (const root of container.rootNodes) (root as TransformNode).clone(`${root.name}-${label}`, body)?.setEnabled(true);
        for (const node of body.getChildTransformNodes()) {
          // Cloning prefixes each part with its parent's name.
          const leg = LEGS[node.name.split(".").pop()!];
          if (leg) legs.push({ node, ...leg });
          if (node.name.split(".").pop() === "lightning_gear") removableGear.push(node);
        }
        if (model === "/models/phantom-patrol.glb") rig = bindPhantomRig(body.getChildTransformNodes());
        turnPropellers = createPropellers(body, scene, () => blurMaterial(scene, air));
        // The shared outline is a close stand-in for a Phantom's soft shadow; its origin is the airframe centre.
        shade = new TransformNode(label + "-shadow-origin", scene);
        shade.parent = body;
        shade.position.set(0, 1.9, rig ? .47 : 2);
        body.setEnabled(false);
      }).catch(error => {
        if (status) status.textContent = `${label}: load failed — ${String(error)}`;
        console.warn(`${label} asset unavailable`, error);
      });
    }
    if (!body) return;
    body.setEnabled(nearby);
    if (!state || !nearby) return;
    if (status) {
      const gear = state.gear ?? (legs.length ? 1 : 0);
      status.textContent = `${label}: ${state.phase ?? "patrol"} | ${Math.round(state.speed * 1.944)} kt | ${Math.round(state.altitude / 0.3048)} ft | gear `
        + (gear === 1 ? "down" : gear === 0 ? "up" : "moving");
    }
    body.position.copyFromFloats(state.east, state.altitude, state.north);
    body.rotationQuaternion = Quaternion.RotationYawPitchRoll(state.heading, -(state.pitch ?? 0), -(state.bank ?? 0));
    turnPropellers?.(performance.now() / 1000);
    const phase = state.phase ?? "patrol";
    const unit = (value: number) => Math.max(-1, Math.min(1, value));
    rig?.(configurationForPhase(phase), {
      roll: unit((state.bank ?? 0) / .42), pitch: unit((state.pitch ?? 0) / .16), yaw: 0,
      hookDown: false, speedBrake: false, wingsFolded: false,
    }, Math.min(.1, scene.getEngine().getDeltaTime() / 1000), state.gear);
    for (const { node, axis, turn } of legs) {
      const gear = state.gear ?? 1;
      node.setEnabled(gear > 0);
      node.rotationQuaternion = Quaternion.RotationAxis(axis, turn * (1 - gear));
    }
    for (const node of removableGear) node.setEnabled((state.gear ?? 1) > 0.5);
    if (ground && shade && state.sortie && distance < SHADOW_METRES) {
      drawShadow ??= createAircraftShadow(scene, ground, new Vector3(-SUN_TOWARD[0], -SUN_TOWARD[1], -SUN_TOWARD[2]));
      drawShadow(shade);
    }
  };
}
