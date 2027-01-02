import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { Material } from "@babylonjs/core/Materials/material";
import type { UniformBuffer } from "@babylonjs/core/Materials/uniformBuffer";
import { RenderTargetTexture } from "@babylonjs/core/Materials/Textures/renderTargetTexture";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { Scene } from "@babylonjs/core/scene";
import { RawTexture3D } from "@babylonjs/core/Materials/Textures/rawTexture3D";
import { Constants } from "@babylonjs/core/Engines/constants";
import { buildCloudField, cloudWidth, cloudLayers, conditions, layerDepth, cloudAtlas, cloudAtlasSize, cloudStep } from "./cloudField";
import { CLOUD_SPAN, WIND, HORIZON_COLOUR, landscapeTexel } from "./airLight";
import { defaultSea, defaultWeather, type Weather } from "./missions";
import { SUN_TOWARD } from "./sun";
import { derivedWaterFrame, waterFrame } from "./sea";
import { shoreSide } from "./shore";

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
  const engine = scene.getEngine();
  const caps = engine.getCaps();
  const sizeOfAtlas = cloudAtlasSize(engine.getRenderWidth(true), engine.getRenderHeight(true));
  const atlas = new RenderTargetTexture("cloud-paths", sizeOfAtlas, scene, {
    generateDepthBuffer: false, samplingMode: Texture.BILINEAR_SAMPLINGMODE, gammaSpace: false,
    type: caps.textureHalfFloatRender && caps.textureHalfFloatLinearFiltering
      ? Constants.TEXTURETYPE_HALF_FLOAT : Constants.TEXTURETYPE_UNSIGNED_BYTE,
  });
  atlas.wrapU = atlas.wrapV = Texture.CLAMP_ADDRESSMODE;
  // How far the swell may lift the sea near land. Open water until the world fills it in.
  const shoreMap = RawTexture.CreateRTexture(new Uint8Array(shoreSide * shoreSide).fill(255), shoreSide, shoreSide, scene,
    false, false, Texture.BILINEAR_SAMPLINGMODE, Constants.TEXTURETYPE_UNSIGNED_BYTE);
  shoreMap.wrapU = shoreMap.wrapV = Texture.CLAMP_ADDRESSMODE;
  const shore = { map: shoreMap, west: 0, south: 0, span: 1 };
  const air = { texture, volume, atlas, shore, seconds: 0, sea: defaultSea, weather, density };
  function density(x: number, z: number): number {
    const cell = (v: number) => Math.floor((v / CLOUD_SPAN - Math.floor(v / CLOUD_SPAN)) * size);
    const cover = data[(cell(z) * size + cell(x)) * 4] / 255;
    return air.weather === "clear" ? 0 : air.weather === "mist" ? Math.min(1, cover + .3) : cover;
  }
  return air;
}
export type Atmosphere = ReturnType<typeof createAtmosphere>;
type Surface = "paths" | "sky" | "ground" | "water" | "pbr" | "ocean" | "scenery";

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
    // Both dome passes have identical Babylon material settings. Keep their
    // programs distinct in the effect cache, including the different samplers.
    super(material, "AerialPerspective", 220, { ["BUC_AIR_" + surface.toUpperCase()]: true }, false);
    this.air = air;
    this.surface = surface;
    material.fogEnabled = false;
    // Registration queries the injection points immediately, after surface is known.
    this._pluginManager._addPlugin(this);
    this._enable(true);
  }

  getClassName() { return "AerialPerspective"; }
  isCompatible() { return true; }
  private get usesAtlas() { return this.surface !== "sky" && this.surface !== "paths"; }
  getSamplers(names: string[]) {
    names.push("weatherMap", "cloudVolume");
    if (this.usesAtlas) names.push("cloudPaths");
  }
  getUniforms(language: ShaderLanguage) {
    const ubo = [{ name: "windOffset", size: 2, type: "vec2" }, { name: "weatherBand", size: 4, type: "vec4" }];
    if (this.surface !== "sky") ubo.push({ name: "pathTile", size: 2, type: "vec2" });
    if (this.usesAtlas) ubo.push({ name: "inverseViewSize", size: 2, type: "vec2" });
    if (this.surface === "paths") {
      for (const name of ["rayRight", "rayUp", "rayForward"]) ubo.push({ name, size: 3, type: "vec3" });
    }
    return {
      ubo,
      fragment: language === ShaderLanguage.GLSL ? ubo.map(u => `uniform ${u.type} ${u.name};`).join("\n") : "",
    };
  }
  bindForSubMesh(ubo: UniformBuffer) {
    const scene = this._material.getScene();
    if (this.surface !== "sky") {
      const atlas = this.air.atlas;
      ubo.updateFloat2("pathTile", atlas.getRenderWidth() / cloudAtlas.columns, atlas.getRenderHeight() / cloudAtlas.rows);
    }
    if (this.surface === "paths") {
      // FreeCamera uses a symmetric perspective frustum. Unproject each
      // tile's NDC using the same camera basis, including head look and roll.
      const m = scene.getViewMatrix().m, p = scene.getProjectionMatrix().m;
      ubo.updateFloat3("rayRight", m[0]/p[0], m[4]/p[0], m[8]/p[0]);
      ubo.updateFloat3("rayUp", m[1]/p[5], m[5]/p[5], m[9]/p[5]);
      ubo.updateFloat3("rayForward", m[2], m[6], m[10]);
    }
    if (this.usesAtlas) {
      const engine = scene.getEngine();
      ubo.updateFloat2("inverseViewSize", 1 / engine.getRenderWidth(), 1 / engine.getRenderHeight());
    }
    ubo.updateFloat2("windOffset", WIND[0] * this.air.seconds, WIND[1] * this.air.seconds);
    const preset = conditions[this.air.weather];
    ubo.updateFloat4("weatherBand", preset.base, layerDepth, preset.cover, preset.mist);
    ubo.setTexture("weatherMap", this.air.texture);
    ubo.setTexture("cloudVolume", this.air.volume);
    if (this.usesAtlas) ubo.setTexture("cloudPaths", this.air.atlas);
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

    const { columns, rows, near, reach } = cloudAtlas;
    const uniform = gpu ? "uniforms." : "";
    const pixel = gpu ? "fragmentInputs.position.xy" : "gl_FragCoord.xy";
    const grid = `vec2(${columns}.0,${rows}.0)`;
    const tile = `${uniform}pathTile`;
    // The atlas uses the same camera projection as the scene. Each tile covers
    // the entire viewport, with a different far limit measured from cloud entry.
    const pathRay = `
      vec2 atlasPoint = ${pixel} / ${tile};
      vec2 tileIndex = floor(atlasPoint);
      float sliceIndex = tileIndex.y * ${columns}.0 + tileIndex.x;
      vec2 ndc = fract(atlasPoint) * 2.0 - vec2(1.0);
      vec3 rayDir = normalize(${uniform}rayForward + ndc.x * ${uniform}rayRight + ndc.y * ${uniform}rayUp);
    `;
    const surfaceRay = `
      vec3 worldMetres = ${gpu ? "fragmentInputs." : ""}vPositionW;
      vec3 sightLine = worldMetres - eyeMetres;
      float pathLength = max(length(sightLine), 0.01);
      vec3 rayDir = sightLine / pathLength;
    `;
    const common = `
      vec3 eyeMetres = ${gpu ? "scene." : ""}vEyePosition.xyz;
      ${this.surface === "paths" ? pathRay : surfaceRay}
      vec3 towardSun = vec3(${SUN_TOWARD.join(",")});
      float mu = max(0.0, dot(rayDir, towardSun));
      float forwardGlow = pow(mu, 12.0);
      vec3 horizon = vec3(${HORIZON_COLOUR.join(",")}) + vec3(0.21,0.095,0.0) * forwardGlow;
      vec2 windMetres = ${gpu ? "uniforms." : ""}windOffset;
      vec4 band = ${gpu ? "uniforms." : ""}weatherBand;
      vec2 bankChoice = vec2(1.0 - step(1.5,band.z), step(1.5,band.z));
      float spanMetres = ${CLOUD_SPAN}.0;
      float covered = step(0.5,band.z);
    `;
    const sunPath = `
      float ceiling = band.x;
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
    const clip = `
      float verticalRay = (step(0.0, rayDir.y) * 2.0 - 1.0) * max(0.00001,abs(rayDir.y));
      float baseT = (band.x - eyeMetres.y) / verticalRay;
      float topT = (band.x + band.y - eyeMetres.y) / verticalRay;
      float enterT = max(0.0,min(baseT, topT));
      float limitT = min(${reach}.0,max(baseT, topT));
    `;
    const march = `
      float exitT = min(limitT, ${sky ? "pathLength" : `enterT + ${near}.0 * (exp2(sliceIndex * ${cloudStep}) - 1.0)`});
      ${gpu ? "var" : "vec3"} cloudLight = vec3(0.0);
      ${gpu ? "var" : "float"} through = 1.0;
      if (exitT > enterT && covered > 0.0) {
        float span = exitT - enterT;
        float count = clamp(ceil(span / 86.0), 8.0, ${gpu ? "48.0" : "30.0"});
        float jitter = ${sky ? `0.22 + 0.56 * fract(52.982 * fract(dot(${pixel}, vec2(0.06711,0.00584))))` : "0.5"};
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
            float opacity = extinction * (1.0 - smoothstep(12500.0,${reach}.0,dist));
            cloudLight += through * opacity * aerial;
            through *= 1.0 - opacity;
            if (through < 0.015) { break; }
          }
        }
      }
    `;
    // Sample at the actual visible distance. Interpolate within a tile first,
    // clamping to texel centres so the next tile cannot bleed into a screen edge.
    const pathSample = (index: string) => {
      const row = `floor(${index} / ${columns}.0)`;
      const offset = `vec2(${index} - ${row} * ${columns}.0, ${row})`;
      const uv = `((${offset} + screenUV) / ${grid})`;
      return gpu ? `textureSampleLevel(cloudPaths, cloudPathsSampler, ${uv}, 0.0)` : `textureLod(cloudPaths, ${uv}, 0.0)`;
    };
    const lookup = `
      ${gpu ? "var" : "vec4"} pathFog = vec4(0.0,0.0,0.0,1.0);
      float lengthInCloud = min(pathLength,limitT) - enterT;
      if (lengthInCloud > 0.0 && covered > 0.0) {
        vec2 border = vec2(0.5) / ${tile};
        vec2 screenUV = clamp(${pixel} * ${uniform}inverseViewSize, border, vec2(1.0) - border);
        float depthSlice = log2(1.0 + lengthInCloud / ${near}.0) / ${cloudStep};
        float lower = min(floor(depthSlice), ${columns * rows - 2}.0);
        float upper = lower + 1.0;
        pathFog = mix(${pathSample("lower")}, ${pathSample("upper")}, depthSlice - lower);
      }
      vec3 cloudLight = pathFog.rgb;
      float through = pathFog.a;
    `;
    const haze = `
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
    const ocean = this.surface === "ocean";
    const cloudShade = `
      vec2 shadowUV = (worldMetres.xz - windMetres + projectedSun * max(0.0, ceiling - worldMetres.y)) / spanMetres;
      float level = clamp((worldMetres.y-ceiling)/band.y, 0.0, 1.0);
      float shade = (1.0 - dot(${volume("vec3(shadowUV,level)")}.ga, bankChoice)) * covered * (1.0 - smoothstep(0.0,18000.0,pathLength));
    `;
    // Broken patches on high crests. Both noise scales use the existing
    // mipmapped weather tile so the white flecks merge away at grazing angles.
    // Swell supplies swellLift, the wave height at this pixel, to every ocean surface.
    const foam = ocean ? `
      vec2 foamPoint = worldMetres.xz - windMetres * 0.29;
      vec4 streak = ${sample("foamPoint / vec2(83.0,167.0)")};
      vec4 spindrift = ${sample("(foamPoint + windMetres * 0.16) / 48.0")};
      float broken = (streak.a - 0.5) * 0.75 + (spindrift.g - 0.5) * 0.56 + (streak.r - 0.5) * 0.45;
      float lace = smoothstep(0.42,0.85,streak.g + spindrift.a * 0.50 - 0.24);
      float crest = smoothstep(0.73,1.16,swellLift + broken);
      float froth = crest * (0.14 + 0.86 * lace) * (1.0 - smoothstep(260.0,920.0,pathLength));
      float peak = max(surfaceLight.r, max(surfaceLight.g, surfaceLight.b));
      float excess = max(0.0,peak - 0.64);
      float rolloff = (min(peak,0.64) + 0.46 * (1.0 - exp(-excess / 0.46))) / max(peak,0.001);
      vec3 deep = surfaceLight * rolloff * (0.91 + 0.14 * clamp(swellLift,-1.0,1.0)) + vec3(0.0,0.026,0.024);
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
      ${ocean ? "" : cloudShade}
      vec3 surfaceLight = ${linear ? "toGammaSpace(finalColor.rgb)" : "color.rgb"} * (vec3(1.0) - vec3(0.24,0.205,0.15) * shade);
      ${foam}
      vec3 backdrop = mix(${foam ? "oceanLight" : "surfaceLight"},inLight,scatter) + shafts;
    `;
    const code: Record<string,string> = {
      CUSTOM_FRAGMENT_DEFINITIONS: gpu ? "var weatherMapSampler: sampler;\nvar weatherMap: texture_2d<f32>;\nvar cloudVolumeSampler: sampler;\nvar cloudVolume: texture_3d<f32>;" : "uniform sampler2D weatherMap; uniform highp sampler3D cloudVolume;",
    };
    if (this.surface === "paths") {
      code.CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR = shader(common + clip + march + "color = vec4(cloudLight, through);");
      return code;
    }
    if (this.usesAtlas) code.CUSTOM_FRAGMENT_DEFINITIONS += gpu
      ? "\nvar cloudPathsSampler: sampler;\nvar cloudPaths: texture_2d<f32>;" : "\nuniform sampler2D cloudPaths;";
    if (ocean) {
      // Dim direct glitter before Babylon adds the environment reflection.
      // Reuse the same shadow sample when shading the water and foam below.
      code.CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION = shader(common + sunPath + cloudShade + `
        #if defined(SPECULARTERM) && !defined(UNLIT)
          finalSpecularScaled *= 1.0 - shade * 0.88;
        #endif
      `);
    }
    // PBR output must still be linear here. The LDR pipeline converts to display
    // colour in the material itself, before CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR.
    code.CUSTOM_FRAGMENT_BEFORE_FOG =
      shader((ocean ? "" : common + sunPath) + shafts + (sky ? dome : air) + clip + (sky ? march : lookup) + haze);
    if (ocean || this.surface === "water") code["!" + derivedWaterFrame] = waterFrame(gpu);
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
