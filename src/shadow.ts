import type { Scene } from "@babylonjs/core/scene";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { OUTLINE, shadowAlpha } from "./shadowShape";

const PAD = 2;
const PIXELS_PER_METRE = 6;

/**
 * The aircraft's shadow: a soft, blurred silhouette on a quad, cast along the sun onto a plane fitted to the ground
 * where the shadow falls. The hit point and plane are smoothed over time, so the shadow glides over the terrain
 * instead of jittering, and a plane cannot be torn by small bumps the way a per-vertex drape was.
 */
export function createAircraftShadow(scene: Scene, ground: (x: number, z: number) => number, sunDirection: Vector3): (aircraft: TransformNode) => void {
  const sun = sunDirection.normalizeToNew();
  const xs = OUTLINE.map(p => p[0]), zs = OUTLINE.map(p => p[1]);
  const minX = Math.min(...xs) - PAD, maxX = Math.max(...xs) + PAD, minZ = Math.min(...zs) - PAD, maxZ = Math.max(...zs) + PAD;
  // Low resolution and blurred: a shadow cast by a low sun is soft-edged.
  const width = Math.round((maxX - minX) * PIXELS_PER_METRE), height = Math.round((maxZ - minZ) * PIXELS_PER_METRE);
  const texture = new DynamicTexture("aircraft-shadow-texture", { width, height }, scene, true);
  const ctx = texture.getContext() as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, width, height);
  // Blur by drawing the silhouette far off the canvas and keeping only its blurred canvas shadow.
  ctx.shadowColor = "rgba(0,0,0,1)";
  ctx.shadowBlur = 3;
  ctx.shadowOffsetX = width * 2;
  ctx.fillStyle = "#000";
  ctx.beginPath();
  OUTLINE.forEach(([x, z], i) => {
    const u = (x - minX) * PIXELS_PER_METRE - width * 2, v = (maxZ - z) * PIXELS_PER_METRE;
    if (i === 0) ctx.moveTo(u, v); else ctx.lineTo(u, v);
  });
  ctx.closePath();
  ctx.fill();
  texture.update(false);
  texture.hasAlpha = true;

  const mesh = new Mesh("aircraft-shadow", scene);
  const corners = [new Vector3(minX, 0, minZ), new Vector3(maxX, 0, minZ), new Vector3(maxX, 0, maxZ), new Vector3(minX, 0, maxZ)];
  const positions = new Float32Array(12);
  const data = new VertexData();
  data.positions = positions;
  data.uvs = [0, 0, 1, 0, 1, 1, 0, 1];
  data.indices = [0, 1, 2, 0, 2, 3];
  data.applyToMesh(mesh, true);
  mesh.isPickable = false;
  mesh.alwaysSelectAsActiveMesh = true;
  const material = new StandardMaterial("aircraft-shadow-material", scene);
  material.disableLighting = true;
  material.diffuseColor = Color3.Black();
  material.emissiveColor = new Color3(0.02, 0.03, 0.03);
  material.specularColor = Color3.Black();
  material.opacityTexture = texture;
  material.backFaceCulling = false;
  material.zOffset = -6;
  mesh.material = material;

  const world = new Vector3();
  let planeY = Number.NaN, slopeX = 0, slopeZ = 0;
  let last = performance.now();
  return (aircraft) => {
    const now = performance.now();
    const blend = Math.min(1, (now - last) / 1000 * 6);
    last = now;
    const matrix = aircraft.computeWorldMatrix(true);
    const origin = matrix.getTranslation();
    // Walk down the sun ray from the aircraft until it passes below the ground, then narrow the crossing.
    let near = 0, far = 0, step = 5;
    const below = (t: number): boolean => origin.y + sun.y * t <= ground(origin.x + sun.x * t, origin.z + sun.z * t);
    while (far < 4_000 && !below(far)) { near = far; far += step; step *= 1.3; }
    for (let k = 0; k < 12; k += 1) { const mid = (near + far) / 2; if (below(mid)) far = mid; else near = mid; }
    const hx = origin.x + sun.x * far, hz = origin.z + sun.z * far;
    // Plane through the hit point, sloped like the ground over the shadow's size, smoothed so it does not jump.
    const e = 8;
    const gy = ground(hx, hz);
    const sx = (ground(hx + e, hz) - ground(hx - e, hz)) / (2 * e), sz = (ground(hx, hz + e) - ground(hx, hz - e)) / (2 * e);
    if (Number.isNaN(planeY) || Math.abs(gy - planeY) > 40) { planeY = gy; slopeX = sx; slopeZ = sz; }
    planeY += (gy - planeY) * blend; slopeX += (sx - slopeX) * blend; slopeZ += (sz - slopeZ) * blend;
    // y = planeY + slopeX (x - hx) + slopeZ (z - hz), lifted a little to sit on the grass.
    corners.forEach((local, i) => {
      Vector3.TransformCoordinatesToRef(local, matrix, world);
      const above = world.y - (planeY + 0.6 + slopeX * (world.x - hx) + slopeZ * (world.z - hz));
      const t = above / Math.max(0.05, -sun.y + slopeX * sun.x + slopeZ * sun.z);
      positions[i * 3] = world.x + sun.x * t;
      positions[i * 3 + 1] = world.y + sun.y * t;
      positions[i * 3 + 2] = world.z + sun.z * t;
    });
    mesh.updateVerticesData("position", positions, false, false);
    mesh.refreshBoundingInfo();
    material.alpha = shadowAlpha(origin.y - gy);
    mesh.setEnabled(material.alpha > 0.01);
  };
}
