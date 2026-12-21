import { MeshBuilder, StandardMaterial, Color3, Vector3, type Scene, type TransformNode } from "@babylonjs/core";
import { stations, type Stores } from "./stores";
import { createBomb } from "./vessels";

export function createStoreView(scene: Scene, aircraft: TransformNode) {
  const paint = new StandardMaterial("rack-paint", scene);
  paint.diffuseColor = new Color3(0.21, 0.24, 0.25);
  paint.specularColor.setAll(0.12);
  const first = createBomb(scene);
  const models = stations.map(({ x, y, z, internal }, i) => {
    const rack = internal
      ? null
      : MeshBuilder.CreateBox("rack-" + i, { width: 0.14, height: 0.49, depth: 1.12 }, scene);
    if (rack) {
      rack.material = paint;
      rack.parent = aircraft;
      rack.position.set(y, -0.49, x - 0.12);
    }
    const model = i ? first.clone("store-" + i, null) : first;
    model.scaling.setAll(0.64);
    return { model, rack, location: new Vector3(y, -z, x) };
  });
  return (stores: Stores) => {
    models.forEach(({ model, rack, location }, i) => {
      const round = stores.rounds[i - (models.length - stores.rounds.length)];
      rack?.setEnabled(!!round);
      const mounted = !!rack && round?.phase === "ready";
      model.setEnabled(mounted || !!round?.bomb);
      if (mounted) {
        model.parent = aircraft;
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
