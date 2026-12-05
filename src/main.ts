import {
  AbstractEngine,
  Color3,
  Color4,
  DirectionalLight,
  Engine,
  FreeCamera,
  GlowLayer,
  HemisphericLight,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  Quaternion,
  Scene,
  StandardMaterial,
  Texture,
  TransformNode,
  Vector3,
  VertexData,
} from "@babylonjs/core";
import { WebGPUEngine } from "@babylonjs/core/Engines/webgpuEngine";
import { DefaultRenderingPipeline } from "@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline";
import {
  advanceFixedStep,
  createFlightState,
  flightPresentation,
  SIMULATION_STEP_SECONDS,
  type FlightControls,
  type FlightEnvironment,
  type FlightStart,
  type FlightState,
} from "./simulation";
import { keyboardAxisTargets } from "./controlMap";
import { STRIKE_TARGET, createStrikeMission, predictedBombImpact, releaseBomb, stepStrikeMission, type StrikeMissionState } from "./strikeMission";
import { RUNWAY_END_NORTH, RUNWAY_HALF_WIDTH_METRES, RUNWAY_START_NORTH, RUNWAY_SURFACE_HEIGHT_METRES, TERRAIN_TILE_METRES, terrainHeight, worldGroundHeight } from "./coastalWorld";
import "./style.css";

const canvas = document.querySelector<HTMLCanvasElement>("#renderCanvas");
const backendReadout = document.querySelector<HTMLElement>("#backend");
const medianReadout = document.querySelector<HTMLElement>("#median");
const onePercentReadout = document.querySelector<HTMLElement>("#onePercent");
const airspeedReadout = document.querySelector<HTMLElement>("#airspeed");
const altitudeReadout = document.querySelector<HTMLElement>("#altitude");
const loadFactorReadout = document.querySelector<HTMLElement>("#loadFactor");
const throttleReadout = document.querySelector<HTMLElement>("#throttle");
const pitchReadout = document.querySelector<HTMLElement>("#pitch");
const bankReadout = document.querySelector<HTMLElement>("#bank");
const angleOfAttackReadout = document.querySelector<HTMLElement>("#angleOfAttack");
const trimReadout = document.querySelector<HTMLElement>("#trim");
const missionReadout = document.querySelector<HTMLElement>("#mission");
const startup = document.querySelector<HTMLElement>("#startup");
const pilotView = document.querySelector<HTMLElement>("#pilotView");
const pilotSpeed = document.querySelector<HTMLElement>("#pilotSpeed");
const pilotAltitude = document.querySelector<HTMLElement>("#pilotAltitude");
const pilotHeading = document.querySelector<HTMLElement>("#pilotHeading");
const pilotVsi = document.querySelector<HTMLElement>("#pilotVsi");
const pilotLoad = document.querySelector<HTMLElement>("#pilotLoad");
const pilotThrottle = document.querySelector<HTMLElement>("#pilotThrottle");
const pilotAoA = document.querySelector<HTMLElement>("#pilotAoA");
const pilotTrim = document.querySelector<HTMLElement>("#pilotTrim");
const pilotAttitude = document.querySelector<HTMLElement>("#pilotAttitude");

if (!canvas || !backendReadout || !medianReadout || !onePercentReadout || !airspeedReadout || !altitudeReadout || !loadFactorReadout || !throttleReadout || !pitchReadout || !bankReadout || !angleOfAttackReadout || !trimReadout || !missionReadout || !startup || !pilotView || !pilotSpeed || !pilotAltitude || !pilotHeading || !pilotVsi || !pilotLoad || !pilotThrottle || !pilotAoA || !pilotTrim || !pilotAttitude) {
  throw new Error("P0.1 HUD markup is incomplete.");
}

const renderCanvas = canvas;
const backendElement = backendReadout;
const medianElement = medianReadout;
const onePercentElement = onePercentReadout;
const airspeedElement = airspeedReadout;
const altitudeElement = altitudeReadout;
const loadFactorElement = loadFactorReadout;
const throttleElement = throttleReadout;
const pitchElement = pitchReadout;
const bankElement = bankReadout;
const angleOfAttackElement = angleOfAttackReadout;
const trimElement = trimReadout;
const missionElement = missionReadout;
const startupElement = startup;
const pilotViewElement = pilotView;
const pilotSpeedElement = pilotSpeed;
const pilotAltitudeElement = pilotAltitude;
const pilotHeadingElement = pilotHeading;
const pilotVsiElement = pilotVsi;
const pilotLoadElement = pilotLoad;
const pilotThrottleElement = pilotThrottle;
const pilotAoAElement = pilotAoA;
const pilotTrimElement = pilotTrim;
const pilotAttitudeElement = pilotAttitude;

const warmupMilliseconds = 10_000;
const samples: number[] = [];

