import { Color3 } from "@babylonjs/core/Maths/math.color.js";
import { Vector3 } from "@babylonjs/core/Maths/math.vector.js";
import { Mesh } from "@babylonjs/core/Meshes/mesh.js";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData.js";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial.js";
import type { Camera } from "@babylonjs/core/Cameras/camera.js";
import { flightPresentation, type FlightState, SIMULATION_STEP_SECONDS } from "./simulation.ts";
import { condensation, WIND } from "./airLight.ts";
import type { Atmosphere } from "./atmosphere";

// Trailing corners measured on the mounted exterior. Two short ribbons stay
// behind in world space as the aircraft rolls, sampled on the fixed clock.
const BUCCANEER_TIPS = [new Vector3(-7.10,-.27,-4.62), new Vector3(6.54,-.27,-5.11)];
const samples = 52;
const across = [-1,-.38,0,.38,1];
const profile = [0, .5, 1, .5, 0];
const lanes = across.length;

export function createWingVapour(camera: Camera, air: Pick<Atmosphere, "density">, tips: readonly Vector3[] = BUCCANEER_TIPS) {
  const scene = camera.getScene();
  const mesh = new Mesh("wingtip-vortices", scene);
  const mat = new StandardMaterial("condensation", scene);
  mat.disableLighting = true;
  mat.emissiveColor = new Color3(.94,.96,.98);
  mat.backFaceCulling = false;
  mesh.material = mat;
  mesh.setEnabled(false);
  mesh.hasVertexAlpha = true;
  mesh.isPickable = false;
  mesh.alwaysSelectAsActiveMesh = true;
  scene.getGlowLayerByName("glow")?.addExcludedMesh(mesh);
  const data = new VertexData();
  const count = tips.length * samples * lanes;
  const xyz = new Float32Array(count * 3);
  const rgba = new Float32Array(count * 4).fill(1);
  data.positions = xyz;
  data.colors = rgba;
  data.indices = [];
  for (let i = 0; i < count; i++) {
    if (i % lanes === lanes - 1 || Math.floor(i / lanes) % samples === samples - 1) continue;
    data.indices.push(i, i + lanes, i+1, i+1, i+lanes, i+lanes+1);
  }
  data.applyToMesh(mesh, true);
  const trails = tips.map(() => Array.from({length: samples}, () => Vector3.Zero()));
  const strengths = new Float32Array(samples);
  let head = 0, live = 0;

  function step(state: FlightState, seconds: number) {
    const { x: north, y: east } = state.positionNed;
    // An illustrative local humidity field advected with the clouds.
    const humidity = .77 + .20 * air.density(east - WIND[0]*seconds, north - WIND[1]*seconds);
    const strength = state.onGround ? 0 : condensation(state.loadFactor, state.airspeedKnots, state.heightAboveGroundMeters, humidity);
    if (!live && strength < .01) return;
    const { position, right, up, forward } = flightPresentation(state);
    head = (head + 1) % samples;
    strengths[head] = strength;
    tips.forEach((tip, i) => {
      const point = trails[i][head];
      for (const axis of ["x","y","z"] as const) {
        point[axis] = position[axis] + tip.x * right[axis] + tip.y * up[axis] + tip.z * forward[axis];
      }
      if (!live) for (const p of trails[i]) p.copyFrom(point);
    });
    live = strength >= .01 ? samples : live - 1;
  }

  const axis = Vector3.Zero(), view = Vector3.Zero(), side = Vector3.Zero();
  function draw(exterior: boolean) {
    mesh.setEnabled(exterior && live > 0);
    if (!mesh.isEnabled()) return;
    let index = 0;
    for (const trail of trails) {
      for (let age = 0; age < samples; age++) {
        const i = (head + samples - age) % samples;
        const point = trail[i];
        const t = age / (samples-1);
        const opacity = .52 * strengths[i] * (1-t) ** 2;
        const older = trail[(i + samples - 1) % samples];
        if (age < samples - 1) {
          older.subtractToRef(point, axis);
          camera.position.subtractToRef(point, view);
          Vector3.CrossToRef(axis, view, side);
          side.normalize();
        }
        for (let k = 0; k < lanes; k++, index++) {
          const w = across[k] * (.105 + .43*t);
          xyz[index*3] = point.x + side.x*w;
          xyz[index*3+1] = point.y + side.y*w - age*SIMULATION_STEP_SECONDS*.9;
          xyz[index*3+2] = point.z + side.z*w;
          rgba[index*4+3] = opacity * profile[k];
        }
      }
    }
    mesh.updateVerticesData("position", xyz);
    mesh.updateVerticesData("color", rgba);
  }
  return { step, draw, reset() { strengths.fill(0); live = 0; mesh.setEnabled(false); } };
}
