import { MeshBuilder, StandardMaterial, Color3, Vector3, type Scene, type TransformNode } from "@babylonjs/core";
import { stations, type Stores } from "./stores";
import { createBomb } from "./storeModel";

export function createStoreView(scene: Scene, aircraft: TransformNode) {
  const paint = new StandardMaterial("rack-paint", scene);
  paint.diffuseColor = new Color3(0.21, 0.24, 0.25);
  paint.specularColor.setAll(0.12);
  const first = createBomb(scene);
  const nodes = aircraft.getChildTransformNodes();
  const door = nodes.find((n) => n.name === "bombBay")!;
  const port = nodes.find((n) => n.name === "wingFoldL")!;
  const starboard = nodes.find((n) => n.name === "wingFoldR")!;
  const models = stations.map((station, i) => {
    const { x, y, z, internal } = station;
    const rack = internal
      ? null
      : MeshBuilder.CreateBox("rack-" + i, { width: 0.14, height: 0.49, depth: 1.12 }, scene);
    if (rack) {
      rack.material = paint;
      rack.parent = aircraft;
      rack.position.set(y, -0.49, x - 0.12);
      // Keep the extended pose when binding across the glTF mount transform.
      rack.setParent(y < 0 ? port : starboard);
    }
    const model = i ? first.clone("store-" + i, null) : first;
    // Ambient fill on the shaded underside should never bloom like a navigation light.
    scene.getGlowLayerByName("glow")?.addExcludedMesh(model);
    model.scaling.setAll(internal ? 0.56 : 0.64);
    const location = internal ? new Vector3(station.mount.x, station.mount.y, station.mount.z) : new Vector3(0, 0.49 - z, 0.12);
    return { model, rack, location };
  });
  return (stores: Stores) => {
    models.forEach(({ model, rack, location }, i) => {
      const round = stores.rounds[i - (models.length - stores.rounds.length)];
      rack?.setEnabled(!!round);
      const mounted = round?.phase === "ready";
      // Skip the fully occluded meshes on mobile while the skin is shut.
      model.setEnabled((mounted && (!!rack || stores.bay.ticks > 0)) || !!round?.bomb);
      if (mounted) {
        model.parent = rack ?? door;
        model.position.copyFrom(location);
        model.rotation.setAll(0);
      } else if (round?.bomb) {
        model.parent = null;
        const { positionNed: p, velocityNed: v } = round.bomb;
        model.position.set(p.y, -p.z, p.x);
        model.lookAt(new Vector3(p.y + v.y, -p.z - v.z, p.x + v.x));
      }
    });
  };
}
