/** Visiting and resident aircraft on the apron stands. Each model is fetched once, when the eye first comes near a base that uses it. */
import { assetUrls, loadAsset } from "./assetUrls";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { CreateGround } from "@babylonjs/core/Meshes/Builders/groundBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { shadeScenery, type Atmosphere } from "./atmosphere";
import type { Scene } from "@babylonjs/core/scene";
import type { Airfield } from "./airfieldGeometry";
import { VISITOR_LOAD_RADIUS_METRES, VISITOR_MODELS, standType } from "./visitorTypes";
import type { VisitorType } from "./visitorTypes";

export function createVisitors(scene: Scene, fields: readonly Airfield[], ground: (x: number, z: number) => number, air: Atmosphere): (eye: Vector3) => void {
  const started = new Set<string>();
  const place = async (type: VisitorType, field: Airfield, indexes: number[]): Promise<void> => {
    const container = await loadAsset(VISITOR_MODELS[type].url, url => LoadAssetContainerAsync(url, scene));
    container.addAllToScene();
    // One baked mask per model and apron heading (scripts/build-visitor-shadows.py).
    const name = field.id + "-" + type + "-shadow";
    const shade = new StandardMaterial(name, scene);
    shade.disableLighting = true;
    shade.emissiveColor = new Color3(.02, .03, .03);
    shade.diffuseColor = Color3.Black();
    const [url, fallback] = assetUrls("/models/" + name + ".png");
    const mask = new Texture(url, scene, {
      onError: fallback ? () => { if (mask.url === url) mask.updateURL(fallback); } : undefined,
    });
    shade.opacityTexture = mask;
    shade.alpha = .72;
    shade.zOffset = -6;
    shadeScenery([...container.materials, shade], air);
    for (const index of indexes) {
      const { position: [x, z], heading } = field.stands[index];
      const body = new TransformNode(`parked-${field.id}-${type}-${index}`, scene);
      // Clones share geometry and materials; the models are metres, nose +Z, origin on the ground under the main wheels.
      for (const root of container.rootNodes) root.clone(`${root.name}-${field.id}-${index}`, body);
      body.position.copyFromFloats(x, ground(x, z), z);
      const shadow = CreateGround(name + "-" + index, { width: 48, height: 64 }, scene);
      shadow.position.copyFromFloats(x + 4, body.position.y + .035, z + 15);
      shadow.material = shade;
      shadow.isPickable = false;
      body.rotationQuaternion = Quaternion.FromLookDirectionLH(new Vector3(-Math.sin(heading), 0, -Math.cos(heading)), Vector3.Up());
    }
    // The originals stay out of sight; only the placed clones show.
    for (const root of container.rootNodes) (root as TransformNode).setEnabled(false);
  };
  return (eye) => {
    for (const field of fields) {
      const [cx, cz] = field.runways[0].centre;
      if (Math.hypot(eye.x - cx, eye.z - cz) > VISITOR_LOAD_RADIUS_METRES) continue;
      const wanted = new Map<VisitorType, number[]>();
      field.stands.forEach((stand, index) => {
        const type = standType(field.id, index, stand.type);
        if (type in VISITOR_MODELS) wanted.set(type as VisitorType, [...(wanted.get(type as VisitorType) ?? []), index]);
      });
      for (const [type, indexes] of wanted) {
        const key = `${field.id}:${type}`;
        if (started.has(key)) continue;
        started.add(key);
        place(type, field, indexes).catch((error) => { console.warn(`Could not load ${VISITOR_MODELS[type].label}`, error); });
      }
    }
  };
}
