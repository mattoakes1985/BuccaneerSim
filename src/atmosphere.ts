import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { Material } from "@babylonjs/core/Materials/material";
import type { UniformBuffer } from "@babylonjs/core/Materials/uniformBuffer";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { Scene } from "@babylonjs/core/scene";
import { RawTexture3D } from "@babylonjs/core/Materials/Textures/rawTexture3D";
import { Constants } from "@babylonjs/core/Engines/constants";
import { buildCloudField, cloudWidth, cloudLayers, conditions, layerDepth } from "./cloudField";
import { CLOUD_SPAN, WIND, HORIZON_COLOUR, landscapeTexel } from "./airLight";
import { defaultSea, defaultWeather, type Weather } from "./missions";
import { SUN_TOWARD } from "./sun";

export function createAtmosphere(scene: Scene, weather: Weather = defaultWeather) {
  const size = 512;
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    data.set(landscapeTexel(i / size, j / size), (j * size + i) * 4);
  }
  const texture = RawTexture.CreateRGBATexture(data, size, size, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
  texture.wrapU = texture.wrapV = Texture.WRAP_ADDRESSMODE;
  texture.anisotropicFilteringLevel = 4;
  const field = buildCloudField((u,v) => data[4 * (Math.floor(v*size)*size + Math.floor(u*size))] / 255);
  const volume = new RawTexture3D(field, cloudWidth, cloudWidth, cloudLayers, Constants.TEXTUREFORMAT_RGBA,
    scene, false, false, Texture.BILINEAR_SAMPLINGMODE);
  volume.wrapU = volume.wrapV = Texture.WRAP_ADDRESSMODE;
  volume.wrapR = Texture.CLAMP_ADDRESSMODE;
  const air = { texture, volume, seconds: 0, sea: defaultSea, weather, density };
  function density(x: number, z: number): number {
    const cell = (v: number) => Math.floor((v / CLOUD_SPAN - Math.floor(v / CLOUD_SPAN)) * size);
    const cover = data[(cell(z) * size + cell(x)) * 4] / 255;
    return air.weather === "clear" ? 0 : air.weather === "mist" ? Math.min(1, cover + .3) : cover;
  }
  return air;
}
export type Atmosphere = ReturnType<typeof createAtmosphere>;
type Surface = "sky" | "ground" | "water" | "pbr" | "ocean" | "scenery";

// Airfields, ships and parked aircraft must disappear with the surrounding
// terrain. Apply this before the cockpit and instruments are added to the scene.
export function shadeScenery(materials: Material[], air: Atmosphere) {
  for (const material of materials) {
    if (!material.fogEnabled) continue;
    if (material instanceof StandardMaterial) new AerialPerspective(material, air, "scenery");
    if (material instanceof PBRMaterial) new AerialPerspective(material, air, "pbr");
  }
}