function createInputCapture(): { controls: () => FlightControls; consumeStart: () => FlightStart | undefined; consumeViewToggle: () => boolean; consumeRelease: () => boolean } {
  const pressed = new Set<string>();
  let startQueued: FlightStart | undefined;
  let viewToggleQueued = false;
  let releaseQueued = false;
  let lastSampleSeconds = performance.now() / 1000;
  const keyboardAxes = { pitch: 0, roll: 0, yaw: 0 };
  const relevantCodes = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Equal", "Minus", "NumpadAdd", "NumpadSubtract", "Comma", "Period", "KeyW", "KeyA", "KeyD", "BracketLeft", "BracketRight", "KeyC", "KeyR", "KeyT", "Space"]);

  window.addEventListener("keydown", (event) => {
    if (!relevantCodes.has(event.code)) return;
    event.preventDefault();
    if (event.code === "KeyR") startQueued = "airborne";
    else if (event.code === "KeyT") startQueued = "runway";
    else if (event.code === "KeyC" && !event.repeat) viewToggleQueued = true;
    else if (event.code === "Space" && !event.repeat) releaseQueued = true;
    else pressed.add(event.code);
  });
  window.addEventListener("keyup", (event) => pressed.delete(event.code));
  window.addEventListener("blur", () => pressed.clear());

  const moveToward = (current: number, target: number, rate: number, seconds: number): number =>
    current + Math.max(-rate * seconds, Math.min(rate * seconds, target - current));
  return {
    controls: () => {
      const nowSeconds = performance.now() / 1000;
      const elapsed = Math.max(0, Math.min(nowSeconds - lastSampleSeconds, 0.05));
      lastSampleSeconds = nowSeconds;
      const targets = keyboardAxisTargets(pressed);
      // A binary key is not a full-deflection joystick. Build surface demand
      // deliberately and release it faster; analogue input can later bypass
      // this keyboard-only shaping without changing the underlying FDM.
      keyboardAxes.pitch = moveToward(keyboardAxes.pitch, targets.pitch, targets.pitch ? 1.7 : 3.5, elapsed);
      keyboardAxes.roll = moveToward(keyboardAxes.roll, targets.roll, targets.roll ? 1.8 : 3.5, elapsed);
      keyboardAxes.yaw = moveToward(keyboardAxes.yaw, targets.yaw, targets.yaw ? 1.8 : 3.5, elapsed);
      return {
        pitch: keyboardAxes.pitch,
        roll: keyboardAxes.roll,
        yaw: keyboardAxes.yaw,
        throttle: targets.throttle,
        brakes: targets.brakes,
        pitchTrim: targets.pitchTrim,
      };
    },
    consumeStart: () => {
      const requested = startQueued;
      startQueued = undefined;
      if (requested) {
        // Keep keys physically held after the reset request. Clearing the set
        // here could discard a pull-up/bank input pressed in the same frame.
        keyboardAxes.pitch = 0;
        keyboardAxes.roll = 0;
        keyboardAxes.yaw = 0;
        lastSampleSeconds = performance.now() / 1000;
      }
      return requested;
    },
    consumeViewToggle: () => {
      const requested = viewToggleQueued;
      viewToggleQueued = false;
      return requested;
    },
    consumeRelease: () => {
      const requested = releaseQueued;
      releaseQueued = false;
      return requested;
    },
  };
}

async function createEngine(target: HTMLCanvasElement): Promise<{ engine: AbstractEngine; backend: string }> {
  if ("gpu" in navigator) {
    try {
      const engine = new WebGPUEngine(target, { adaptToDeviceRatio: true, antialias: true });
      await engine.initAsync();
      return { engine, backend: "WEBGPU" };
    } catch (error) {
      console.warn("WebGPU initialisation failed; using WebGL2 fallback.", error);
    }
  }

  return { engine: new Engine(target, true, { preserveDrawingBuffer: true, stencil: true }), backend: "WEBGL2" };
}

function createTerrain(scene: Scene): (x: number, z: number) => void {

  const material = new StandardMaterial("terrain-material", scene);
  material.diffuseColor = Color3.White();
  const terrainAlbedo = new Texture("/assets/coastal-moorland-albedo-v1.png", scene, false, false);
  terrainAlbedo.uScale = 4;
  terrainAlbedo.vScale = 4;
  material.diffuseTexture = terrainAlbedo;
  material.emissiveTexture = terrainAlbedo;
  // Keep distant collision terrain legible in the haze even when a face turns
  // away from the low sun; this is deliberately a subtle fill, not a painted backdrop.
  material.emissiveColor = new Color3(0.12, 0.15, 0.072);
  material.ambientColor = new Color3(0.42, 0.46, 0.27);
  material.specularColor = Color3.Black();
  // The terrain is viewed from above throughout normal flight. Do not let a
  // winding/culling disagreement turn the authoritative land mesh invisible.
  material.backFaceCulling = false;
  const tiles: Array<{ mesh: Mesh; dx: number; dz: number; divisions: number }> = [];
  for (let dz = -3; dz <= 3; dz += 1) for (let dx = -3; dx <= 3; dx += 1) {
    const mesh = new Mesh(`terrain-tile-${dx}-${dz}`, scene);
    mesh.material = material;
    tiles.push({ mesh, dx, dz, divisions: dx === 0 && dz === 0 ? 160 : 40 });
  }
  let previousX = Number.NaN;
  let previousZ = Number.NaN;
  return (x, z) => {
    const centreX = Math.floor(x / TERRAIN_TILE_METRES);
    const centreZ = Math.floor(z / TERRAIN_TILE_METRES);
    if (centreX === previousX && centreZ === previousZ) return;
    previousX = centreX;
    previousZ = centreZ;
    for (const tile of tiles) {
      const tileX = centreX + tile.dx;
      const tileZ = centreZ + tile.dz;
      const originX = tileX * TERRAIN_TILE_METRES;
      const originZ = tileZ * TERRAIN_TILE_METRES;
      const step = TERRAIN_TILE_METRES / tile.divisions;
      const positions: number[] = [];
      const indices: number[] = [];
      const uvs: number[] = [];
      for (let row = 0; row <= tile.divisions; row += 1) for (let col = 0; col <= tile.divisions; col += 1) {
        const localX = col * step;
        const localZ = row * step;
        positions.push(localX, terrainHeight(originX + localX, originZ + localZ), localZ);
        uvs.push(col / tile.divisions, row / tile.divisions);
      }
      for (let row = 0; row < tile.divisions; row += 1) for (let col = 0; col < tile.divisions; col += 1) {
        const a = row * (tile.divisions + 1) + col;
        const b = a + 1;
        const c = a + tile.divisions + 1;
        indices.push(a, c, b, b, c, c + 1);
      }
      const data = new VertexData();
      data.positions = positions;
      data.indices = indices;
      data.uvs = uvs;
      const normals: number[] = [];
      VertexData.ComputeNormals(positions, indices, normals);
      data.normals = normals;
      data.applyToMesh(tile.mesh);
      tile.mesh.position.copyFromFloats(originX, 0, originZ);
      tile.mesh.refreshBoundingInfo();
    }
  };
}

function createSkyDome(scene: Scene): Mesh {
  const sky = MeshBuilder.CreateSphere("sky-dome", { diameter: 80_000, segments: 64, sideOrientation: Mesh.BACKSIDE }, scene);
  sky.infiniteDistance = true;
  const material = new StandardMaterial("sky-dome-material", scene);
  material.disableLighting = true;
  material.fogEnabled = false;
  material.backFaceCulling = false;
  material.specularColor = Color3.Black();
  material.emissiveTexture = new Texture("/assets/sky-atmosphere-v2.png", scene, false, false);
  sky.material = material;
  return sky;
}

