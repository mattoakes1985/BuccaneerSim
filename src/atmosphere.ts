import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import type { Material } from "@babylonjs/core/Materials/material";
import type { UniformBuffer } from "@babylonjs/core/Materials/uniformBuffer";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { Scene } from "@babylonjs/core/scene";
import { CLOUD_HEIGHT, CLOUD_SPAN, WIND, HORIZON_COLOUR, landscapeTexel } from "./airLight";
import { defaultSea } from "./missions";
import { SUN_TOWARD } from "./sun";

export function createAtmosphere(scene: Scene) {
  const size = 512;
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    data.set(landscapeTexel(i / size, j / size), (j * size + i) * 4);
  }
  const texture = RawTexture.CreateRGBATexture(data, size, size, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
  texture.wrapU = texture.wrapV = Texture.WRAP_ADDRESSMODE;
  texture.anisotropicFilteringLevel = 4;
  const density = (x: number, z: number) => {
    const cell = (v: number) => Math.floor((v / CLOUD_SPAN - Math.floor(v / CLOUD_SPAN)) * size);
    return data[(cell(z) * size + cell(x)) * 4] / 255;
  };
  return { texture, density, seconds: 0, sea: defaultSea };
}
export type Atmosphere = ReturnType<typeof createAtmosphere>;
type Surface = "sky" | "ground" | "water" | "ocean" | "scenery";

// Use the existing opaque passes so the cockpit, HUD and exterior never get
// a fullscreen veil. One extra sampler irrespective of terrain chunk count.
export class AerialPerspective extends MaterialPluginBase {
  private air: Atmosphere;
  private surface: Surface;

  constructor(material: Material, air: Atmosphere, surface: Surface) {
    super(material, "AerialPerspective", 220, {}, false);
    this.air = air;
    this.surface = surface;
    material.fogEnabled = false;
    // Registration queries the injection points immediately, after surface is known.
    this._pluginManager._addPlugin(this);
    this._enable(true);
  }

  getClassName() { return "AerialPerspective"; }
  isCompatible() { return true; }
  getSamplers(names: string[]) { names.push("weatherMap"); }
  getUniforms(language: ShaderLanguage) {
    return {
      ubo: [{ name: "windOffset", size: 2, type: "vec2" }],
      fragment: language === ShaderLanguage.GLSL ? "uniform vec2 windOffset;" : "",
    };
  }
  bindForSubMesh(ubo: UniformBuffer) {
    ubo.updateFloat2("windOffset", WIND[0] * this.air.seconds, WIND[1] * this.air.seconds);
    ubo.setTexture("weatherMap", this.air.texture);
  }

