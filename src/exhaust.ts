import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { PostProcess } from "@babylonjs/core/PostProcesses/postProcess";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";

/** Where the hot gas leaves, in aircraft space, and which way it goes. */
export interface NozzleLayout { port: Vector3; starboard: Vector3; aft: Vector3 }
// Ring centres in aircraft space, measured on the mounted manilov.ap GLB.
// Its centreline is slightly offset and yawed relative to the flight axes.
const BUCCANEER: NozzleLayout = { port: new Vector3(-1.57, -0.41, -4.42), starboard: new Vector3(1.00, -0.41, -4.52), aft: new Vector3(-0.035, 0, -1) };

// Both shaders work in units of screen height. Each endpoint carries its
// perspective scale (screen heights per metre), so the plume widens towards
// a following camera. Only pixels inside the plume need turbulence samples.
ShaderStore.ShadersStore.exhaustPixelShader = `
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform sampler2D turbulence;
uniform vec3 leftStart, leftEnd, rightStart, rightEnd;
uniform vec3 flow;
uniform vec3 tail, leftTip, rightTip;

// Keep the moving brake surfaces out of the screen-space refraction.
// Approximate each tapering half of the cone with a projected capsule.
float clearOfBrake(vec2 p, vec3 tip) {
  vec2 v = tip.xy - tail.xy;
  float t = clamp(dot(p - tail.xy, v) / max(dot(v,v), .000001), 0.0, 1.0);
  float r = mix(.72 * tail.z, .34 * tip.z, t);
  return smoothstep(.95 * r, 1.4 * r, length(p - tail.xy - t * v));
}

vec2 jet(vec2 p, vec3 a, vec3 b, float seed) {
  vec2 axis = b.xy - a.xy;
  float span = max(length(axis), 0.0001);
  vec2 along = axis / span;
  vec2 local = vec2(dot(p - a.xy, along), dot(p - a.xy, vec2(-along.y, along.x)));
  float t = local.x / span;
  if (t <= 0.0 || t >= 1.0) return vec2(0.0);
  float scaleAt = mix(a.z, b.z, t);
  float radius = mix(0.32 * a.z, 1.25 * b.z, t);
  float edge = abs(local.y) / radius;
  if (edge >= 1.0) return vec2(0.0);
  float distanceAlong = t * b.z / scaleAt;
  float fade = smoothstep(0.0, 0.09, distanceAlong) * (1.0 - smoothstep(0.16, 1.0, distanceAlong));
  vec2 uv = local / scaleAt + vec2(seed, 0.0);
  vec2 ripple = texture2D(turbulence, uv * 0.047 - vec2(flow.y, 0.0)).rg
              + texture2D(turbulence, uv * 0.12 - vec2(flow.y * 1.8, flow.y * 0.32)).ba - 1.0;
  return ripple * (scaleAt * fade * (1.0 - smoothstep(0.1, 1.0, edge)));
}

void main() {
  vec2 aspect = vec2(flow.x, 1.0);
  vec2 p = (vUV - 0.5) * aspect;
  vec2 shift = jet(p, leftStart, leftEnd, 0.0) + jet(p, rightStart, rightEnd, 7.0);
  shift *= min(clearOfBrake(p, leftTip), clearOfBrake(p, rightTip));
  gl_FragColor = texture2D(textureSampler, vUV + shift * flow.z / aspect);
}`;

ShaderStore.ShadersStoreWGSL.exhaustPixelShader = `
varying vUV: vec2f;
var textureSamplerSampler: sampler;
var textureSampler: texture_2d<f32>;
var turbulenceSampler: sampler;
var turbulence: texture_2d<f32>;
uniform leftStart: vec3f;
uniform leftEnd: vec3f;
uniform rightStart: vec3f;
uniform rightEnd: vec3f;
uniform flow: vec3f;
uniform tail: vec3f;
uniform leftTip: vec3f;
uniform rightTip: vec3f;

fn clearOfBrake(p: vec2f, tip: vec3f) -> f32 {
  let v = tip.xy - uniforms.tail.xy;
  let t = clamp(dot(p - uniforms.tail.xy, v) / max(dot(v,v), 0.000001), 0.0, 1.0);
  let r = mix(0.72 * uniforms.tail.z, 0.34 * tip.z, t);
  return smoothstep(0.95 * r, 1.4 * r, length(p - uniforms.tail.xy - t * v));
}

fn jet(p: vec2f, a: vec3f, b: vec3f, seed: f32) -> vec2f {
  let axis = b.xy - a.xy;
  let span = max(length(axis), 0.0001);
  let along = axis / span;
  let local = vec2f(dot(p - a.xy, along), dot(p - a.xy, vec2f(-along.y, along.x)));
  let t = local.x / span;
  if (t <= 0.0 || t >= 1.0) { return vec2f(0.0); }
  let scaleAt = mix(a.z, b.z, t);
  let radius = mix(0.32 * a.z, 1.25 * b.z, t);
  let edge = abs(local.y) / radius;
  if (edge >= 1.0) { return vec2f(0.0); }
  let distanceAlong = t * b.z / scaleAt;
  let fade = smoothstep(0.0, 0.09, distanceAlong) * (1.0 - smoothstep(0.16, 1.0, distanceAlong));
  let uv = local / scaleAt + vec2f(seed, 0.0);
  let ripple = textureSampleLevel(turbulence, turbulenceSampler, uv * 0.047 - vec2f(uniforms.flow.y, 0.0), 0.0).rg
             + textureSampleLevel(turbulence, turbulenceSampler, uv * 0.12 - vec2f(uniforms.flow.y * 1.8, uniforms.flow.y * 0.32), 0.0).ba - 1.0;
  return ripple * (scaleAt * fade * (1.0 - smoothstep(0.1, 1.0, edge)));
}

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
  let aspect = vec2f(uniforms.flow.x, 1.0);
  let p = (input.vUV - 0.5) * aspect;
  let shift = jet(p, uniforms.leftStart, uniforms.leftEnd, 0.0) + jet(p, uniforms.rightStart, uniforms.rightEnd, 7.0);
  let mask = min(clearOfBrake(p, uniforms.leftTip), clearOfBrake(p, uniforms.rightTip));
  fragmentOutputs.color = textureSample(textureSampler, textureSamplerSampler, input.vUV + shift * mask * uniforms.flow.z / aspect);
}`;

