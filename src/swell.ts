import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import type { Material } from "@babylonjs/core/Materials/material";
import type { UniformBuffer } from "@babylonjs/core/Materials/uniformBuffer";
import type { Atmosphere } from "./atmosphere";
import { carriedTo, interpolatedNormal, seas, waves } from "./sea";

// Project foam and sea through the same Gerstner wave field. Positions are
// already in world space, so translating the grid or turning a ship cannot
// drag a swell along with it. Omit unresolved bands before they start to alias.
export class Swell extends MaterialPluginBase {
  private readonly air: Atmosphere;
  private readonly surface: "sea" | "wake" | "shadow";
  overWater = true;

  constructor(material: Material, air: Atmosphere, surface: "sea" | "wake" | "shadow") {
    super(material, "Swell", 210, {}, false);
    this.air = air;
    this.surface = surface;
    this._pluginManager._addPlugin(this);
    this._enable(true);
  }

  getClassName() { return "Swell"; }
  isCompatible() { return true; }
  getSamplers(names: string[]) { names.push("shoreMap"); }
  getUniforms(language: ShaderLanguage) {
    const declaration = language === ShaderLanguage.GLSL ? "uniform vec4 seaPhase;" : "";
    return {
      ubo: [{ name: "seaPhase", size: 4, type: "vec4" }, { name: "shoreFrame", size: 3, type: "vec3" }],
      vertex: declaration && declaration + "uniform vec3 shoreFrame;",
      fragment: this.surface === "sea" ? declaration : "",
    };
  }
  bindForSubMesh(ubo: UniformBuffer) {
    const eye = this._material.getScene().activeCamera!.position;
    ubo.updateFloat4("seaPhase", this.air.seconds, this.overWater ? seas[this.air.sea].height : 0, eye.x, eye.z);
    const { map, west, south, span } = this.air.shore;
    ubo.updateFloat3("shoreFrame", west, south, span);
    ubo.setTexture("shoreMap", map);
  }

  getCustomCode(stage: string, language: ShaderLanguage): { [point: string]: string } | null {
    const gpu = language === ShaderLanguage.WGSL;
    const overlay = this.surface !== "sea";
    const vector = gpu ? "vec2f" : "vec2", triple = gpu ? "vec3f" : "vec3";
    const scalar = gpu ? "let" : "float";
    const input = gpu ? "uniforms.seaPhase" : "seaPhase";
    const output = gpu ? "vertexOutputs." : "";
    // Sum the wave trains at an undisplaced world position.
    const bands = (point: string, shading: boolean) => waves.map(({ length, k, amplitude, dx, dz, phase, omega }) => {
      // Shade each train until it nears a pixel. Displace it only where the grid can
      // carry its shape: a coarser grid changes the surface as the vertices slide by.
      const shaded = Math.min(890, 9 * length + 42);
      const end = shading ? shaded : Math.min(shaded, carriedTo(length, 6));
      return `{
        ${gpu ? "let" : "vec2"} dir = ${vector}(${dx}, ${dz});
        ${scalar} phaseAngle = dot(${point},dir) * ${k} + ${phase.toFixed(3)} - ${omega} * ${input}.x;
        ${scalar} amp = ${amplitude} * ${input}.y * ${shading ? "" : "shoreSwell * "} (1.0 - smoothstep(${(end*.46).toFixed(2)}, ${end.toFixed(2)}, waveRange));
        ${scalar} lift = sin(phaseAngle) * amp;
        ${scalar} lean = cos(phaseAngle) * amp;
        ${shading ? `swellSlope += dir * (lean * ${k});
        swellCompression += lift * ${k};
        swellLift += lift;` : `surfaceOffset += ${triple}(dir.x * lean * 0.86, lift, dir.y * lean * 0.86);`}
      }`;
    }).join("\n");
    const varying = gpu ? "varying swellPoint: vec2f;" : "varying vec2 swellPoint;";
    if (stage === "fragment") {
      if (overlay) return null;
      // The grid slides with the aircraft, so normals held at its vertices resample
      // the waves on every frame and shimmer. Evaluate them where each pixel lies.
      const point = gpu ? "fragmentInputs.swellPoint" : "swellPoint";
      return {
        CUSTOM_FRAGMENT_DEFINITIONS: varying,
        ["!" + interpolatedNormal]: `$0
          ${scalar} waveRange = length(${point} - ${input}.zw);
          ${gpu ? "var" : "vec2"} swellSlope = ${vector}(0.0);
          ${gpu ? "var" : "float"} swellCompression = 0.0;
          ${gpu ? "var" : "float"} swellLift = 0.0;
          if (waveRange < 890.0) { ${bands(point, true)} }
          normalW = normalize(${triple}(-swellSlope.x, 1.0 - 0.86 * swellCompression, -swellSlope.y));
        `,
      };
    }
    if (stage !== "vertex") return null;
    const frame = gpu ? "uniforms.shoreFrame" : "shoreFrame";
    const shoreUv = `(worldPos.xz - ${frame}.xy) / ${frame}.z`;
    return {
      CUSTOM_VERTEX_DEFINITIONS: (gpu ? "var shoreMapSampler: sampler;\nvar shoreMap: texture_2d<f32>;\n" : "uniform sampler2D shoreMap;\n")
        + (overlay ? "" : varying),
      CUSTOM_VERTEX_UPDATE_WORLDPOS: `
        ${overlay ? "" : `${output}swellPoint = worldPos.xz;`}
        ${scalar} waveRange = length(worldPos.xz - ${input}.zw);
        ${gpu ? "var" : "vec3"} surfaceOffset = ${triple}(0.0);
        // Level at the water's edge, so the swell cannot sweep the coastline in and out.
        ${scalar} shoreSwell = ${gpu ? "textureSampleLevel(shoreMap, shoreMapSampler, " : "textureLod(shoreMap, "}${shoreUv}, 0.0).r;
        if (waveRange < 890.0) { ${bands("worldPos.xz", false)} }
        ${this.surface === "wake" ? "worldPos.y = 0.26;" : ""}
        worldPos = ${gpu ? "vec4f" : "vec4"}(worldPos.xyz + surfaceOffset, 1.0);
        ${overlay ? "" : `${output}vPositionW = worldPos.xyz;`}
      `,
    };
  }
}
