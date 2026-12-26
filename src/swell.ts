import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import type { Material } from "@babylonjs/core/Materials/material";
import type { UniformBuffer } from "@babylonjs/core/Materials/uniformBuffer";
import type { Atmosphere } from "./atmosphere";
import { seas, waves } from "./sea";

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
  getUniforms(language: ShaderLanguage) {
    return {
      ubo: [{ name: "seaPhase", size: 4, type: "vec4" }],
      vertex: language === ShaderLanguage.GLSL ? "uniform vec4 seaPhase;" : "",
    };
  }
  bindForSubMesh(ubo: UniformBuffer) {
    const eye = this._material.getScene().activeCamera!.position;
    ubo.updateFloat4("seaPhase", this.air.seconds, this.overWater ? seas[this.air.sea].height : 0, eye.x, eye.z);
  }

  getCustomCode(stage: string, language: ShaderLanguage) {
    if (stage !== "vertex") return null;
    const gpu = language === ShaderLanguage.WGSL;
    const overlay = this.surface !== "sea";
    const vector = gpu ? "vec2f" : "vec2", triple = gpu ? "vec3f" : "vec3";
    const scalar = gpu ? "let" : "float";
    const input = gpu ? "uniforms.seaPhase" : "seaPhase";
    const output = gpu ? "vertexOutputs." : "";
    const bands = waves.map(({ length, k, amplitude, dx, dz, phase, omega }) => {
      const end = Math.min(890, 9 * length + 42);
      return `{
        ${gpu ? "let" : "vec2"} dir = ${vector}(${dx}, ${dz});
        ${scalar} phaseAngle = dot(worldPos.xz,dir) * ${k} + ${phase.toFixed(3)} - ${omega} * ${input}.x;
        ${scalar} amp = ${amplitude} * ${input}.y * (1.0 - smoothstep(${(end*.46).toFixed(2)}, ${end}.0, waveRange));
        ${scalar} lift = sin(phaseAngle) * amp;
        ${scalar} lean = cos(phaseAngle) * amp;
        surfaceOffset += ${triple}(dir.x * lean * 0.86, lift, dir.y * lean * 0.86);
        ${overlay ? "" : `slope += dir * (lean * ${k});
        compression += lift * ${k};`}
      }`;
    }).join("\n");
    return {
      CUSTOM_VERTEX_UPDATE_WORLDPOS: `
        ${scalar} waveRange = length(worldPos.xz - ${input}.zw);
        ${gpu ? "var" : "vec3"} surfaceOffset = ${triple}(0.0);
        ${gpu ? "var" : "vec2"} slope = ${vector}(0.0);
        ${gpu ? "var" : "float"} compression = 0.0;
        if (waveRange < 890.0) { ${bands} }
        ${this.surface === "wake" ? "worldPos.y = 0.26;" : ""}
        worldPos = ${gpu ? "vec4f" : "vec4"}(worldPos.xyz + surfaceOffset, 1.0);
        ${overlay ? "" : `
        ${output}vPositionW = worldPos.xyz;
        ${output}vNormalW = normalize(${triple}(-slope.x, 1.0 - 0.86 * compression, -slope.y));`}
      `,
    };
  }
}
