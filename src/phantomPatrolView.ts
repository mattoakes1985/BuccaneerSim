import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { shadeScenery, type Atmosphere } from "./atmosphere";
import type { AutonomousAircraft } from "./autonomousAircraft";

export function createPhantomPatrolView(scene: Scene, air: Atmosphere) {
  let body: TransformNode | undefined;
  let started = false;
  const inspect = new URLSearchParams(location.search).get("phantom") === "inspect";
  const status = inspect ? document.createElement("div") : undefined;
  if (status) {
    status.style.cssText = "position:fixed;top:12px;left:12px;z-index:9999;background:#111;color:white;padding:10px;font:14px monospace;pointer-events:none";
    status.textContent = "Phantom: awaiting contact";
    document.body.append(status);
  }
  return (state: AutonomousAircraft | undefined, eye: Vector3) => {
    const nearby = state && Math.hypot(state.east-eye.x,state.north-eye.z,state.altitude-eye.y) < 15000;
    if (nearby && !started) {
      started = true;
      if (status) status.textContent = "Phantom: loading GLB";
      void LoadAssetContainerAsync("/models/phantom-ai-aligned.glb", scene).then(container => {
        body = new TransformNode("phantom-patrol", scene);
        container.addAllToScene();
        for (const root of container.rootNodes) root.parent = body;
        shadeScenery(container.materials, air);
        body.setEnabled(false);
        if (status) status.textContent = `Phantom: loaded ${container.meshes.length} meshes`;
      }).catch(error => {
        if (status) status.textContent = `Phantom: load failed — ${String(error)}`;
        console.warn("Phantom patrol asset unavailable", error);
      });
    }
    if (!body) return;
    body.setEnabled(Boolean(nearby));
    if (!state || !nearby) return;
    body.position.copyFromFloats(state.east, state.altitude, state.north);
    body.rotationQuaternion = Quaternion.FromLookDirectionLH(new Vector3(-Math.sin(state.heading),0,-Math.cos(state.heading)), Vector3.Up());
  };
}