function standardMaterial(scene: Scene, name: string, color: Color3, emissive?: Color3): StandardMaterial {
  const material = new StandardMaterial(name, scene);
  material.diffuseColor = color;
  material.specularColor = Color3.Black();
  material.emissiveColor = emissive ?? Color3.Black();
  return material;
}

function createRunway(scene: Scene): void {
  const runwayLength = RUNWAY_END_NORTH - RUNWAY_START_NORTH;
  const shoulder = MeshBuilder.CreateBox("runway-shoulder", { width: 76, height: 0.16, depth: runwayLength + 36 }, scene);
  shoulder.position = new Vector3(0, RUNWAY_SURFACE_HEIGHT_METRES - 0.13, (RUNWAY_START_NORTH + RUNWAY_END_NORTH) / 2);
  shoulder.material = standardMaterial(scene, "runway-shoulder-material", new Color3(0.16, 0.15, 0.12), new Color3(0.012, 0.01, 0.006));
  const runway = MeshBuilder.CreateBox("runway", { width: RUNWAY_HALF_WIDTH_METRES * 2, height: 0.3, depth: runwayLength }, scene);
  runway.position = new Vector3(0, RUNWAY_SURFACE_HEIGHT_METRES - 0.15, (RUNWAY_START_NORTH + RUNWAY_END_NORTH) / 2);
  runway.material = standardMaterial(scene, "runway-material", new Color3(0.105, 0.115, 0.112), new Color3(0.006, 0.007, 0.006));

  const centerLine = standardMaterial(scene, "runway-line", new Color3(0.9, 0.75, 0.46), new Color3(0.1, 0.07, 0.02));
  for (let i = RUNWAY_START_NORTH + 30; i <= RUNWAY_END_NORTH - 30; i += 36) {
    const mark = MeshBuilder.CreateBox(`runway-mark-${i}`, { width: 0.8, height: 0.05, depth: 12 }, scene);
    mark.position = new Vector3(0, RUNWAY_SURFACE_HEIGHT_METRES + 0.05, i);
    mark.material = centerLine;
  }

  const edgeLine = standardMaterial(scene, "runway-edge-line", new Color3(0.76, 0.77, 0.7), new Color3(0.045, 0.045, 0.036));
  for (const side of [-1, 1]) {
    for (let i = RUNWAY_START_NORTH + 22; i <= RUNWAY_END_NORTH - 22; i += 40) {
      const mark = MeshBuilder.CreateBox(`runway-edge-${side}-${i}`, { width: 0.3, height: 0.05, depth: 21 }, scene);
      mark.position = new Vector3(side * (RUNWAY_HALF_WIDTH_METRES - 1.1), RUNWAY_SURFACE_HEIGHT_METRES + 0.05, i);
      mark.material = edgeLine;
    }
  }
}

function createStrikeTarget(scene: Scene): { radar: Mesh; bomb: Mesh } {
  const ground = worldGroundHeight(STRIKE_TARGET.eastMetres, STRIKE_TARGET.northMetres);
  const concrete = standardMaterial(scene, "radar-pad-material", new Color3(0.22, 0.24, 0.22), new Color3(0.015, 0.02, 0.015));
  const targetMark = standardMaterial(scene, "target-mark-material", new Color3(0.38, 0.12, 0.06), new Color3(0.38, 0.05, 0.01));
  const pad = MeshBuilder.CreateBox("coastal-radar-pad", { width: 42, height: 1.2, depth: 42 }, scene);
  pad.position = new Vector3(0, ground + 0.6, STRIKE_TARGET.northMetres);
  pad.material = concrete;
  const radar = MeshBuilder.CreateSphere("coastal-radar-dome", { diameter: 13, segments: 16 }, scene);
  radar.position = new Vector3(0, ground + 8, STRIKE_TARGET.northMetres);
  radar.material = standardMaterial(scene, "radar-dome-material", new Color3(0.76, 0.74, 0.63), new Color3(0.07, 0.05, 0.03));
  const mast = MeshBuilder.CreateCylinder("radar-mast", { height: 11, diameter: 2 }, scene);
  mast.position = new Vector3(0, ground + 6, STRIKE_TARGET.northMetres);
  mast.material = concrete;
  const ring = MeshBuilder.CreateTorus("strike-target-ring", { diameter: STRIKE_TARGET.radiusMetres * 2, thickness: 1.5, tessellation: 48 }, scene);
  ring.position = new Vector3(0, ground + 0.8, STRIKE_TARGET.northMetres);
  ring.material = targetMark;
  const bomb = MeshBuilder.CreateSphere("released-store", { diameter: 1.5, segments: 8 }, scene);
  bomb.material = standardMaterial(scene, "store-material", new Color3(0.07, 0.08, 0.08), new Color3(0.01, 0.01, 0.01));
  bomb.setEnabled(false);
  return { radar, bomb };
}

type PlanformPoint = readonly [number, number];

function createPlanformPrism(
  scene: Scene,
  name: string,
  points: PlanformPoint[],
  side: number,
  thickness: number,
  centreY: number,
  material: PBRMaterial,
  parent: TransformNode,
): Mesh {
  const mesh = new Mesh(name, scene);
  const positions: number[] = [];
  for (const yOffset of [thickness / 2, -thickness / 2]) {
    for (const [x, z] of points) positions.push(x, centreY + yOffset, z);
  }
  const count = points.length;
  const top: number[] = [];
  for (let index = 1; index < count - 1; index += 1) {
    if (side > 0) top.push(0, index, index + 1);
    else top.push(0, index + 1, index);
  }
  const bottom = [...top].reverse().map((index) => index + count);
  const indices = [...top, ...bottom];
  for (let index = 0; index < count; index += 1) {
    const next = (index + 1) % count;
    indices.push(index, next, next + count, index, next + count, index + count);
  }
  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  data.normals = normals;
  data.applyToMesh(mesh);
  mesh.parent = parent;
  mesh.material = material;
  return mesh;
}

