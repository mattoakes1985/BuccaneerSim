import { loadAsset } from "./assetUrls";
import {
  Color3,
  DynamicTexture,
  LoadAssetContainerAsync,
  type StandardMaterial,
  Mesh,
  type Scene,
} from "@babylonjs/core";
import { SUN_TOWARD, SHADOW_REACH } from "./sun";
import { DECK } from "./carrier";
import { carts, parking, tractors } from "./deckLayout";
import type { Kit } from "./vessels";

export async function parkAircraft(scene: Scene, ship: Mesh) {
  const models = await loadAsset("/models/deck-aircraft.glb", url => LoadAssetContainerAsync(url, scene));
  models.addAllToScene();
  for (const source of models.meshes) {
    if (!(source instanceof Mesh) || !source.getTotalVertices()) continue;
    // The file has a single primitive per node with no local transform.
    // Keep the glTF root's X reflection on every instance.
    const stands = parking.filter((stand) => source.name.startsWith(stand.type));
    stands.forEach(({ x, z, yaw }, index) => {
      const plane = index ? source.createInstance(source.name + index) : source;
      plane.parent = ship;
      plane.rotationQuaternion = null;
      plane.rotation.y = yaw;
      plane.scaling.x = -1;
      plane.position.set(x, DECK, z);
      plane.isPickable = false;
    });
  }
}

const gold = new Color3(0.57, 0.32, 0.027),
  tyre = new Color3(0.045, 0.048, 0.047);
const red = new Color3(0.48, 0.073, 0.039),
  steel = new Color3(0.31, 0.35, 0.34);
// Chassis-local wheel offsets are shared by the geometry and the painted mask.
const tractorWheels = [[-0.84, -1.06], [0.84, -1.06], [-0.84, 1.06], [0.84, 1.06]];
const cartWheels = [[-0.38, -0.22], [0.38, -0.22]];
// Contact centres measured at the lowest tyres in deck-aircraft.glb, after
// the X reflection used by parkAircraft. The Sea King has paired main wheels.
const buccaneerWheels = [[-1.65, -1.24], [1.70, -1.24], [0.018, 4.95]];
const seaKingWheels = [[-2.15, 0], [-1.81, 0], [1.81, 0], [2.15, 0], [0, -7.05]];

/** Chocks, compact tow tractors with open seats, hose trolleys and equipment cases. */
export function parkEquipment(k: Kit) {
  const wheel = (x: number, z: number, r: number) => {
    k.tube(r * 2, 0.26, x, DECK + r, z, tyre, 12).rotation.z = Math.PI / 2;
    k.tube(r, 0.29, x, DECK + r, z, steel).rotation.z = Math.PI / 2;
  };
  for (const [x, z] of tractors) {
    k.box(1.78, 0.46, 3.45, x, DECK + 0.55, z, gold);
    k.box(1.62, 0.41, 1.95, x, DECK + 0.92, z + 0.61, gold);
    k.box(1.45, 0.36, 0.04, x, DECK + 0.92, z + 1.6, tyre);
    k.box(1.86, 0.18, 0.19, x, DECK + 0.37, z + 1.74, steel);
    k.box(1.8, 0.16, 0.22, x, DECK + 0.32, z - 1.77, steel);
    for (const [dx, dz] of tractorWheels) wheel(x + dx, z + dz, 0.38);
    for (const d of [-1, 1]) {
      k.box(0.18, 0.16, 0.07, x + d * 0.58, DECK + 0.95, z + 1.62, new Color3(0.91, 0.87, 0.7));
      k.box(0.1, 0.16, 0.36, x + d * 0.61, DECK + 0.65, z + 1.74, tyre).rotation.z = 0.5;
    }
    k.box(0.6, 0.13, 0.58, x - 0.36, DECK + 0.87, z - 1, tyre);
    k.box(0.6, 0.58, 0.12, x - 0.36, DECK + 1.1, z - 1.3, tyre);
    k.tube(0.055, 0.57, x - 0.36, DECK + 1.03, z - 0.48, steel).rotation.x = -0.26;
    k.tube(0.33, 0.06, x - 0.36, DECK + 1.31, z - 0.55, tyre).rotation.x = -0.26;
    k.tube(0.052, 0.9, x + 0.62, DECK + 1.2, z - 1.4, steel);
    k.tube(0.16, 0.18, x + 0.62, DECK + 1.69, z - 1.4, gold);
    for (let j = 0; j < 7; j++) k.box(1, 0.02, 0.047, x, DECK + 1.13, z + 0.2 + j * 0.13, steel);
  }
  for (const [x, z] of carts) {
    k.box(0.78, 0.12, 1.45, x, DECK + 0.32, z, red);
    for (const [dx, dz] of cartWheels) wheel(x + dx, z + dz, 0.25);
    for (const side of [-1, 1]) {
      k.barrel(0.33, 1.3, x + side * 0.18, DECK + 0.54, z, red);
      k.tube(0.055, 0.78, x + side * 0.32, DECK + 0.71, z - 0.68, steel);
    }
    k.box(0.71, 0.07, 0.06, x, DECK + 1.09, z - 0.68, steel);
    k.box(0.78, 0.22, 0.62, x, DECK + 0.82, z - 0.17, tyre);
  }
  for (const { x, z, yaw, type } of parking) {
    if (type !== "buccaneer") continue;
    for (const side of [-1, 1])
      for (const fore of [-1, 1]) {
        const dx = 1.68 * side,
          dz = -1.24 + fore * 0.43;
        k.box(
          0.44,
          0.17,
          0.21,
          x + dx * Math.cos(yaw) + dz * Math.sin(yaw),
          DECK + 0.09,
          z + dz * Math.cos(yaw) - dx * Math.sin(yaw),
          gold,
        ).rotation.y = yaw;
      }
  }
}