/** Refract the finished scene without rendering the terrain a second time. */
export function createExhaust(camera: Camera, aircraft: TransformNode, { port, starboard, aft } = BUCCANEER) {
  const scene = camera.getScene();
  const engine = scene.getEngine();
  const data = new Uint8Array(64 * 64 * 4);
  let seed = 123;
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    data[i] = seed >>> 24;
  }
  const noise = RawTexture.CreateRGBATexture(data, 64, 64, scene, false, false, Texture.BILINEAR_SAMPLINGMODE);
  noise.wrapU = noise.wrapV = Texture.WRAP_ADDRESSMODE;
  const haze = new PostProcess("exhaust", "exhaust", {
    engine, samplingMode: Texture.BILINEAR_SAMPLINGMODE,
    shaderLanguage: engine.isWebGPU ? ShaderLanguage.WGSL : ShaderLanguage.GLSL,
    uniforms: ["leftStart", "leftEnd", "rightStart", "rightEnd", "flow", "tail", "leftTip", "rightTip"],
    samplers: ["turbulence"],
  });
  haze.autoClear = false;
  let power = 0, time = 0, visibility = 0, attached = false;
  let slot: number | undefined;
  const hinges = aircraft.getChildTransformNodes();
  const left = hinges.find(node => node.name === "brakeL");
  const right = hinges.find(node => node.name === "brakeR");
  // Tip offsets are in the GLB's reflected local X coordinates.
  const leftTip = new Vector3(-.39, .06, -2.56);
  const rightTip = new Vector3(.39, .06, -2.56);
  haze.onApply = effect => {
    const view = aircraft.getWorldMatrix().multiply(camera.getViewMatrix());
    const focus = 0.5 / Math.tan(camera.fov * 0.5);
    const project = (name: string, point: Vector3, matrix = view) => {
      const p = Vector3.TransformCoordinates(point, matrix);
      const scale = focus / Math.max(camera.minZ, p.z);
      effect.setFloat3(name, p.x * scale, p.y * scale, scale);
    };
    const trail = aft.scale(8 + 6 * power);
    project("leftStart", port);
    project("leftEnd", port.add(trail));
    project("rightStart", starboard);
    project("rightEnd", starboard.add(trail));
    const cameraView = camera.getViewMatrix();
    if (!left || !right) {
      // Nothing hangs in the way, so the masked patch is put far off the screen.
      for (const name of ["tail", "leftTip", "rightTip"]) effect.setFloat3(name, 100, 100, 1);
    } else {
    project("tail", left.getAbsolutePosition().add(right.getAbsolutePosition()).scale(.5), cameraView);
    project("leftTip", leftTip, left.getWorldMatrix().multiply(cameraView));
    project("rightTip", rightTip, right.getWorldMatrix().multiply(cameraView));
    }
    effect.setTexture("turbulence", noise);
    effect.setFloat3("flow", haze.width / haze.height, time * 0.24, visibility * (0.09 + 0.19 * power));
  };
  return (seconds: number, spool: number) => {
    time = seconds;
    power = Math.sqrt(spool);
    // The two projected jets overlap in profile. Reduce their combined
    // strength there, then fade out as the airframe hides them from the front.
    const toCamera = camera.position.subtract(aircraft.position).normalize();
    const rear = -Vector3.Dot(toCamera, aircraft.forward);
    // Seen from ahead the trail lies behind the airframe, so keep most of it and fade only when nearly head-on.
    visibility = Math.min(1, Math.max(0, rear >= 0 ? 0.5 + rear * 1.6 : 0.5 + rear * 0.6));
    const visible = aircraft.isEnabled() && visibility > 0;
    if (attached === visible) return;
    if (visible) slot = camera.attachPostProcess(haze, slot);
    else camera.detachPostProcess(haze);
    attached = visible;
  };
}