type LoftStation = readonly [z: number, centreX: number, centreY: number, radiusX: number, radiusY: number];

function createEllipticalLoft(scene: Scene, name: string, parent: TransformNode, material: PBRMaterial, stations: LoftStation[]): Mesh {
  const mesh = new Mesh(name, scene);
  const sides = 32;
  const positions: number[] = [];
  const indices: number[] = [];
  for (const [z, centreX, centreY, radiusX, radiusY] of stations) for (let i = 0; i < sides; i += 1) {
    const angle = i * 2 * Math.PI / sides;
    positions.push(centreX + Math.cos(angle) * radiusX, centreY + Math.sin(angle) * radiusY, z);
  }
  for (let ring = 0; ring < stations.length - 1; ring += 1) for (let i = 0; i < sides; i += 1) {
    const a = ring * sides + i;
    const b = ring * sides + (i + 1) % sides;
    const c = (ring + 1) * sides + i;
    const d = (ring + 1) * sides + (i + 1) % sides;
    indices.push(a, b, c, b, d, c);
  }
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  data.normals = normals;
  data.applyToMesh(mesh);
  mesh.parent = parent;
  mesh.material = material;
  return mesh;
}

function createLowSweptWing(scene: Scene, name: string, side: number, material: PBRMaterial, parent: TransformNode): Mesh {
  // Span stations make a real tapered wing volume rather than a flat six-sided plate.
  // Coordinates are an original visual interpretation of the reference planform.
  const sections: Array<readonly [span: number, leadingZ: number, trailingZ: number, y: number, thickness: number]> = [
    [0.98, 3.5, -3.05, -0.21, 0.48],
    [2.35, 3.1, -2.7, -0.16, 0.44],
    [4.35, 1.72, -2.05, -0.05, 0.28],
    [6.69, 0.25, -1.25, 0.08, 0.12],
  ];
  const chordFractions = [0, 0.18, 0.42, 0.7, 1];
  const positions: number[] = [];
  const indices: number[] = [];
  const rowWidth = chordFractions.length;
  for (const surface of [1, -1]) for (const [span, leadingZ, trailingZ, centreY, thickness] of sections) {
    for (const fraction of chordFractions) {
      const camber = Math.sin(Math.PI * fraction);
      positions.push(side * span, centreY + surface * thickness * camber * 0.5, leadingZ + (trailingZ - leadingZ) * fraction);
    }
  }
  const surfaceSize = sections.length * rowWidth;
  for (let surface = 0; surface < 2; surface += 1) for (let span = 0; span < sections.length - 1; span += 1) for (let chord = 0; chord < rowWidth - 1; chord += 1) {
    const a = surface * surfaceSize + span * rowWidth + chord;
    const b = a + rowWidth;
    const c = a + 1;
    const d = b + 1;
    if ((surface === 0) === (side > 0)) indices.push(a, b, c, c, b, d);
    else indices.push(a, c, b, c, d, b);
  }
  for (let span = 0; span < sections.length - 1; span += 1) for (const chord of [0, rowWidth - 1]) {
    const a = span * rowWidth + chord;
    const b = (span + 1) * rowWidth + chord;
    indices.push(a, b, a + surfaceSize, b, b + surfaceSize, a + surfaceSize);
  }
  for (let chord = 0; chord < rowWidth - 1; chord += 1) {
    const a = (sections.length - 1) * rowWidth + chord;
    indices.push(a, a + 1, a + surfaceSize, a + 1, a + 1 + surfaceSize, a + surfaceSize);
  }
  const mesh = new Mesh(name, scene);
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  data.normals = normals;
  data.applyToMesh(mesh);
  mesh.parent = parent;
  mesh.material = material;
  return mesh;
}

function createAreaRuledFuselage(scene: Scene, parent: TransformNode, material: PBRMaterial): void {
  createEllipticalLoft(scene, "area-ruled-fuselage", parent, material, [
    [-9.82, 0, 0, 0.06, 0.09], [-9.2, 0, 0, 0.49, 0.58],
    [-7.65, 0, 0.01, 0.91, 0.88], [-5.7, 0, 0.02, 1.21, 1.02],
    [-3.9, 0, 0, 1.30, 1.05], [-1.5, 0, 0, 1.08, 0.91],
    [0.6, 0, 0.02, 1.17, 0.97], [2.6, 0, 0.04, 1.10, 0.92],
    [4.9, 0, 0.05, 0.94, 0.78], [7.05, 0, -0.02, 0.66, 0.62],
    [8.65, 0, -0.07, 0.37, 0.38], [9.63, 0, -0.07, 0.015, 0.02],
  ]);
}

function createVerticalFin(scene: Scene, material: PBRMaterial, parent: TransformNode): Mesh {
  const mesh = new Mesh("high-swept-fin", scene);
  const profile: Array<readonly [number, number]> = [
    [-5.88, 0.48],
    [-9.28, 0.52],
    [-8.72, 2.62],
    [-6.58, 2.56],
  ];
  const halfThickness = 0.16;
  const positions: number[] = [];
  for (const x of [-halfThickness, halfThickness]) {
    for (const [z, y] of profile) positions.push(x, y, z);
  }
  const indices = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  data.normals = normals;
  data.applyToMesh(mesh);
  mesh.parent = parent;
  mesh.material = material;
  return mesh;
}

function createLandingGear(scene: Scene, aircraft: TransformNode, strut: PBRMaterial, tyre: PBRMaterial): TransformNode {
  const gear = new TransformNode("landing-gear", scene);
  gear.parent = aircraft;
  const addWheel = (name: string, x: number, z: number, strutHeight: number): void => {
    const leg = MeshBuilder.CreateCylinder(`${name}-leg`, { height: strutHeight, diameter: 0.13, tessellation: 10 }, scene);
    leg.position = new Vector3(x, -1.05 - strutHeight / 2, z);
    leg.parent = gear;
    leg.material = strut;
    const wheel = MeshBuilder.CreateTorus(`${name}-wheel`, { diameter: 0.66, thickness: 0.14, tessellation: 14 }, scene);
    wheel.rotation.z = Math.PI / 2;
    // The wheel's lowest point meets the FDM's 2.48 m visual ground offset.
    wheel.position = new Vector3(x, -2.15, z);
    wheel.parent = gear;
    wheel.material = tyre;
  };
  addWheel("nose-gear", 0, 6.55, 0.92);
  addWheel("port-main-gear", -1.48, -2.02, 0.62);
  addWheel("starboard-main-gear", 1.48, -2.02, 0.62);
  return gear;
}

