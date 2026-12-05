import {
  AbstractEngine,
  Color3,
  Color4,
  DirectionalLight,
  Engine,
  FreeCamera,
  GlowLayer,
  HemisphericLight,
  Layer,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  Quaternion,
  Scene,
  StandardMaterial,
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
  type FlightControls,
  type FlightEnvironment,
  type FlightStart,
  type FlightState,
} from "./simulation";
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

if (!canvas || !backendReadout || !medianReadout || !onePercentReadout || !airspeedReadout || !altitudeReadout || !loadFactorReadout || !throttleReadout || !pitchReadout || !bankReadout || !angleOfAttackReadout || !trimReadout || !missionReadout || !startup) {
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

const warmupMilliseconds = 10_000;
const samples: number[] = [];

function createInputCapture(): { controls: () => FlightControls; consumeStart: () => FlightStart | undefined } {
  const pressed = new Set<string>();
  let startQueued: FlightStart | undefined;
  const relevantCodes = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Equal", "Minus", "NumpadAdd", "NumpadSubtract", "Comma", "Period", "KeyW", "KeyS", "KeyA", "KeyD", "BracketLeft", "BracketRight", "Space", "KeyR", "KeyT"]);

  window.addEventListener("keydown", (event) => {
    if (!relevantCodes.has(event.code)) return;
    event.preventDefault();
    if (event.code === "KeyR") startQueued = "airborne";
    else if (event.code === "KeyT") startQueued = "runway";
    else pressed.add(event.code);
  });
  window.addEventListener("keyup", (event) => pressed.delete(event.code));
  window.addEventListener("blur", () => pressed.clear());

  const axis = (positive: string, negative: string): number => Number(pressed.has(positive)) - Number(pressed.has(negative));
  return {
    controls: () => ({
      pitch: axis("ArrowUp", "ArrowDown"),
      roll: axis("ArrowRight", "ArrowLeft"),
      yaw: axis("Period", "Comma") || axis("KeyD", "KeyA"),
      throttle: axis("Equal", "Minus") || axis("NumpadAdd", "NumpadSubtract") || axis("KeyW", "KeyS"),
      brakes: Number(pressed.has("Space")),
      pitchTrim: axis("BracketRight", "BracketLeft"),
    }),
    consumeStart: () => {
      const requested = startQueued;
      startQueued = undefined;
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

const runwayHalfWidthMetres = 14;
const runwayStartZ = -720;
const runwayEndZ = 100;
const runwayTerrainHeightMetres = -5;
const runwaySurfaceHeightMetres = runwayTerrainHeightMetres + 0.25;

function terrainHeight(x: number, z: number): number {
  if (Math.abs(x) <= runwayHalfWidthMetres + 22 && z >= runwayStartZ && z <= runwayEndZ) return runwayTerrainHeightMetres;
  const coastalRise = Math.max(0, (z + 180) / 460) * 16;
  const ridge = Math.sin(x * 0.012) * 5 + Math.cos(z * 0.017) * 3;
  const headland = Math.exp(-((x - 180) ** 2 + (z - 250) ** 2) / 90_000) * 38;
  return Math.max(-5, coastalRise + ridge + headland - 11);
}

function runwayHeight(x: number, z: number): number {
  return Math.abs(x) <= runwayHalfWidthMetres && z >= runwayStartZ && z <= runwayEndZ
    ? runwaySurfaceHeightMetres
    : Number.NEGATIVE_INFINITY;
}

function worldGroundHeight(x: number, z: number): number {
  return Math.max(terrainHeight(x, z), runwayHeight(x, z));
}

function createTerrain(scene: Scene): Mesh {
  const mesh = new Mesh("coastal-range", scene);
  const size = 1_600;
  const divisions = 96;
  const step = size / divisions;
  const positions: number[] = [];
  const indices: number[] = [];
  const colors: number[] = [];

  for (let zIndex = 0; zIndex <= divisions; zIndex += 1) {
    for (let xIndex = 0; xIndex <= divisions; xIndex += 1) {
      const x = -size / 2 + xIndex * step;
      const z = -size / 2 + zIndex * step;
      const height = terrainHeight(x, z);
      const altitudeTint = Math.min(1, Math.max(0, (height + 2) / 26));
      positions.push(x, height, z);
      colors.push(0.13 + altitudeTint * 0.13, 0.19 + altitudeTint * 0.13, 0.15 + altitudeTint * 0.08, 1);
    }
  }

  for (let zIndex = 0; zIndex < divisions; zIndex += 1) {
    for (let xIndex = 0; xIndex < divisions; xIndex += 1) {
      const a = zIndex * (divisions + 1) + xIndex;
      const b = a + 1;
      const c = a + divisions + 1;
      indices.push(a, c, b, b, c, c + 1);
    }
  }

  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  data.colors = colors;
  data.applyToMesh(mesh);
  mesh.refreshBoundingInfo();
  mesh.convertToFlatShadedMesh();

  const material = new StandardMaterial("terrain-material", scene);
  material.diffuseColor = new Color3(0.2, 0.29, 0.2);
  material.specularColor = Color3.Black();
  mesh.material = material;
  return mesh;
}

function standardMaterial(scene: Scene, name: string, color: Color3, emissive?: Color3): StandardMaterial {
  const material = new StandardMaterial(name, scene);
  material.diffuseColor = color;
  material.specularColor = Color3.Black();
  material.emissiveColor = emissive ?? Color3.Black();
  return material;
}

function createRunway(scene: Scene): void {
  const runwayLength = runwayEndZ - runwayStartZ;
  const runway = MeshBuilder.CreateBox("runway", { width: runwayHalfWidthMetres * 2, height: 0.3, depth: runwayLength }, scene);
  runway.position = new Vector3(0, runwaySurfaceHeightMetres - 0.15, (runwayStartZ + runwayEndZ) / 2);
  runway.material = standardMaterial(scene, "runway-material", new Color3(0.045, 0.055, 0.057));

  const centerLine = standardMaterial(scene, "runway-line", new Color3(0.9, 0.75, 0.46), new Color3(0.1, 0.07, 0.02));
  for (let i = runwayStartZ + 30; i <= runwayEndZ - 30; i += 36) {
    const mark = MeshBuilder.CreateBox(`runway-mark-${i}`, { width: 0.8, height: 0.05, depth: 12 }, scene);
    mark.position = new Vector3(0, runwaySurfaceHeightMetres + 0.05, i);
    mark.material = centerLine;
  }
}

function createNavigationGate(scene: Scene): Vector3 {
  const position = new Vector3(0, 108, 220);
  const gateMaterial = standardMaterial(scene, "nav-gate", new Color3(0.06, 0.07, 0.06), new Color3(0.9, 0.25, 0.03));
  const ring = MeshBuilder.CreateTorus("navigation-gate", { diameter: 92, thickness: 2.2, tessellation: 48 }, scene);
  ring.position = position;
  ring.material = gateMaterial;
  return position;
}

function createWing(scene: Scene, name: string, side: number, material: PBRMaterial, parent: TransformNode): Mesh {
  const mesh = new Mesh(name, scene);
  const rootFront = 4.7;
  const rootRear = -5.3;
  const tipFront = 1.6;
  const tipRear = -3.15;
  const root = 0.82 * side;
  const tip = 8.25 * side;
  const thickness = 0.16;
  const points = [[root, rootFront], [tip, tipFront], [tip, tipRear], [root, rootRear]];
  const positions: number[] = [];
  for (const y of [thickness, -thickness]) for (const [x, z] of points) positions.push(x, y, z);
  const indices = [0, 1, 2, 0, 2, 3, 7, 6, 5, 7, 5, 4, 0, 4, 5, 0, 5, 1, 1, 5, 6, 1, 6, 2, 2, 6, 7, 2, 7, 3, 3, 7, 4, 3, 4, 0];
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  data.applyToMesh(mesh);
  mesh.parent = parent;
  mesh.material = material;
  return mesh;
}

function createAircraftProxy(scene: Scene): TransformNode {
  const aircraft = new TransformNode("original-naval-strike-aircraft", scene);
  const paint = new PBRMaterial("aircraft-paint", scene);
  paint.albedoColor = new Color3(0.23, 0.31, 0.32);
  paint.metallic = 0.58;
  paint.roughness = 0.41;
  const underside = new PBRMaterial("aircraft-underside", scene);
  underside.albedoColor = new Color3(0.11, 0.15, 0.16);
  underside.metallic = 0.42;
  underside.roughness = 0.56;
  const canopy = new PBRMaterial("canopy", scene);
  canopy.albedoColor = new Color3(0.025, 0.12, 0.16);
  canopy.metallic = 0.55;
  canopy.roughness = 0.12;
  canopy.alpha = 0.82;

  const fuselage = MeshBuilder.CreateCylinder("fuselage", { height: 22, diameter: 2.75, tessellation: 32 }, scene);
  fuselage.rotation.x = Math.PI / 2;
  fuselage.parent = aircraft;
  fuselage.material = paint;
  const radome = MeshBuilder.CreateSphere("radome", { diameter: 2.7, segments: 24 }, scene);
  radome.scaling = new Vector3(0.76, 0.76, 2.0);
  radome.position.z = 11.0;
  radome.parent = aircraft;
  radome.material = underside;
  const canopyMesh = MeshBuilder.CreateSphere("tandem-canopy", { diameter: 1.6, segments: 20 }, scene);
  canopyMesh.scaling = new Vector3(0.75, 0.7, 2.6);
  canopyMesh.position = new Vector3(0, 1.22, 3.4);
  canopyMesh.parent = aircraft;
  canopyMesh.material = canopy;

  createWing(scene, "port-variable-sweep-wing", -1, paint, aircraft);
  createWing(scene, "starboard-variable-sweep-wing", 1, paint, aircraft);
  const tailplane = MeshBuilder.CreateBox("tailplane", { width: 8.8, height: 0.18, depth: 3.2 }, scene);
  tailplane.position = new Vector3(0, 0.4, -8.5);
  tailplane.parent = aircraft;
  tailplane.material = paint;
  const fin = MeshBuilder.CreateBox("single-tail-fin", { width: 0.28, height: 4.2, depth: 4.4 }, scene);
  fin.position = new Vector3(0, 2.1, -7.2);
  fin.rotation.x = -0.26;
  fin.parent = aircraft;
  fin.material = paint;

  const intake = standardMaterial(scene, "intake-dark", new Color3(0.025, 0.034, 0.035));
  const exhaust = standardMaterial(scene, "engine-exhaust", new Color3(0.04, 0.045, 0.05), new Color3(0.7, 0.07, 0.01));
  for (const side of [-1, 1]) {
    const intakePod = MeshBuilder.CreateCylinder(`side-intake-${side}`, { height: 7.4, diameter: 1.32, tessellation: 20 }, scene);
    intakePod.rotation.x = Math.PI / 2;
    intakePod.position = new Vector3(side * 1.86, -0.18, -0.15);
    intakePod.parent = aircraft;
    intakePod.material = paint;
    const intakeFace = MeshBuilder.CreateDisc(`intake-face-${side}`, { radius: 0.52, tessellation: 20 }, scene);
    intakeFace.rotation.x = Math.PI / 2;
    intakeFace.position = new Vector3(side * 1.86, -0.18, 3.59);
    intakeFace.parent = aircraft;
    intakeFace.material = intake;
    const nozzle = MeshBuilder.CreateCylinder(`nozzle-${side}`, { height: 0.6, diameter: 0.74, tessellation: 16 }, scene);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position = new Vector3(side * 0.83, -0.12, -11.15);
    nozzle.parent = aircraft;
    nozzle.material = exhaust;
  }
  return aircraft;
}

function buildScene(engine: AbstractEngine): { scene: Scene; camera: FreeCamera; aircraft: TransformNode; gate: Vector3 } {
  const scene = new Scene(engine);
  scene.clearColor = new Color4(0.35, 0.48, 0.59, 1);
  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.00042;
  scene.fogColor = new Color3(0.39, 0.51, 0.58);
  const atmosphere = new Layer("coastal-atmosphere", "/assets/coastal-atmosphere-v1.png", scene, true);
  atmosphere.color = new Color4(0.96, 0.98, 1, 1);

  const camera = new FreeCamera("chase-camera", new Vector3(0, 152, -562), scene);
  camera.fov = 0.88;
  camera.minZ = 0.2;

  const sun = new DirectionalLight("dusk-sun", new Vector3(-0.45, -0.75, 0.42), scene);
  sun.position = new Vector3(70, 85, -60);
  sun.intensity = 2.25;
  sun.diffuse = new Color3(1, 0.7, 0.46);

  const skyFill = new HemisphericLight("sky-fill", new Vector3(0, 1, 0), scene);
  skyFill.diffuse = new Color3(0.5, 0.63, 0.72);
  skyFill.groundColor = new Color3(0.05, 0.09, 0.07);
  skyFill.intensity = 0.95;

  const sea = MeshBuilder.CreateGround("sea", { width: 3_600, height: 3_600, subdivisions: 4 }, scene);
  sea.position.y = -5.4;
  const seaMaterial = new PBRMaterial("sea-material", scene);
  seaMaterial.albedoColor = new Color3(0.025, 0.12, 0.16);
  seaMaterial.metallic = 0.48;
  seaMaterial.roughness = 0.2;
  sea.material = seaMaterial;

  createTerrain(scene);
  createRunway(scene);
  const gate = createNavigationGate(scene);
  const aircraft = createAircraftProxy(scene);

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

  return { scene, camera, aircraft, gate };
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
  airspeedElement.textContent = `${Math.round(state.airspeedKnots)} KT`;
  altitudeElement.textContent = `${Math.round(state.heightAboveGroundMeters * 3.28084)} FT`;
  loadFactorElement.textContent = `${state.loadFactor.toFixed(1)} G`;
  throttleElement.textContent = `${Math.round(state.throttle * 100)}%`;
  pitchElement.textContent = `${Math.round(state.pitchRadians * 180 / Math.PI)}°`;
  bankElement.textContent = `${Math.round(state.rollRadians * 180 / Math.PI)}°`;
  angleOfAttackElement.textContent = `${(state.angleOfAttackRadians * 180 / Math.PI).toFixed(1)}°`;
  trimElement.textContent = `${Math.round(state.pitchTrim * 100)}%`;
}

function updateMissionReadout(state: FlightState, gate: Vector3, gatePassed: boolean): boolean {
  const position = flightPresentation(state).position;
  if (!gatePassed && Vector3.Distance(new Vector3(position.x, position.y, position.z), gate) < 55) {
    missionElement.textContent = "NAV GATE PASSED · RETURN WESTFIELD";
    return true;
  }
  if (gatePassed && position.z < -340 && position.y < 110) {
    missionElement.textContent = "RECOVERY APPROACH · WESTFIELD RUNWAY";
  } else if (!gatePassed) {
    missionElement.textContent = "NAV GATE AHEAD · HOLD LOW AND FAST";
  }
  return gatePassed;
}

function updateFlightPresentation(aircraft: TransformNode, camera: FreeCamera, state: FlightState): void {
  const presentation = flightPresentation(state);
  aircraft.position.copyFromFloats(presentation.position.x, presentation.position.y, presentation.position.z);
  const forward = new Vector3(presentation.forward.x, presentation.forward.y, presentation.forward.z).normalize();
  const right = new Vector3(presentation.right.x, presentation.right.y, presentation.right.z).normalize();
  const up = new Vector3(presentation.up.x, presentation.up.y, presentation.up.z).normalize();
  // The proxy model's radome is local +Z; Babylon's helper faces local -Z at its argument.
  aircraft.rotationQuaternion = Quaternion.FromLookDirectionLH(forward.scale(-1), up);
  // This camera is tied to the actual body axes, so a manoeuvre cannot render differently from the FDM.
  camera.upVector.copyFrom(up);
  const cameraPosition = aircraft.position.subtract(forward.scale(46)).add(up.scale(7)).add(right.scale(-6));
  camera.position.copyFrom(cameraPosition);
  camera.setTarget(aircraft.position.add(forward.scale(110)).add(up.scale(-12)));
}

async function start(): Promise<void> {
  const { engine, backend } = await createEngine(renderCanvas);
  backendElement.textContent = backend;
  const { scene, camera, aircraft, gate } = buildScene(engine);
  const input = createInputCapture();
  const terrainEnvironment: FlightEnvironment = {
    groundHeightMetres: (northMetres, eastMetres) => worldGroundHeight(eastMetres, northMetres),
  };
  let flightState = createFlightState();
  let remainingSimulationSeconds = 0;
  let gatePassed = false;
  const startedAt = performance.now();

  engine.runRenderLoop(() => {
    const requestedStart = input.consumeStart();
    if (requestedStart) {
      flightState = createFlightState(requestedStart, requestedStart === "runway" ? runwaySurfaceHeightMetres : 0);
      gatePassed = false;
    }
    const advanced = advanceFixedStep(flightState, input.controls(), remainingSimulationSeconds, engine.getDeltaTime() / 1000, terrainEnvironment);
    flightState = advanced.state;
    remainingSimulationSeconds = advanced.remainingSeconds;
    updateFlightPresentation(aircraft, camera, flightState);
    updateFlightReadout(flightState);
    gatePassed = updateMissionReadout(flightState, gate, gatePassed);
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