// Integrate in the existing surface passes to leave the cockpit and HUD clear.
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
  getSamplers(names: string[]) { names.push("weatherMap", "cloudVolume"); }
  getUniforms(language: ShaderLanguage) {
    return {
      ubo: [{ name: "windOffset", size: 2, type: "vec2" }, { name: "weatherBand", size: 4, type: "vec4" }],
      fragment: language === ShaderLanguage.GLSL ? "uniform vec2 windOffset; uniform vec4 weatherBand;" : "",
    };
  }
  bindForSubMesh(ubo: UniformBuffer) {
    ubo.updateFloat2("windOffset", WIND[0] * this.air.seconds, WIND[1] * this.air.seconds);
    const preset = conditions[this.air.weather];
    ubo.updateFloat4("weatherBand", preset.base, layerDepth, preset.cover, preset.mist);
    ubo.setTexture("weatherMap", this.air.texture);
    ubo.setTexture("cloudVolume", this.air.volume);
  }

  getCustomCode(stage: string, language: ShaderLanguage) {
    if (stage !== "fragment") return null;
    const gpu = language === ShaderLanguage.WGSL;
    const sky = this.surface === "sky", linear = this.surface === "pbr" || this.surface === "water" || this.surface === "ocean";
    const color = linear ? "finalColor" : "color";
    const sample = (uv: string) => gpu ? `textureSample(weatherMap, weatherMapSampler, ${uv})` : `texture2D(weatherMap, ${uv})`;
    const volume = (p: string) => gpu ? `textureSampleLevel(cloudVolume, cloudVolumeSampler, ${p}, 0.0)` : `textureLod(cloudVolume, ${p}, 0.0)`;
    const light = (uv: string) => `dot(${volume("vec3(" + uv + ",0.0)")}.ga, bankChoice)`;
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
      vec4 band = ${gpu ? "uniforms." : ""}weatherBand;
      vec2 bankChoice = vec2(1.0 - step(1.5,band.z), step(1.5,band.z));
      float covered = step(0.5,band.z);
      float ceiling = band.x;
      float spanMetres = ${CLOUD_SPAN}.0;
      vec2 projectedSun = towardSun.xz / towardSun.y;
      vec2 originUV = (eyeMetres.xz - windMetres + projectedSun * (ceiling - eyeMetres.y)) / spanMetres;
      float depthMetres = min(pathLength, min(9500.0, max(0.0, ceiling - eyeMetres.y) / max(0.01, rayDir.y)));
      vec2 segmentUV = (rayDir.xz - rayDir.y * projectedSun) * (depthMetres / spanMetres);
    `;
    // Five samples of sunlight admitted by gaps in the same layer that shades
    // the ground. Stop at the visible surface. Narrow shafts near the low sun.
    const samples = [.08,.26,.46,.68,.91].map(t =>
      `(1.0 - ${light("originUV + segmentUV * " + t)}) * covered`).join(" + ");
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
      float disc = smoothstep(0.99995,0.999995,mu) + 0.57 * pow(mu,3500.0) + 0.135 * pow(mu,125.0);
      vec3 backdrop = clearSky + shafts + vec3(1.0,0.83,0.56) * disc;
    `;
    // Clip the ray to the cloud layer and the visible surface. Shorter steps
    // near the eye retain detail when entering cloud. Jitter breaks up bands
    // at grazing angles without varying between paused frames.
    const march = `
      float verticalRay = (step(0.0, rayDir.y) * 2.0 - 1.0) * max(0.00001,abs(rayDir.y));
      float baseT = (band.x - eyeMetres.y) / verticalRay;
      float topT = (band.x + band.y - eyeMetres.y) / verticalRay;
      float enterT = max(0.0,min(baseT, topT));
      float exitT = min(min(pathLength, 21500.0),max(baseT, topT));
      ${gpu ? "var" : "vec3"} cloudLight = vec3(0.0);
      ${gpu ? "var" : "float"} through = 1.0;
      if (exitT > enterT && covered > 0.0) {
        float span = exitT - enterT;
        float count = clamp(ceil(span / 86.0), 8.0, ${gpu ? "48.0" : "30.0"});
        vec2 pixel = ${gpu ? "fragmentInputs.position.xy" : "gl_FragCoord.xy"};
        float jitter = 0.22 + 0.56 * fract(52.982 * fract(dot(pixel, vec2(0.06711,0.00584))));
        for (${gpu ? "var" : "float"} iCloud = 0.0; iCloud < count; iCloud += 1.0) {
          float f = (iCloud + jitter) / count;
          float dist = enterT + span * f * (0.22 + 0.78 * f);
          float ds = span / count * (0.22 + 1.56 * f);
          vec3 pos = eyeMetres + rayDir * dist;
          float h = (pos.y - band.x) / band.y;
          vec2 bankUV = (pos.xz - windMetres) / spanMetres;
          vec4 cloudCell = ${volume("vec3(bankUV,h)")};
          float body = dot(cloudCell.rb, bankChoice);
          if (body > 0.005) {
            vec2 detailUV = bankUV * 21.0 + vec2(h * 0.62, h * 1.09);
            float ruffle = ${gpu ? "textureSampleLevel(weatherMap,weatherMapSampler,detailUV,1.0)" : "textureLod(weatherMap,detailUV,1.0)"}.r;
            float density = max(0.0, body - 0.29 * ruffle * (1.0-body));
            float extinction = 1.0 - exp(-ds * 0.009 * density);
            float beam = dot(cloudCell.ga, bankChoice);
            float phaseGlow = 0.12 * forwardGlow + 0.19 * pow(mu, 64.0);
            vec3 ambient = mix(vec3(0.42,0.50,0.60),vec3(0.75,0.79,0.86),h);
            vec3 sunlit = ambient + vec3(1.0,0.88,0.69) * beam * (0.32 + phaseGlow + 0.09 * ruffle);
            vec3 aerial = mix(sunlit,horizon,1.0-exp(-dist*0.000077));
            float opacity = extinction * (1.0 - smoothstep(12500.0,21500.0,dist));
            cloudLight += through * opacity * aerial;
            through *= 1.0 - opacity;
            if (through < 0.015) { break; }
          }
        }
      }
      vec3 behindMist = cloudLight + through * backdrop;
      float fogPath = min(pathLength, 12500.0);
      vec3 halfWay = eyeMetres + rayDir * fogPath * 0.5;
      vec2 mistUV = (halfWay.xz - windMetres) / 6400.0;
      vec2 spread = rayDir.xz * fogPath / 19200.0;
      float lowAir = exp(-max(0.0,halfWay.y) / 430.0);
      float pool = (${sample("mistUV")}.r + ${sample("mistUV-spread")}.r + ${sample("mistUV+spread")}.r) / 3.0;
      float valleyMist = 1.0 - exp(-band.w * lowAir * fogPath * (0.000075 + pool * 0.00026));
      vec3 aerialResult = mix(behindMist,horizon,valleyMist);
      ${color} = vec4(${linear ? "toLinearSpace(aerialResult)" : "aerialResult"},${color}.a);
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
      vec2 shadowUV = (worldMetres.xz - windMetres + projectedSun * max(0.0, ceiling - worldMetres.y)) / spanMetres;
      float level = clamp((worldMetres.y-ceiling)/band.y, 0.0, 1.0);
      float shade = (1.0 - dot(${volume("vec3(shadowUV,level)")}.ga, bankChoice)) * covered * (1.0 - smoothstep(0.0,18000.0,pathLength));
      vec3 surfaceLight = ${linear ? "toGammaSpace(finalColor.rgb)" : "color.rgb"} * (vec3(1.0) - vec3(0.24,0.205,0.15) * shade);
      ${foam}
      vec3 backdrop = mix(${foam ? "oceanLight" : "surfaceLight"},inLight,scatter) + shafts;
    `;
    const code: Record<string,string> = {
      CUSTOM_FRAGMENT_DEFINITIONS: gpu ? "var weatherMapSampler: sampler;\nvar weatherMap: texture_2d<f32>;\nvar cloudVolumeSampler: sampler;\nvar cloudVolume: texture_3d<f32>;" : "uniform sampler2D weatherMap; uniform highp sampler3D cloudVolume;",
      [linear ? "CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR" : "CUSTOM_FRAGMENT_BEFORE_FOG"]: shader(common + shafts + (sky ? dome : air) + march),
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
