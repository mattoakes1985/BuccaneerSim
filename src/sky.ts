/** Seamless sky: a gradient and cloud layer computed from view direction, so there is no join. */
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { Scene } from "@babylonjs/core/scene";
import { AerialPerspective, type Atmosphere } from "./atmosphere";
import { conditions, layerDepth, skyBufferSize, cloudAtlasSize } from "./cloudField";
import { probeColour } from "./airLight";
import { Layer } from "@babylonjs/core/Layers/layer";
import { RenderTargetTexture } from "@babylonjs/core/Materials/Textures/renderTargetTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { RawCubeTexture } from "@babylonjs/core/Materials/Textures/rawCubeTexture";
import { Engine } from "@babylonjs/core/Engines/engine";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { Material } from "@babylonjs/core/Materials/material";

/** Distant sky and ground illumination shared by water and exterior paint. */
export function skyReflection(scene: Scene, air: Atmosphere): RawCubeTexture {
  const size = 128;
  const makeFaces = () => {
    const cloudHeight = conditions[air.weather].base + .42 * layerDepth;
    return Array.from({ length: 6 }, (_, face) => {
      const data = new Uint8Array(size * size * 4);
      for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
        const a = (i + .5) * 2 / size - 1, b = (j + .5) * 2 / size - 1;
        const [x,y,z] = [[1,-b,-a],[-1,-b,a],[a,1,b],[a,-1,-b],[a,-b,1],[-a,-b,-1]][face];
        const length = Math.hypot(x, y, z);
        const cloud = y > 0 ? air.density(x * cloudHeight / y, z * cloudHeight / y) : 0;
        data.set([...probeColour(x / length, y / length, z / length, cloud), 255], (j * size + i) * 4);
      }
      return data;
    });
  };
  let weather = air.weather;
  const cube = new RawCubeTexture(scene, makeFaces(), size, Engine.TEXTUREFORMAT_RGBA, Engine.TEXTURETYPE_UNSIGNED_BYTE, true);
  cube.gammaSpace = true;
  scene.onBeforeRenderObservable.add(() => {
    if (weather === air.weather) return;
    weather = air.weather;
    cube.update(makeFaces(), Engine.TEXTUREFORMAT_RGBA, Engine.TEXTURETYPE_UNSIGNED_BYTE, false);
  });
  return cube;
}

export function lightAirframe(materials: Material[], environment: RawCubeTexture) {
  for (const m of materials) {
    if (!(m instanceof PBRMaterial) || m.name === "Intake shadow") continue;
    m.reflectionTexture = environment;
    m.environmentIntensity = 0.76;
    m.directIntensity = 0.92;
    if (m.name === "BUCCCRIS-FACES") {
      m.roughness = 0.11;
      m.environmentIntensity = 1.1;
    } else if (m.name === "BUCCGOMA-FACES") {
      m.roughness = 0.92;
    } else if (m.name === "Hardware") {
      m.metallic = 0.62;
      m.roughness = 0.38;
    } else if (m.albedoTexture) {
      m.roughness = 0.56;
    }
  }
}

export function createSky(scene: Scene, air: Atmosphere): Mesh {
  // Camera-centred dome. The material derives its sky direction from world position.
  const columns = 96, rows = 48, radius = 95_000;
  const positions: number[] = [], indices: number[] = [];
  for (let j = 0; j <= rows; j += 1) {
    const elevation = j / rows * Math.PI - Math.PI / 2;
    for (let i = 0; i <= columns; i += 1) {
      const azimuth = i / columns * 2 * Math.PI;
      positions.push(radius * Math.cos(elevation) * Math.sin(azimuth), radius * Math.sin(elevation), radius * Math.cos(elevation) * Math.cos(azimuth));
    }
  }
  for (let j = 0; j < rows; j += 1) for (let i = 0; i < columns; i += 1) {
    const a = j * (columns + 1) + i;
    indices.push(a, a + 1, a + columns + 1, a + 1, a + columns + 2, a + columns + 1);
  }
  const sky = new Mesh("sky", scene);
  const data3d = new VertexData();
  data3d.positions = positions;
  data3d.indices = indices;
  data3d.applyToMesh(sky);
  sky.infiniteDistance = true;
  sky.isPickable = false;
  const material = new StandardMaterial("sky-material", scene);
  material.disableLighting = true;
  material.fogEnabled = false;
  material.backFaceCulling = false;
  material.diffuseColor = Color3.Black();
  material.specularColor = Color3.Black();
  new AerialPerspective(material, air, "sky");
  sky.material = material;

  // Reuse the camera-centred dome for the depth slices. The atlas is
  // independent of the terrain, so nearby ridges never occlude distant rays.
  const paths = new StandardMaterial("cloud-paths", scene);
  paths.disableLighting = true;
  paths.backFaceCulling = false;
  new AerialPerspective(paths, air, "paths");
  const pathDome = new Mesh("cloud-path-dome", scene);
  sky.geometry!.applyToMesh(pathDome);
  pathDome.material = paths;
  pathDome.infiniteDistance = true;
  pathDome.isPickable = false;
  pathDome.layerMask = 0;
  air.atlas.renderList = [pathDome];
  scene.customRenderTargets.push(air.atlas);
  scene.onBeforeRenderObservable.add(() => {
    const rate = air.weather === "clear" ? RenderTargetTexture.REFRESHRATE_RENDER_ONCE : RenderTargetTexture.REFRESHRATE_RENDER_ONEVERYFRAME;
    if (air.atlas.refreshRate !== rate) air.atlas.refreshRate = rate;
  });

  // The distant sky keeps its own, higher angular resolution.
  const engine = scene.getEngine();
  const size = () => skyBufferSize(engine.getRenderWidth(true), engine.getRenderHeight(true));
  const target = new RenderTargetTexture("sky-view", size(), scene, {
    generateDepthBuffer: false,
    samplingMode: Texture.BILINEAR_SAMPLINGMODE,
    gammaSpace: false,
    type: engine.getCaps().textureHalfFloatRender && engine.getCaps().textureHalfFloatLinearFiltering
      ? Engine.TEXTURETYPE_HALF_FLOAT : Engine.TEXTURETYPE_UNSIGNED_BYTE,
  });
  // Bilinear expansion must not blend the opposite horizon into an edge.
  target.wrapU = target.wrapV = Texture.CLAMP_ADDRESSMODE;
  sky.layerMask = 0; // Only visible to the explicit render list below.
  target.renderList = [sky];
  scene.customRenderTargets.push(target);
  const background = new Layer("sky-background", null, scene, true);
  background.texture = target;
  background.convertToLinearSpace = true;
  const resize = engine.onResizeObservable.add(() => {
    const atlas = cloudAtlasSize(engine.getRenderWidth(true), engine.getRenderHeight(true));
    if (atlas.width !== air.atlas.getRenderWidth() || atlas.height !== air.atlas.getRenderHeight()) air.atlas.resize(atlas);
    const next = size();
    if (next.width !== target.getRenderWidth() || next.height !== target.getRenderHeight()) target.resize(next);
  });
  scene.onDisposeObservable.add(() => engine.onResizeObservable.remove(resize));
  return sky;
}

