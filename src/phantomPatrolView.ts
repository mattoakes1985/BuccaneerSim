import { loadAsset } from "./assetUrls";
import { configurationForPhase } from "./aiAircraftConfiguration";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { shadeScenery, type Atmosphere } from "./atmosphere";
import type { AutonomousAircraft } from "./autonomousAircraft";

export function createPhantomPatrolView(scene: Scene, air: Atmosphere, model = "/models/phantom-ai-aligned.glb", label = "Phantom", inspect = false) {
  let body: TransformNode | undefined;
  let started = false;
  const status = inspect ? document.createElement("div") : undefined;
  if (status) {
    status.style.cssText = "position:fixed;top:12px;left:12px;z-index:9999;background:#111;color:white;padding:10px;font:14px monospace;pointer-events:none";
    status.textContent = `${label}: awaiting contact`;
    document.body.append(status);
  }
  return (state: AutonomousAircraft | undefined, eye: Vector3) => {
    const nearby = state && Math.hypot(state.east-eye.x,state.north-eye.z,state.altitude-eye.y) < 15000;
    if (nearby && !started) {
      started = true;
      if (status) status.textContent = `${label}: loading GLB`;
      void loadAsset(model, url => LoadAssetContainerAsync(url, scene)).then(container => {
        body = new TransformNode(label, scene);
        container.addAllToScene();
        for (const root of container.rootNodes) root.parent = body;
        shadeScenery(container.materials, air);
        body.setEnabled(false);
        if (status) status.textContent = `${label}: loaded ${container.meshes.length} meshes`;
      }).catch(error => {
        if (status) status.textContent = `${label}: load failed — ${String(error)}`;
        console.warn("Phantom patrol asset unavailable", error);
      });
    }
    if (!body) return;
    body.setEnabled(Boolean(nearby));
    if (!state || !nearby) return;
    if (status) {
      const phase = state.phase ?? "patrol";
      const configuration = configurationForPhase(phase);
      status.textContent = label + ": " + phase + " | gear command " + (configuration.gearDown ? "DOWN" : "UP") + " (visual rig pending)";
    }
    body.position.copyFromFloats(state.east, state.altitude, state.north);
    body.rotationQuaternion = Quaternion.FromLookDirectionLH(new Vector3(-Math.sin(state.heading),0,-Math.cos(state.heading)), Vector3.Up());
  };
}