function createBuccaneerAirframe(scene: Scene): TransformNode {
  const aircraft = new TransformNode("buccaneer-s2-exterior", scene);
  const paint = new PBRMaterial("aircraft-paint", scene);
  paint.albedoColor = new Color3(0.205, 0.275, 0.285);
  paint.metallic = 0.12;
  paint.roughness = 0.68;
  paint.backFaceCulling = false;
  const underside = new PBRMaterial("aircraft-underside", scene);
  underside.albedoColor = new Color3(0.082, 0.12, 0.125);
  underside.metallic = 0.2;
  underside.roughness = 0.64;
  underside.backFaceCulling = false;
  const canopy = new PBRMaterial("tandem-canopy", scene);
  canopy.albedoColor = new Color3(0.018, 0.09, 0.105);
  canopy.metallic = 0.4;
  canopy.roughness = 0.18;
  canopy.alpha = 0.72;
  const intakeDark = new PBRMaterial("intake-dark", scene);
  intakeDark.albedoColor = new Color3(0.009, 0.014, 0.015);
  intakeDark.metallic = 0.05;
  intakeDark.roughness = 0.72;
  const exhaust = new PBRMaterial("engine-exhaust", scene);
  exhaust.albedoColor = new Color3(0.035, 0.043, 0.046);
  exhaust.metallic = 0.7;
  exhaust.roughness = 0.46;
  const tyre = new PBRMaterial("landing-gear-tyre", scene);
  tyre.albedoColor = new Color3(0.012, 0.014, 0.014);
  tyre.metallic = 0.04;
  tyre.roughness = 0.86;
  const roundelBlue = new PBRMaterial("naval-roundel-blue", scene);
  roundelBlue.albedoColor = new Color3(0.035, 0.12, 0.31);
  roundelBlue.roughness = 0.82;
  const roundelWhite = new PBRMaterial("naval-roundel-white", scene);
  roundelWhite.albedoColor = new Color3(0.78, 0.79, 0.73);
  roundelWhite.roughness = 0.82;
  const roundelRed = new PBRMaterial("naval-roundel-red", scene);
  roundelRed.albedoColor = new Color3(0.54, 0.065, 0.055);
  roundelRed.roughness = 0.82;

  // 19.45 m length and 13.38 m spread span are within the public S.2 envelope.
  // Detailed surfaces remain an original visual interpretation, not engineering data.
  createAreaRuledFuselage(scene, aircraft, paint);
  const radome = MeshBuilder.CreateSphere("pointed-radome", { diameter: 0.48, segments: 20 }, scene);
  radome.scaling = new Vector3(0.72, 0.72, 1.2);
  radome.position = new Vector3(0, -0.07, 9.42);
  radome.parent = aircraft;
  radome.material = underside;
  const cockpitWell = MeshBuilder.CreateBox("tandem-cockpit-well", { width: 1.38, height: 0.12, depth: 5.8 }, scene);
  cockpitWell.position = new Vector3(0, 1.02, 4.1);
  cockpitWell.parent = aircraft;
  cockpitWell.material = underside;
  createEllipticalLoft(scene, "single-tandem-canopy", aircraft, canopy, [
    [0.92, 0, 1.04, 0.04, 0.08], [1.65, 0, 1.33, 0.59, 0.42],
    [2.72, 0, 1.47, 0.72, 0.67], [4.1, 0, 1.48, 0.74, 0.71],
    [5.38, 0, 1.45, 0.69, 0.61], [6.45, 0, 1.22, 0.53, 0.36],
    [7.02, 0, 1.0, 0.04, 0.05],
  ]);
  const canopyBow = MeshBuilder.CreateTorus("canopy-division-bow", { diameter: 1.63, thickness: 0.07, tessellation: 32 }, scene);
  canopyBow.rotation.x = Math.PI / 2;
  canopyBow.scaling.z = 0.68;
  canopyBow.position = new Vector3(0, 1.48, 4.08);
  canopyBow.parent = aircraft;
  canopyBow.material = underside;
  for (const [name, z, diameter] of [["rear", 1.9, 1.43], ["front", 6.25, 1.15]] as const) {
    const bow = MeshBuilder.CreateTorus(`${name}-canopy-bow`, { diameter, thickness: 0.065, tessellation: 32 }, scene);
    bow.rotation.x = Math.PI / 2;
    bow.scaling.z = 0.75;
    bow.position = new Vector3(0, name === "front" ? 1.25 : 1.43, z);
    bow.parent = aircraft;
    bow.material = underside;
  }
  const windscreenFrame = MeshBuilder.CreateLines("windscreen-base-frame", {
    points: [new Vector3(-0.53, 1.13, 6.43), new Vector3(0, 1.12, 6.76), new Vector3(0.53, 1.13, 6.43)],
  }, scene);
  windscreenFrame.color = new Color3(0.075, 0.105, 0.105);
  windscreenFrame.parent = aircraft;

  createLowSweptWing(scene, "port-fixed-swept-wing", -1, paint, aircraft);
  createLowSweptWing(scene, "starboard-fixed-swept-wing", 1, paint, aircraft);
  createVerticalFin(scene, paint, aircraft);
  for (const side of [-1, 1]) {
    const fold = MeshBuilder.CreateLines(`wing-fold-seam-${side}`, {
      points: [new Vector3(side * 4.38, 0.11, 1.62), new Vector3(side * 4.38, 0.11, -1.95)],
    }, scene);
    fold.color = new Color3(0.08, 0.12, 0.12);
    fold.parent = aircraft;
    const flap = MeshBuilder.CreateLines(`inboard-flap-seam-${side}`, {
      points: [new Vector3(side * 2.43, 0.05, -1.39), new Vector3(side * 4.27, 0.12, -1.52)],
    }, scene);
    flap.color = new Color3(0.075, 0.105, 0.105);
    flap.parent = aircraft;
    const aileron = MeshBuilder.CreateLines(`outboard-aileron-seam-${side}`, {
      points: [new Vector3(side * 4.47, 0.12, -1.47), new Vector3(side * 6.48, 0.17, -1.16)],
    }, scene);
    aileron.color = new Color3(0.075, 0.105, 0.105);
    aileron.parent = aircraft;
  }
  for (const side of [-1, 1]) {
    createPlanformPrism(scene, `high-tailplane-${side}`, [
      [side * 0.14, -6.45],
      [side * 3.24, -7.02],
      [side * 3.12, -8.12],
      [side * 0.17, -7.86],
    ], side, 0.15, 2.34, paint, aircraft);
  }
  const tailplaneBullet = MeshBuilder.CreateSphere("tailplane-bullet-fairing", { diameter: 0.5, segments: 16 }, scene);
  tailplaneBullet.scaling = new Vector3(0.7, 0.65, 2.5);
  tailplaneBullet.position = new Vector3(0, 2.53, -7.72);
  tailplaneBullet.parent = aircraft;
  tailplaneBullet.material = underside;

  // The closed split airbrake forms the distinctive bullet fairing at the tail.
  for (const side of [-1, 1]) createEllipticalLoft(scene, `closed-tail-airbrake-${side}`, aircraft, paint, [
    [-10.01, side * 0.3, -0.01, 0.035, 0.05],
    [-9.53, side * 0.32, -0.01, 0.28, 0.34],
    [-8.82, side * 0.38, -0.01, 0.38, 0.42],
  ]);

  for (const side of [-1, 1]) {
    createEllipticalLoft(scene, `integrated-spey-duct-${side}`, aircraft, paint, [
      [-4.38, side * 1.62, -0.22, 0.48, 0.45],
      [-3.75, side * 1.63, -0.2, 0.66, 0.55],
      [-1.55, side * 1.69, -0.15, 0.81, 0.61],
      [0.55, side * 1.72, -0.11, 0.91, 0.69],
      [2.25, side * 1.77, -0.08, 0.94, 0.75],
      [2.9, side * 1.79, -0.08, 0.9, 0.72],
    ]);
    const intakeFace = MeshBuilder.CreateCylinder(`elliptical-intake-mouth-${side}`, { height: 0.04, diameter: 1.55, tessellation: 32 }, scene);
    intakeFace.rotation.x = Math.PI / 2;
    intakeFace.scaling = new Vector3(1.1, 0.86, 1);
    intakeFace.position = new Vector3(side * 1.79, -0.08, 2.93);
    intakeFace.parent = aircraft;
    intakeFace.material = intakeDark;
    const intakeLip = MeshBuilder.CreateTorus(`elliptical-intake-lip-${side}`, { diameter: 1.78, thickness: 0.12, tessellation: 32 }, scene);
    intakeLip.rotation.x = Math.PI / 2;
    intakeLip.scaling.z = 0.8;
    intakeLip.position = new Vector3(side * 1.79, -0.08, 2.96);
    intakeLip.parent = aircraft;
    intakeLip.material = underside;
    const nozzle = MeshBuilder.CreateCylinder(`spey-nozzle-${side}`, { height: 0.16, diameter: 0.94, tessellation: 24 }, scene);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position = new Vector3(side * 1.62, -0.22, -4.4);
    nozzle.parent = aircraft;
    nozzle.material = exhaust;
  }

  // The rotary bomb bay is a long centreline feature on the lower fuselage.
  // These seams show its envelope without implying an animated bay system.
  for (const side of [-1, 1]) {
    const bayEdge = MeshBuilder.CreateLines(`bomb-bay-edge-${side}`, {
      points: [new Vector3(side * 0.68, -0.88, 1.28), new Vector3(side * 0.74, -0.98, -1.85), new Vector3(side * 0.62, -0.86, -3.2)],
    }, scene);
    bayEdge.color = new Color3(0.035, 0.065, 0.065);
    bayEdge.parent = aircraft;
    const pylon = MeshBuilder.CreateBox(`underwing-pylon-${side}`, { width: 0.12, height: 0.34, depth: 0.9 }, scene);
    pylon.position = new Vector3(side * 3.55, -0.36, -0.25);
    pylon.parent = aircraft;
    pylon.material = underside;
    // Original geometry uses the period Royal Navy three-colour roundel as a
    // recognition cue; it does not copy any supplied illustration or serial.
    for (const [name, radius, material, offset] of [
      ["blue", 0.38, roundelBlue, 0],
      ["white", 0.25, roundelWhite, 0.008],
      ["red", 0.12, roundelRed, 0.016],
    ] as const) {
      const marking = MeshBuilder.CreateDisc(`fuselage-roundel-${side}-${name}`, { radius, tessellation: 32 }, scene);
      marking.rotation.y = side * Math.PI / 2;
      marking.position = new Vector3(side * (1.18 + offset), 0.14, 5.48);
      marking.parent = aircraft;
      marking.material = material;
      const wingMarking = MeshBuilder.CreateDisc(`wing-roundel-${side}-${name}`, { radius: radius * 1.2, tessellation: 32 }, scene);
      wingMarking.rotation.x = Math.PI / 2;
      wingMarking.position = new Vector3(side * 4.94, 0.2 + offset, -0.43);
      wingMarking.parent = aircraft;
      wingMarking.material = material;
    }
  }

  const gear = createLandingGear(scene, aircraft, underside, tyre);
  aircraft.metadata = { landingGear: gear };
  return aircraft;
}

