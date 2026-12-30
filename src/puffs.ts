import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import type { Scene } from "@babylonjs/core/scene";
// A batch of soft, camera-facing particles. Created only for nearby spray
// or a burning ship. Callers supply time so pausing holds a stable pattern.
export function createPuffs(scene: Scene, name: string, count: number) {
  const mesh = new Mesh(name, scene);
  const texture = new DynamicTexture(name, 128, scene, true);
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
  const mat = new StandardMaterial(name, scene);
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
  let index = 0;
  function begin(east: number, north: number) {
    mesh.position.set(east, 0, north);
    const m = scene.activeCamera!.getViewMatrix().m;
    index = 0;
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
    return puff;
  }
  /** A long thin puff between two points given like a puff's centre, turned to face a camera `eye` metres up at the origin. */
  function streak(from: number[], to: number[], eye: number, width: number, red: number, green: number, blue: number, alpha: number) {
    const [dx, dy, dz] = to.map((v, i) => v - from[i]), [cx, cy, cz] = [to[0], to[1] - eye, to[2]];
    const side = [dy * cz - dz * cy, dz * cx - dx * cz, dx * cy - dy * cx], k = width / (Math.hypot(...side) || 1);
    for (let i = 0; i < 4; i++, index++) {
      const end = up[i] < 0 ? from : to;
      for (let axis = 0; axis < 3; axis++) positions[index * 3 + axis] = end[axis] + right[i] * side[axis] * k;
      colors.set([red, green, blue, alpha], index * 4);
    }
  }
  function end() {
    mesh.updateVerticesData("position", positions, true);
    mesh.updateVerticesData("color", colors);
  }
  return { mesh, begin, streak, end };
}