  getCustomCode(stage: string, language: ShaderLanguage) {
    if (stage !== "fragment") return null;
    const gpu = language === ShaderLanguage.WGSL;
    const sky = this.surface === "sky", water = this.surface === "water" || this.surface === "ocean";
    const color = water ? "finalColor" : "color";
    const sample = (uv: string) => gpu ? `textureSample(weatherMap, weatherMapSampler, ${uv})` : `texture2D(weatherMap, ${uv})`;
    const cloud = (uv: string) => gpu ? `textureSampleLevel(weatherMap, weatherMapSampler, ${uv}, 1.0).r` : `textureLod(weatherMap, ${uv}, 1.0).r`;
    // Both backends share the equations. Only immutable local declarations,
    // constructors, built-in inputs and texture sampling differ.
    const shader = (source: string) => gpu ? source
      .replace(/\b(?:float|vec[234]) (\w+) =/g, "let $1 =")
      .replace(/\b(toGammaSpace|toLinearSpace)\(/g, "$1Vec3(")
      .replace(/\b(vec[234])\(/g, "$1f(") : source;

    const common = `
      vec3 eyeMetres = ${gpu ? "scene." : ""}vEyePosition.xyz;
      vec3 worldMetres = ${gpu ? "fragmentInputs." : ""}vPositionW;
      vec3 sightLine = worldMetres - eyeMetres;
      float pathLength = max(length(sightLine), 0.01);
      vec3 rayDir = sightLine / pathLength;
      vec3 towardSun = vec3(${SUN_TOWARD.join(",")});
      float mu = max(0.0, dot(rayDir, towardSun));
      float forwardGlow = pow(mu, 12.0);
      vec3 horizon = vec3(${HORIZON_COLOUR.join(",")}) + vec3(0.21,0.095,0.0) * forwardGlow;
      vec2 windMetres = ${gpu ? "uniforms." : ""}windOffset;
      float ceiling = ${CLOUD_HEIGHT}.0;
      float spanMetres = ${CLOUD_SPAN}.0;
      vec2 projectedSun = towardSun.xz / towardSun.y;
      vec2 originUV = (eyeMetres.xz - windMetres + projectedSun * (ceiling - eyeMetres.y)) / spanMetres;
      float depthMetres = min(pathLength, min(9500.0, max(0.0, ceiling - eyeMetres.y) / max(0.01, rayDir.y)));
      vec2 segmentUV = (rayDir.xz - rayDir.y * projectedSun) * (depthMetres / spanMetres);
    `;
    // Five samples of sunlight admitted by gaps in the same layer that shades
    // the ground. Stop at the visible surface. Narrow shafts near the low sun.
    const samples = [.08,.26,.46,.68,.91].map(t =>
      `smoothstep(0.40,0.68,${cloud("originUV + segmentUV * " + t)})`).join(" + ");
    const shafts = `
      ${gpu ? "var" : "vec3"} shafts = vec3(0.0);
      if (mu > 0.65) {
        float openSky = 1.0 - 0.2 * (${samples});
        shafts = vec3(1.0,0.78,0.46) * (0.235 * forwardGlow * openSky * openSky * (1.0 - exp(-depthMetres * 0.00036)));
      }
    `;
    const dome = `
      float upness = max(rayDir.y, 0.0);
      vec3 clearSky = mix(horizon,vec3(0.17,0.36,0.61),sqrt(upness));
      vec2 cloudUV = (eyeMetres.xz - windMetres + rayDir.xz * (max(280.0, ceiling - eyeMetres.y) / max(0.025, upness))) / spanMetres;
      float body = ${sample("cloudUV")}.r + 0.13 * (${sample("cloudUV * 6.2")}.r - 0.5);
      float rim = ${sample("cloudUV + towardSun.xz * 0.009")}.r;
      float veil = smoothstep(0.38,0.67,body) * smoothstep(0.02,0.19,upness) * smoothstep(0.0,380.0,ceiling - eyeMetres.y);
      vec3 silver = mix(vec3(0.99,0.975,0.94),vec3(0.51,0.59,0.69),smoothstep(0.42,0.92,body * 0.55 + rim * 0.45));
      float disc = smoothstep(0.99995,0.999995,mu) + 0.57 * pow(mu,3500.0) + 0.135 * pow(mu,125.0);
      vec3 skyLight = mix(clearSky,silver + vec3(0.22,0.12,0.04) * forwardGlow,veil);
      color = vec4(skyLight + shafts + vec3(1.0,0.83,0.56) * disc * (1.0 - veil * 0.85),color.a);
    `;
    // Broken patches on high crests. Both noise scales use the existing
    // mipmapped weather tile so the white flecks merge away at grazing angles.
    const foam = this.surface === "ocean" ? `
      vec2 foamPoint = worldMetres.xz - windMetres * 0.29;
      vec4 streak = ${sample("foamPoint / vec2(83.0,167.0)")};
      vec4 spindrift = ${sample("(foamPoint + windMetres * 0.16) / 48.0")};
      float broken = (streak.a - 0.5) * 0.75 + (spindrift.g - 0.5) * 0.56 + (streak.r - 0.5) * 0.45;
      float lace = smoothstep(0.42,0.85,streak.g + spindrift.a * 0.50 - 0.24);
      float crest = smoothstep(0.73,1.16,worldMetres.y + broken);
      float froth = crest * (0.14 + 0.86 * lace) * (1.0 - smoothstep(260.0,920.0,pathLength));
      float peak = max(surfaceLight.r, max(surfaceLight.g, surfaceLight.b));
      float excess = max(0.0,peak - 0.64);
      float rolloff = (min(peak,0.64) + 0.46 * (1.0 - exp(-excess / 0.46))) / max(peak,0.001);
      vec3 deep = surfaceLight * rolloff * (0.91 + 0.14 * clamp(worldMetres.y,-1.0,1.0)) + vec3(0.0,0.026,0.024);
      vec3 oceanLight = mix(deep,vec3(0.80,0.89,0.89) * (1.0 - shade * 0.24),froth);
    ` : "";
    // A two-scale-height approximation. More aerosol at sea level, stronger
    // blue scattering through distant air. Retain nearby contrast on final.
    const air = `
      float heightMean = max(0.0, (eyeMetres.y + worldMetres.y) * 0.5);
      float aerosol = exp(-heightMean / 1250.0);
      float molecule = exp(-heightMean / 8000.0);
      vec3 rayleigh = vec3(0.000009,0.000020,0.000042) * molecule;
      float mist = 0.000036 * aerosol + 0.00000000065 * pathLength;
      vec3 opticalDepth = (vec3(mist) + rayleigh) * pathLength;
      vec3 scatter = vec3(1.0) - exp(-opticalDepth);
      vec3 inLight = mix(vec3(0.53,0.62,0.73) + vec3(0.38,0.20,0.055) * forwardGlow,horizon,scatter.g);
      vec2 shadowUV = originUV + (sightLine.xz - sightLine.y * projectedSun) / spanMetres;
      float shade = smoothstep(0.42,0.79,${cloud("shadowUV")}) * (1.0 - smoothstep(0.0,18000.0,pathLength));
      vec3 surfaceLight = ${water ? "toGammaSpace(finalColor.rgb)" : "color.rgb"} * (vec3(1.0) - vec3(0.24,0.205,0.15) * shade);
      ${foam}
      vec3 composite = mix(${foam ? "oceanLight" : "surfaceLight"},inLight,scatter) + shafts;
      ${color} = vec4(${water ? "toLinearSpace(composite)" : "composite"},${color}.a);
    `;
    const code: Record<string,string> = {
      CUSTOM_FRAGMENT_DEFINITIONS: gpu ? "var weatherMapSampler: sampler;\nvar weatherMap: texture_2d<f32>;" : "uniform sampler2D weatherMap;",
      [water ? "CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR" : "CUSTOM_FRAGMENT_BEFORE_FOG"]: shader(common + shafts + (sky ? dome : air)),
    };
    if (this.surface === "ground") code.CUSTOM_FRAGMENT_UPDATE_DIFFUSE = shader(`
      vec3 groundPoint = ${gpu ? "fragmentInputs." : ""}vPositionW;
      vec3 fine = ${sample("groundPoint.xz / 114.0")}.gba - vec3(0.5);
      vec3 coarse = ${sample("vec2(groundPoint.z + groundPoint.x * 0.41,groundPoint.x - groundPoint.z * 0.41) / 307.0")}.gba - vec3(0.5);
      float crag = smoothstep(0.045,0.19,1.0 - abs(normalW.y) + coarse.b * 0.09);
      float moor = smoothstep(90.0,360.0,groundPoint.y + coarse.r * 120.0);
      float tufts = mix(fine.r * 0.51 + coarse.r * 0.23, fine.b * 0.52 + coarse.b * 0.51,moor);
      float relief = mix(tufts, fine.g * 0.62 + coarse.g * 0.56, crag);
      float nearWeight = 1.0 - smoothstep(550.0,2800.0,length(groundPoint - ${gpu ? "scene." : ""}vEyePosition.xyz));
      vec3 stone = mix(baseColor.rgb,vec3(dot(baseColor.rgb,vec3(0.36,0.46,0.18))),0.67 * crag * nearWeight);
      baseColor = vec4(stone * (1.0 + relief * nearWeight),baseColor.a);
    `);
    return code;
  }
}