function buildScene(engine: AbstractEngine): { scene: Scene; camera: FreeCamera; aircraft: TransformNode; radar: Mesh; bomb: Mesh; updateWorld: (x: number, z: number) => void } {
  const scene = new Scene(engine);
  scene.clearColor = new Color4(0.35, 0.48, 0.59, 1);
  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.00022;
  scene.fogColor = new Color3(0.39, 0.51, 0.58);
  const camera = new FreeCamera("chase-camera", new Vector3(0, 152, -562), scene);
  camera.fov = 0.88;
  camera.minZ = 0.2;
  camera.maxZ = 60_000;

  const sun = new DirectionalLight("dusk-sun", new Vector3(-0.45, -0.75, 0.42), scene);
  sun.position = new Vector3(70, 85, -60);
  sun.intensity = 2.25;
  sun.diffuse = new Color3(1, 0.7, 0.46);

  const skyFill = new HemisphericLight("sky-fill", new Vector3(0, 1, 0), scene);
  skyFill.diffuse = new Color3(0.5, 0.63, 0.72);
  skyFill.groundColor = new Color3(0.05, 0.09, 0.07);
  skyFill.intensity = 0.95;

  createSkyDome(scene);
  const sea = MeshBuilder.CreateGround("sea", { width: 40_000, height: 40_000, subdivisions: 16 }, scene);
  sea.position.y = -11.8;
  const seaMaterial = new PBRMaterial("sea-material", scene);
  seaMaterial.albedoColor = new Color3(0.018, 0.11, 0.15);
  seaMaterial.emissiveColor = new Color3(0.004, 0.013, 0.019);
  seaMaterial.metallic = 0.08;
  seaMaterial.roughness = 0.32;
  sea.material = seaMaterial;

  const updateTerrain = createTerrain(scene);
  createRunway(scene);
  const { radar, bomb } = createStrikeTarget(scene);
  const aircraft = createBuccaneerAirframe(scene);

  const glow = new GlowLayer("glow", scene, { mainTextureSamples: 2, blurKernelSize: 24 });
  glow.intensity = 0.32;
  const pipeline = new DefaultRenderingPipeline("cinematic-pipeline", true, scene, [camera]);
  pipeline.fxaaEnabled = true;
  pipeline.bloomEnabled = true;
  pipeline.bloomThreshold = 0.94;
  pipeline.bloomWeight = 0.06;
  pipeline.bloomKernel = 48;
  pipeline.imageProcessingEnabled = true;
  pipeline.imageProcessing.exposure = 1.08;
  pipeline.imageProcessing.contrast = 1.16;

  return { scene, camera, aircraft, radar, bomb, updateWorld: (x, z) => {
    updateTerrain(x, z);
    sea.position.x = Math.round(x / 5_000) * 5_000;
    sea.position.z = Math.round(z / 5_000) * 5_000;
  } };
}