// Paint into the deck itself so small tyre contacts and wider underbody
// shade follow the carrier and stay clipped at its edges.
export function paintContactShadows(g: CanvasRenderingContext2D) {
  g.save();
  const patch = (x: number, z: number, w: number, d: number, opacity: number) => {
    g.save();
    g.translate(x, z);
    g.scale(w, d);
    const gradient = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    gradient.addColorStop(0, `rgba(4,8,12,${opacity})`);
    gradient.addColorStop(0.6, `rgba(4,8,12,${opacity * 0.75})`);
    gradient.addColorStop(1, "rgba(4,8,12,0)");
    g.fillStyle = gradient;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  };
  const contact = (x: number, z: number, width: number, length: number) => {
    patch(x, z, width, length, 0.39);
    patch(x, z, width * 0.58, length * 0.53, 0.73);
  };
  for (const { x, z, yaw, type } of parking) {
    g.save();
    g.translate(x, z);
    g.rotate(-yaw);
    if (type === "buccaneer") {
      patch(0, -0.9, 2.8, 10.8, 0.55);
      patch(0, -2, 5.4, 3.2, 0.56);
      for (const [dx, dz] of buccaneerWheels) contact(dx, dz, 0.46, 0.57);
    } else {
      patch(0, -1, 2.9, 6.3, 0.64);
      patch(0, -8, 1.12, 6.6, 0.44);
      patch(0, -0.1, 3.6, 1.38, 0.37);
      for (const [dx, dz] of seaKingWheels) contact(dx, dz, 0.33, 0.46);
    }
    g.restore();
  }
  for (const [x, z] of tractors) {
    patch(x, z, 1.28, 2.1, 0.49);
    for (const [dx, dz] of tractorWheels) contact(x + dx, z + dz, 0.37, 0.47);
  }
  for (const [x, z] of carts) {
    patch(x, z, 0.69, 0.98, 0.37);
    for (const [dx, dz] of cartWheels) contact(x + dx, z + dz, 0.28, 0.35);
  }
  g.restore();
}

/** Project the main masses onto the deck's own UVs. One mask, clipped by
 * the flight deck, refreshed when the carrier turns by about one degree. */
export function createParkShadows(scene: Scene, deck: Mesh) {
  const texture = new DynamicTexture("deck-shade", { width: 512, height: 2048 }, scene, true);
  (deck.material as StandardMaterial).ambientTexture = texture;
  const g = texture.getContext() as CanvasRenderingContext2D;
  let previous = Infinity;
  return (heading: number) => {
    if (Math.abs(previous - heading) < 0.018) return;
    previous = heading;
    g.setTransform(6.4, 0, 0, -6.4, 44 * 6.4, 1024);
    g.fillStyle = "white";
    g.fillRect(-44, -160, 80, 320);
    const angle = Math.atan2(-SUN_TOWARD[0], -SUN_TOWARD[2]) - heading;
    g.strokeStyle = g.fillStyle = "#959ba2";
    g.lineCap = "round";
    for (const { x, z, yaw, type } of parking) {
      const dx = SHADOW_REACH * Math.sin(angle - yaw),
        dz = SHADOW_REACH * Math.cos(angle - yaw);
      g.save();
      g.translate(x, z);
      g.rotate(-yaw);
      const line = (x1: number, z1: number, h1: number, x2: number, z2: number, h2: number, width: number) => {
        g.beginPath();
        g.moveTo(x1 + h1 * dx, z1 + h1 * dz);
        g.lineTo(x2 + h2 * dx, z2 + h2 * dz);
        g.lineWidth = width;
        g.stroke();
      };
      if (type === "buccaneer") {
        line(0, -9, 2.5, 0, 7, 2.55, 1.38);
        line(0, -4, 2.4, 0, 3, 2.55, 3.26);
        line(0, -6.7, 2.6, 0, -8, 5.04, 1.32);
        line(-2, -8, 5.04, 2, -8, 5.04, 1.4);
        for (const side of [-1, 1]) {
          line(side * 1.4, -0.95, 2.3, side * 2.72, -1.8, 2.46, 3.1);
          line(side * 2.72, -1.8, 2.46, side * 0.96, -3.83, 6.0, 2.28);
          line(side * 1.68, -1.24, 0, side * 1.68, -0.8, 2.2, 0.4);
        }
        line(0, 4.95, 0, 0, 5, 2, 0.32);
      } else {
        line(0, -5, 2.2, 0, 3, 2.2, 3.12);
        line(0, -4, 2.8, 0, -12, 3.2, 1.06);
        line(0, -1, 4.6, 0, -10, 4.1, 1.62);
        line(-2.3, 0, 1.35, 2.3, 0, 1.35, 1.7);
      }
      g.restore();
    }
    // An elevated chassis has a wider, lighter penumbra than the tyre
    // contacts painted into the underlying deck texture.
    const equipment = (x: number, z: number, height: number, halfWheelbase: number, width: number) => {
      const dx = Math.sin(angle) * height * SHADOW_REACH;
      const dz = Math.cos(angle) * height * SHADOW_REACH;
      g.beginPath();
      g.moveTo(x + dx, z + dz - halfWheelbase);
      g.lineTo(x + dx, z + dz + halfWheelbase);
      g.strokeStyle = "rgba(78,87,97,0.22)";
      g.lineWidth = width + 0.65;
      g.stroke();
      g.strokeStyle = "rgba(78,87,97,0.34)";
      g.lineWidth = width;
      g.stroke();
    };
    for (const [x, z] of tractors) equipment(x, z, 0.73, 1.12, 1.65);
    for (const [x, z] of carts) equipment(x, z, 0.48, 0.42, 0.68);
    texture.update(true);
  };
}
