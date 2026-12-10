import type { Scene } from "@babylonjs/core/scene";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";

// Buccaneer S.2 planform in the aircraft's local frame: [lateral, forward] metres (forward is local -z).
// Approximate outline from the published three-view: 13.4 m span, 19.3 m length, T-tail 4.3 m span.
const HALF: ReadonlyArray<readonly [number, number]> = [
  [0, 9.0], [0.55, 7.6], [0.85, 5.2], [1.05, 2.6], // nose and fuselage side to the wing root
  [6.7, -0.9], [6.7, -2.5], [1.05, -3.3],          // wing: tip leading and trailing edge, root trailing edge
  [0.75, -6.6], [2.15, -8.4], [2.15, -9.4], [0, -10.1], // rear fuselage and tailplane
];
// Triangles over HALF indices, mirrored for the other side.
const TRIANGLES = [[0, 1, 10], [1, 2, 10], [2, 3, 10], [3, 6, 10], [6, 7, 10], [3, 4, 5], [3, 5, 6], [7, 8, 9], [7, 9, 10]];
export const SHADOW_FADE_METRES = 900;

/** Opacity of the shadow for a sun-ray distance from aircraft to ground. */
export function shadowAlpha(distanceMetres: number): number {
  return 0.55 * Math.max(0, Math.min(1, 1 - distanceMetres / SHADOW_FADE_METRES));
}

/**
 * The aircraft's shadow, cast along the sun onto the terrain: the main height cue at low level.
 * A flat planform projected per vertex, so it drapes over slopes; far cheaper than a shadow map on a phone.
 */
export function createAircraftShadow(scene: Scene, ground: (x: number, z: number) => number, sunDirection: Vector3): (aircraft: TransformNode) => void {
  const sun = sunDirection.normalizeToNew();
  const outline = [...HALF.map(([s, f]) => new Vector3(s, 0, -f)), ...HALF.map(([s, f]) => new Vector3(-s, 0, -f))];
  const n = HALF.length;
  const indices = [...TRIANGLES.flat(), ...TRIANGLES.flatMap(([a, b, c]) => [a + n, c + n, b + n])];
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
    material.alpha = shadowAlpha(total / outline.length);
    mesh.setEnabled(material.alpha > 0.01);
  };
}