function percentile(sorted: number[], percentileValue: number): number {
  const index = Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * percentileValue));
  return sorted[index];
}

function updateFrameReadout(engine: AbstractEngine, elapsed: number): void {
  samples.push(engine.getDeltaTime());
  if (elapsed < warmupMilliseconds || samples.length < 90) return;

  const sorted = [...samples].sort((a, b) => a - b);
  medianElement.textContent = `${percentile(sorted, 0.5).toFixed(1)} MS`;
  onePercentElement.textContent = `${percentile(sorted, 0.99).toFixed(1)} MS`;
}

function updateFlightReadout(state: FlightState): void {
  airspeedElement.textContent = `${Math.round(state.indicatedAirspeedKnots)} KIAS`;
  altitudeElement.textContent = `${Math.round(state.heightAboveGroundMeters * 3.28084)} FT`;
  loadFactorElement.textContent = `${state.loadFactor.toFixed(1)} G`;
  throttleElement.textContent = `${Math.round(state.throttle * 100)}%`;
  pitchElement.textContent = `${Math.round(state.pitchRadians * 180 / Math.PI)}°`;
  bankElement.textContent = `${Math.round(state.rollRadians * 180 / Math.PI)}°`;
  angleOfAttackElement.textContent = `${(state.angleOfAttackRadians * 180 / Math.PI).toFixed(1)}°`;
  trimElement.textContent = `${Math.round(state.pitchTrim * 100)}%`;
  pilotSpeedElement.textContent = `${Math.round(state.indicatedAirspeedKnots)} KT`;
  pilotAltitudeElement.textContent = `${Math.round(state.heightAboveGroundMeters * 3.28084)} FT AGL`;
  pilotHeadingElement.textContent = `${String(Math.round(((state.headingRadians * 180 / Math.PI) % 360 + 360) % 360)).padStart(3, "0")}°`;
  pilotVsiElement.textContent = `${state.verticalSpeedMps >= 0 ? "+" : ""}${Math.round(state.verticalSpeedMps * 196.85)} FPM`;
  pilotLoadElement.textContent = `${state.loadFactor.toFixed(1)} G`;
  pilotThrottleElement.textContent = `${Math.round(state.throttle * 100)}% PWR`;
  pilotAoAElement.textContent = `${(state.angleOfAttackRadians * 180 / Math.PI).toFixed(1)}°`;
  pilotTrimElement.textContent = `${Math.round(state.pitchTrim * 100)}%`;
  pilotAttitudeElement.textContent = `PITCH ${Math.round(state.pitchRadians * 180 / Math.PI)}° · BANK ${Math.round(state.rollRadians * 180 / Math.PI)}°`;
}

function updateMissionReadout(state: FlightState, mission: StrikeMissionState, groundHeight: (north: number, east: number) => number): void {
  if (mission.phase === "hit") {
    missionElement.textContent = "RADAR DISABLED · STRIKE COMPLETE · R RETRY";
  } else if (mission.phase === "miss") {
    missionElement.textContent = `STRIKE MISSED BY ${Math.round(mission.missDistanceMetres ?? 0)} M · R RETRY`;
  } else if (mission.phase === "falling") {
    missionElement.textContent = "WEAPON AWAY · TRACKING IMPACT";
  } else {
    const rangeMetres = Math.hypot(state.positionNed.x - STRIKE_TARGET.northMetres, state.positionNed.y - STRIKE_TARGET.eastMetres);
    const impact = predictedBombImpact(state, groundHeight);
    const error = impact ? Math.hypot(impact.x - STRIKE_TARGET.northMetres, impact.y - STRIKE_TARGET.eastMetres) : null;
    if (error !== null && error <= STRIKE_TARGET.radiusMetres) {
      missionElement.textContent = `RELEASE CUE · SPACE DROP · RADAR ${Math.round(rangeMetres)} M`;
    } else if (impact) {
      const lateral = Math.abs(impact.y - STRIKE_TARGET.eastMetres);
      const guidance = lateral > STRIKE_TARGET.radiusMetres
        ? `AIM ${Math.round(lateral)} M OFF LINE`
        : impact.x < STRIKE_TARGET.northMetres ? `IMPACT ${Math.round(STRIKE_TARGET.northMetres - impact.x)} M SHORT` : `IMPACT ${Math.round(impact.x - STRIKE_TARGET.northMetres)} M LONG`;
      missionElement.textContent = `COASTAL RADAR ${Math.round(rangeMetres)} M · ${guidance}`;
    } else {
      missionElement.textContent = `COASTAL RADAR ${Math.round(rangeMetres)} M · CLIMB FOR RELEASE`;
    }
  }
}

