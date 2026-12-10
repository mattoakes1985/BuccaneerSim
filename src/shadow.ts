import type { Scene } from "@babylonjs/core/scene";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { OUTLINE, shadowAlpha, triangulate } from "./shadowShape";

/**
 * The aircraft's shadow, cast along the sun onto the terrain: the main height cue at low level.
 * A flat planform projected per vertex, so it drapes over slopes; far cheaper than a shadow map on a phone.
 */
export function createAircraftShadow(scene: Scene, ground: (x: number, z: number) => number, sunDirection: Vector3): (aircraft: TransformNode) => void {
  const sun = sunDirection.normalizeToNew();
  const outline = OUTLINE.map(([x, z]) => new Vector3(x, 0, z));
  const indices = triangulate(OUTLINE);
  const mesh = new Mesh("aircraft-shadow", scene);
  const data = new VertexData();
  const positions = new Float32Array(outline.length * 3);
  data.positions = positions;
  data.indices = indices;
  data.applyToMesh(mesh, true);
  mesh.isPickable = false;
  mesh.alwaysSelectAsActiveMesh = true;
  const material = new StandardMaterial("aircraft-shadow-material", scene);
  material.disableLighting = true;
  material.diffuseColor = Color3.Black();
  material.emissiveColor = new Color3(0.02, 0.03, 0.03);
  material.specularColor = Color3.Black();
  material.backFaceCulling = false;
  material.zOffset = -4;
  mesh.material = material;
  const world = new Vector3();

  return (aircraft) => {
    const matrix = aircraft.computeWorldMatrix(true);
    let total = 0;
    outline.forEach((local, i) => {
      Vector3.TransformCoordinatesToRef(local, matrix, world);
      // March along the sun ray until it meets the ground under the moving footprint.
      let t = 0;
      for (let step = 0; step < 4; step += 1) {
        const x = world.x + sun.x * t, z = world.z + sun.z * t;
        t = Math.max(0, (world.y - ground(x, z) - 0.4) / -sun.y);
      }
      total += t;
      positions[i * 3] = world.x + sun.x * t;
      positions[i * 3 + 1] = world.y + sun.y * t;
      positions[i * 3 + 2] = world.z + sun.z * t;
    });
    mesh.updateVerticesData("position", positions, false, false);
    mesh.refreshBoundingInfo();
    material.alpha = shadowAlpha(total / outline.length * -sun.y);
    mesh.setEnabled(material.alpha > 0.01);
  };
}
