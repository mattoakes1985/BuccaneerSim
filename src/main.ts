import {
  AbstractEngine,
  AbstractMesh,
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
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import "@babylonjs/loaders/glTF/2.0";
import { WebGPUEngine } from "@babylonjs/core/Engines/webgpuEngine";
import { DefaultRenderingPipeline } from "@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline";
import {
  advanceFixedStep,
  createFlightState,
  flightPresentation,
  FLAP_SETTINGS,
  SIMULATION_STEP_SECONDS,
  selectConfiguration,
  type FlightControls,
  type FlightEnvironment,
  type FlightStart,
  type FlightState,
} from "./simulation";
import { keyboardAxisTargets } from "./controlMap";
import { STRIKE_TARGET, createStrikeMission, predictedBombImpact, releaseBomb, stepStrikeMission, type StrikeMissionState } from "./strikeMission";
import { RUNWAY_END_NORTH, RUNWAY_HALF_WIDTH_METRES, RUNWAY_START_NORTH, RUNWAY_SURFACE_HEIGHT_METRES, TERRAIN_TILE_METRES, terrainHeight, worldGroundHeight } from "./coastalWorld";
import { createPilotCockpit } from "./cockpit";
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
const configurationReadout = document.querySelector<HTMLElement>("#configuration");
const massReadout = document.querySelector<HTMLElement>("#mass");

if (!canvas || !backendReadout || !medianReadout || !onePercentReadout || !airspeedReadout || !altitudeReadout || !loadFactorReadout || !throttleReadout || !pitchReadout || !bankReadout || !angleOfAttackReadout || !trimReadout || !missionReadout || !startup || !configurationReadout || !massReadout) {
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
const configurationElement = configurationReadout;
const massElement = massReadout;

const warmupMilliseconds = 10_000;
const samples: number[] = [];

const CONFIGURATION_KEYS = ["KeyG", "KeyF", "KeyV", "KeyB", "KeyX"];

function applySelection(state: FlightState, code: string): FlightState {
  if (code === "KeyG") return selectConfiguration(state, { gearDown: !state.gearDown });
  if (code === "KeyF") return selectConfiguration(state, { flapSetting: state.flapSetting + 1 });
  if (code === "KeyV") return selectConfiguration(state, { flapSetting: state.flapSetting - 1 });
  if (code === "KeyB") return selectConfiguration(state, { blow: !state.blow });
  return selectConfiguration(state, { airbrake: !state.airbrake });
}

function createInputCapture(): { controls: () => FlightControls; consumeStart: () => FlightStart | undefined; consumeViewToggle: () => boolean; consumeRelease: () => boolean; consumeSelections: () => string[] } {
  let selectionQueue: string[] = [];
  const pressed = new Set<string>();
  let startQueued: FlightStart | undefined;
  let viewToggleQueued = false;
  let releaseQueued = false;
  let lastSampleSeconds = performance.now() / 1000;
  const keyboardAxes = { pitch: 0, roll: 0, yaw: 0 };
  const relevantCodes = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Equal", "Minus", "NumpadAdd", "NumpadSubtract", "Comma", "Period", "KeyW", "KeyA", "KeyD", "BracketLeft", "BracketRight", "KeyC", "KeyR", "KeyT", "Space", ...CONFIGURATION_KEYS]);

  window.addEventListener("keydown", (event) => {
    if (!relevantCodes.has(event.code)) return;
    event.preventDefault();
    if (event.code === "KeyR") startQueued = "airborne";
    else if (event.code === "KeyT") startQueued = "runway";
    else if (event.code === "KeyC" && !event.repeat) viewToggleQueued = true;
    else if (event.code === "Space" && !event.repeat) releaseQueued = true;
    else if (CONFIGURATION_KEYS.includes(event.code)) { if (!event.repeat) selectionQueue.push(event.code); }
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
    consumeSelections: () => {
      const queued = selectionQueue;
      selectionQueue = [];
      return queued;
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

// Licensed model: "Buccaneer" by manilov.ap, CC BY 4.0. See public/models/CREDITS.md.
const AIRFRAME_URL = "/models/buccaneer-manilov.glb";
// The source file is yawed 45 degrees; these place it on the flight model's body origin.
const AIRFRAME_YAW = -Math.PI / 4;
const AIRFRAME_OFFSET = new Vector3(0, -0.05, -0.75);
const GEAR_MESHES = /^(BUCCMPLA|BUCCGOMA|Object01|Object04|Object05)/;

async function loadBuccaneerAirframe(scene: Scene): Promise<TransformNode> {
  const aircraft = new TransformNode("buccaneer-exterior", scene);
  const mount = new TransformNode("buccaneer-model-mount", scene);
  const container = await LoadAssetContainerAsync(AIRFRAME_URL, scene);
  container.addAllToScene();
  for (const node of container.rootNodes) node.parent = mount;
  mount.rotation.y = AIRFRAME_YAW;
  mount.position.copyFrom(AIRFRAME_OFFSET);
  mount.parent = aircraft;
  const gearMeshes = container.meshes.filter((mesh) => GEAR_MESHES.test(mesh.name));
  aircraft.metadata = { gearMeshes };
  return aircraft;
}

async function buildScene(engine: AbstractEngine): Promise<{ scene: Scene; camera: FreeCamera; aircraft: TransformNode; radar: Mesh; bomb: Mesh; updateWorld: (x: number, z: number) => void }> {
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
  const aircraft = await loadBuccaneerAirframe(scene);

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
  const moving = (position: number, selected: boolean): string => Math.abs(position - (selected ? 1 : 0)) > 0.01 ? "…" : "";
  configurationElement.textContent = [
    `GEAR ${state.gearDown ? "DN" : "UP"}${moving(state.gearPosition, state.gearDown)}`,
    `FLAP ${FLAP_SETTINGS[state.flapSetting].name}${Math.abs(state.flapPosition - state.flapSetting) > 0.01 ? "…" : ""}`,
    `BLOW ${state.blow ? "ON" : "OFF"}`,
    `BRAKE ${state.airbrake ? "OUT" : "IN"}`,
  ].join(" · ");
  massElement.textContent = `${Math.round(state.massKg * 2.20462 / 100) * 100} LB`;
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
  for (const mesh of (aircraft.metadata?.gearMeshes ?? []) as AbstractMesh[]) mesh.setEnabled(state.gearPosition > 0.5);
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
    camera.position.copyFrom(aircraft.position.add(right.scale(25)).add(up.scale(1)).subtract(forward.scale(2)));
    camera.setTarget(aircraft.position.add(up.scale(0.4)));
    return;
  }
  if (cameraMode === 3) {
    camera.position.copyFrom(aircraft.position.add(Vector3.Up().scale(40)).subtract(forward.scale(12)));
    camera.setTarget(aircraft.position);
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
  const { scene, camera, aircraft, radar, bomb, updateWorld } = await buildScene(engine);
  const pilotCockpit = createPilotCockpit(scene, camera);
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
    document.body.classList.toggle("is-pilot-view", cameraMode === 1);
    pilotCockpit.root.setEnabled(cameraMode === 1);
    for (const code of input.consumeSelections()) flightState = applySelection(flightState, code);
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
    pilotCockpit.update(flightState);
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