function updateFlightPresentation(aircraft: TransformNode, camera: FreeCamera, state: FlightState, cameraMode: number): void {
  const presentation = flightPresentation(state);
  aircraft.position.copyFromFloats(presentation.position.x, presentation.position.y, presentation.position.z);
  const forward = new Vector3(presentation.forward.x, presentation.forward.y, presentation.forward.z).normalize();
  const right = new Vector3(presentation.right.x, presentation.right.y, presentation.right.z).normalize();
  const up = new Vector3(presentation.up.x, presentation.up.y, presentation.up.z).normalize();
  // The airframe's radome is local +Z; Babylon's helper faces local -Z at its argument.
  aircraft.rotationQuaternion = Quaternion.FromLookDirectionLH(forward.scale(-1), up);
  const landingGear = aircraft.metadata?.landingGear as TransformNode | undefined;
  landingGear?.setEnabled(state.onGround);
  aircraft.setEnabled(cameraMode !== 1);
  // This camera is tied to the actual body axes, so a manoeuvre cannot render differently from the FDM.
  camera.upVector.copyFrom(cameraMode >= 2 ? Vector3.Up() : up);
  camera.fov = cameraMode >= 2 ? 0.7 : 0.88;
  if (cameraMode === 1) {
    camera.position.copyFrom(aircraft.position.add(forward.scale(5.1)).add(up.scale(1.68)));
    camera.setTarget(camera.position.add(forward.scale(1000)));
    return;
  }
  if (cameraMode === 2) {
    camera.position.copyFrom(aircraft.position.add(right.scale(25)).add(up.scale(4)).subtract(forward.scale(2)));
    camera.setTarget(aircraft.position.add(up.scale(0.4)));
    return;
  }
  if (cameraMode === 3) {
    camera.position.copyFrom(aircraft.position.add(Vector3.Up().scale(62)).subtract(forward.scale(28)));
    camera.setTarget(aircraft.position.add(forward.scale(8)));
    return;
  }
  if (cameraMode === 4) {
    camera.position.copyFrom(aircraft.position.add(forward.scale(34)).add(up.scale(4)));
    camera.setTarget(aircraft.position.add(up.scale(0.6)));
    return;
  }
  // A raised ground camera shows the real apron and runway dimensions rather
  // than filling the frame with an exaggerated foreground trapezoid.
  const groundCamera = state.onGround;
  const cameraPosition = aircraft.position
    .subtract(forward.scale(groundCamera ? 26 : 25))
    .add(up.scale(groundCamera ? 8 : 5))
    .add(right.scale(-5));
  camera.position.copyFrom(cameraPosition);
  camera.setTarget(aircraft.position
    .add(forward.scale(groundCamera ? 46 : 22))
    .add(up.scale(groundCamera ? 2 : 1)));
}

async function start(): Promise<void> {
  const { engine, backend } = await createEngine(renderCanvas);
  backendElement.textContent = backend;
  const { scene, camera, aircraft, radar, bomb, updateWorld } = buildScene(engine);
  const input = createInputCapture();
  const groundHeight = (northMetres: number, eastMetres: number) => worldGroundHeight(eastMetres, northMetres);
  const terrainEnvironment: FlightEnvironment = {
    groundHeightMetres: groundHeight,
  };
  let flightState = createFlightState();
  let remainingSimulationSeconds = 0;
  let mission = createStrikeMission();
  let cameraMode = 0;
  const startedAt = performance.now();

  engine.runRenderLoop(() => {
    const requestedStart = input.consumeStart();
    if (requestedStart) {
      flightState = createFlightState(requestedStart, requestedStart === "runway" ? RUNWAY_SURFACE_HEIGHT_METRES : 0);
      mission = createStrikeMission();
      radar.setEnabled(true);
    }
    if (input.consumeViewToggle()) cameraMode = (cameraMode + 1) % 5;
    pilotViewElement.hidden = cameraMode !== 1;
    document.body.classList.toggle("is-pilot-view", cameraMode === 1);
    const advanced = advanceFixedStep(flightState, input.controls(), remainingSimulationSeconds, engine.getDeltaTime() / 1000, terrainEnvironment);
    flightState = advanced.state;
    remainingSimulationSeconds = advanced.remainingSeconds;
    if (input.consumeRelease()) mission = releaseBomb(mission, flightState, groundHeight);
    for (let step = 0; step < advanced.steps; step += 1) mission = stepStrikeMission(mission, groundHeight, SIMULATION_STEP_SECONDS);
    bomb.setEnabled(mission.phase === "falling" && mission.bomb !== null);
    if (mission.bomb) bomb.position.copyFromFloats(mission.bomb.positionNed.y, -mission.bomb.positionNed.z, mission.bomb.positionNed.x);
    if (mission.phase === "hit") radar.setEnabled(false);
    updateWorld(flightState.positionNed.y, flightState.positionNed.x);
    updateFlightPresentation(aircraft, camera, flightState, cameraMode);
    updateFlightReadout(flightState);
    updateMissionReadout(flightState, mission, groundHeight);
    scene.render();
    updateFrameReadout(engine, performance.now() - startedAt);
  });

  window.addEventListener("resize", () => engine.resize());
  startupElement.classList.add("is-hidden");
}

void start().catch((error: unknown) => {
  console.error(error);
  startupElement.textContent = "RENDERER INITIALISATION FAILED";
});
