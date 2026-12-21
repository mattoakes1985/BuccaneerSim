import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import type { Scene } from "@babylonjs/core/scene";
import type { PatrolShip } from "./fleet";

// One batch of soft, camera-facing puffs per burning vessel. Use simulation time
// for every particle, including the initial blast, so pause freezes the entire effect.
export function createShipFire(scene: Scene) {
  const mesh = new Mesh("ship-fire", scene);
  const texture = new DynamicTexture("smoke", 128, scene, true);
  const ctx = texture.getContext();
  for (let i = 0; i < 48; i++) {
    const d = 39 * Math.sqrt(i / 48),
      a = i * 2.4;
    const x = 64 + d * Math.cos(a),
      y = 64 + d * Math.sin(a);
    const g = ctx.createRadialGradient(x, y, 0, x, y, 23);
    g.addColorStop(0, "rgba(255,255,255,.62)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  texture.hasAlpha = true;
  texture.update();
  const mat = new StandardMaterial("smoke", scene);
  mat.disableLighting = true;
  mat.emissiveColor = Color3.White();
  mat.diffuseTexture = texture;
  mat.useAlphaFromDiffuseTexture = true;
  mat.backFaceCulling = false;
  mesh.material = mat;
  // The global aircraft glow pass would turn dark vertex colours into white haze.
  scene.getGlowLayerByName("glow")?.addExcludedMesh(mesh);
  mesh.hasVertexAlpha = true;
  mesh.isPickable = false;
  const count = 80;
  const data = new VertexData();
  const positions = new Float32Array(count * 12),
    colors = new Float32Array(count * 16);
  data.positions = positions;
  data.colors = colors;
  data.uvs = [];
  data.indices = [];
  for (let i = 0; i < count; i++) {
    const v = 4 * i;
    data.uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    data.indices.push(v, v + 1, v + 2, v, v + 2, v + 3);
  }
  data.applyToMesh(mesh, true);
  const right = [-1, 1, 1, -1],
    up = [-1, -1, 1, 1];
  return (ship: PatrolShip | undefined, now: number, size: number) => {
    mesh.setEnabled(!!ship && isFinite(ship.hitAt));
    if (!ship || !mesh.isEnabled() || !scene.activeCamera) return;
    const { east, north, heading, northMps, eastMps } = ship.motion;
    mesh.position.set(east, 0, north);
    const m = scene.activeCamera.getViewMatrix().m;
    let index = 0;
    const puff = (
      x: number,
      y: number,
      z: number,
      r: number,
      h: number,
      red: number,
      green: number,
      blue: number,
      alpha: number,
    ) => {
      for (let i = 0; i < 4; i++, index++) {
        const u = right[i] * r,
          v = up[i] * h;
        positions[index * 3] = x + u * m[0] + v * m[1];
        positions[index * 3 + 1] = y + u * m[4] + v * m[5];
        positions[index * 3 + 2] = z + u * m[8] + v * m[9];
        colors[index * 4] = red;
        colors[index * 4 + 1] = green;
        colors[index * 4 + 2] = blue;
        colors[index * 4 + 3] = alpha;
      }
    };
    colors.fill(0);
    for (const second of [false, true]) {
      const elapsed = now - (second ? ship.disabledAt : ship.hitAt);
      if (elapsed < 0) continue;
      const offset = (second ? -16 : 9) * size;
      const ox = Math.sin(heading) * offset,
        oz = Math.cos(heading) * offset;
      const intensity = (second ? 1.25 : 1) * Math.sqrt(size);
      const deck = 5 * size;
      for (let i = 0; i < 24; i++) {
        const age = (elapsed + i * 0.53) % 12.72;
        if (age > elapsed) continue;
        const x = ox + (5 - eastMps) * age + Math.sin(i * 9 + age) * (0.95 * age + 2);
        const z = oz + (1 - northMps) * age + Math.cos(i * 5 + age) * (0.95 * age + 2);
        const r = (9 + age * 2.2 + Math.sin(i * 47) * 4) * intensity;
        const c = 0.11 + 0.018 * age + 0.065 * Math.sin(i * 321);
        puff(x, deck + age * 7.8, z, r, r * 0.86, c * 1.1, c, c * 0.98, (1 - age / 12.72) * 0.93);
      }
      for (let i = 0; i < 13; i++) {
        const age = (elapsed * 1.07 + i * 0.29) % 1;
        const x = ox + Math.cos(i * 9) * 5 * intensity + age * 3,
          z = oz + Math.sin(i * 9) * 5 * intensity;
        const r = (1 - age) * intensity;
        puff(x, deck + age * 15 * intensity, z, 5 * r, 9 * r, 1, 0.16 + 0.58 * r * r, 0.026, Math.min(1, r));
      }
      if (elapsed < 1.2) {
        const r = (7 + elapsed * 22) * intensity;
        puff(ox, deck + elapsed * 11, oz, r, r, 1, 0.47, 0.09, 1 - elapsed / 1.2);
        puff(ox, deck + elapsed * 10, oz, r * 0.65, r * 0.65, 1, 1, 0.78, Math.max(0, 1 - elapsed * 2));
      }
    }
    mesh.updateVerticesData("position", positions, true);
    mesh.updateVerticesData("color", colors);
  };
}
