import {
  AbstractEngine,
  ArcRotateCamera,
  Color3,
  Color4,
  DirectionalLight,
  Engine,
  GlowLayer,
  HemisphericLight,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  Scene,
  StandardMaterial,
  TransformNode,
  Vector3,
  VertexData,
} from "@babylonjs/core";
import { WebGPUEngine } from "@babylonjs/core/Engines/webgpuEngine";
import { DefaultRenderingPipeline } from "@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline";
import { advanceFixedStep, createFlightState, neutralControls, type FlightControls, type FlightState } from "./simulation";
import "./style.css";

const canvas = document.querySelector<HTMLCanvasElement>("#renderCanvas");
const backendReadout = document.querySelector<HTMLElement>("#backend");
const medianReadout = document.querySelector<HTMLElement>("#median");
const onePercentReadout = document.querySelector<HTMLElement>("#onePercent");
const airspeedReadout = document.querySelector<HTMLElement>("#airspeed");
const altitudeReadout = document.querySelector<HTMLElement>("#altitude");
const loadFactorReadout = document.querySelector<HTMLElement>("#loadFactor");
const throttleReadout = document.querySelector<HTMLElement>("#throttle");
const startup = document.querySelector<HTMLElement>("#startup");

if (!canvas || !backendReadout || !medianReadout || !onePercentReadout || !airspeedReadout || !altitudeReadout || !loadFactorReadout || !throttleReadout || !startup) {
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
const startupElement = startup;

const warmupMilliseconds = 10_000;
const samples: number[] = [];

function createInputCapture(): { controls: () => FlightControls; consumeReset: () => boolean } {
  const pressed = new Set<string>();
  let resetQueued = false;
  const relevantCodes = new Set(["KeyW", "KeyS", "KeyA", "KeyD", "KeyQ", "KeyE", "KeyR", "KeyF", "Backspace"]);

  window.addEventListener("keydown", (event) => {
    if (!relevantCodes.has(event.code)) return;
    event.preventDefault();
    if (event.code === "Backspace") resetQueued = true;
    else pressed.add(event.code);
  });
  window.addEventListener("keyup", (event) => pressed.delete(event.code));
  window.addEventListener("blur", () => pressed.clear());

  const axis = (positive: string, negative: string): number => Number(pressed.has(positive)) - Number(pressed.has(negative));
  return {
    controls: () => ({
      pitch: axis("KeyW", "KeyS"),
      roll: axis("KeyD", "KeyA"),
      yaw: axis("KeyE", "KeyQ"),
      throttle: axis("KeyR", "KeyF"),
    }),
    consumeReset: () => {
      const requested = resetQueued;
      resetQueued = false;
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

function terrainHeight(x: number, z: number): number {
  const coastShelf = Math.max(0, (z + 25) / 150);
  const ridge = Math.sin(x * 0.06) * 3 + Math.cos(z * 0.08) * 2;
  const headland = Math.exp(-((x - 35) ** 2 + (z - 55) ** 2) / 2200) * 23;
  return Math.max(-2.2, coastShelf * 2.2 + ridge + headland - 2.4);
}

function createTerrain(scene: Scene): Mesh {
  const mesh = new Mesh("coastal-range", scene);
  const size = 260;
  const divisions = 82;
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
  const runway = MeshBuilder.CreateBox("runway", { width: 14, height: 0.3, depth: 112 }, scene);
  runway.position = new Vector3(-22, terrainHeight(-22, -5) + 0.1, -5);
  runway.rotation.y = -0.08;
  runway.material = standardMaterial(scene, "runway-material", new Color3(0.045, 0.055, 0.057));

  const centerLine = standardMaterial(scene, "runway-line", new Color3(0.9, 0.75, 0.46), new Color3(0.1, 0.07, 0.02));
  for (let i = -44; i <= 44; i += 11) {
    const mark = MeshBuilder.CreateBox(`runway-mark-${i}`, { width: 0.42, height: 0.05, depth: 5 }, scene);
    mark.position = new Vector3(-22 + Math.sin(-0.08) * i, terrainHeight(-22, i - 5) + 0.31, i - 5);
    mark.rotation.y = -0.08;
    mark.material = centerLine;
  }
}

function createRangeStructures(scene: Scene): void {
  const concrete = standardMaterial(scene, "structure-concrete", new Color3(0.17, 0.2, 0.2));
  const light = standardMaterial(scene, "range-light", new Color3(0.05, 0.05, 0.03), new Color3(1, 0.24, 0.04));

  for (let i = 0; i < 18; i += 1) {
    const angle = i * 0.91;
    const radius = 44 + (i % 4) * 10;
    const x = Math.cos(angle) * radius + 25;
    const z = Math.sin(angle) * radius + 27;
    const height = 4 + (i % 5) * 2.6;
    const structure = MeshBuilder.CreateBox(`range-building-${i}`, { width: 3.5 + (i % 3) * 2, height, depth: 3.5 + (i % 2) * 2 }, scene);
    structure.position = new Vector3(x, terrainHeight(x, z) + height / 2, z);
    structure.material = concrete;
  }

  for (const [x, z] of [[-30, -61], [-30, 48], [-14, -61], [-14, 48]] as const) {
    const beacon = MeshBuilder.CreateSphere(`beacon-${x}-${z}`, { diameter: 0.72, segments: 10 }, scene);
    beacon.position = new Vector3(x, terrainHeight(x, z) + 0.8, z);
    beacon.material = light;
  }
}

function createAircraftProxy(scene: Scene): TransformNode {
  const aircraft = new TransformNode("original-strike-aircraft-proxy", scene);
  aircraft.position = new Vector3(2, 9, 5);
  aircraft.rotation = new Vector3(0.03, -0.38, 0.02);

  const metal = new PBRMaterial("aircraft-paint", scene);
  metal.albedoColor = new Color3(0.08, 0.13, 0.15);
  metal.metallic = 0.74;
  metal.roughness = 0.32;

  const canopy = new PBRMaterial("canopy", scene);
  canopy.albedoColor = new Color3(0.015, 0.055, 0.075);
  canopy.metallic = 0.25;
  canopy.roughness = 0.1;

  const fuselage = MeshBuilder.CreateCylinder("fuselage", { height: 15, diameter: 2.25, tessellation: 24 }, scene);
  fuselage.rotation.z = Math.PI / 2;
  fuselage.parent = aircraft;
  fuselage.material = metal;

  const nose = MeshBuilder.CreateSphere("nose", { diameter: 2.3, segments: 20 }, scene);
  nose.scaling = new Vector3(1.55, 0.72, 0.72);
  nose.position.x = 7.1;
  nose.parent = aircraft;
  nose.material = metal;

  const wing = MeshBuilder.CreateBox("swept-wing", { width: 11.5, height: 0.24, depth: 4.3 }, scene);
  wing.position = new Vector3(-0.8, -0.1, 0);
  wing.rotation.y = 0.42;
  wing.parent = aircraft;
  wing.material = metal;

  const tailplane = MeshBuilder.CreateBox("tailplane", { width: 5.4, height: 0.16, depth: 1.5 }, scene);
  tailplane.position = new Vector3(-6.1, 0.45, 0);
  tailplane.parent = aircraft;
  tailplane.material = metal;

  const fin = MeshBuilder.CreateBox("tail-fin", { width: 2.1, height: 2.7, depth: 0.25 }, scene);
  fin.position = new Vector3(-5.8, 1.45, 0);
  fin.parent = aircraft;
  fin.material = metal;

  const canopyMesh = MeshBuilder.CreateSphere("canopy-shell", { diameter: 1.45, segments: 16 }, scene);
  canopyMesh.scaling = new Vector3(1.8, 0.72, 0.62);
  canopyMesh.position = new Vector3(2.2, 0.92, 0);
  canopyMesh.parent = aircraft;
  canopyMesh.material = canopy;

  const exhaust = standardMaterial(scene, "exhaust", new Color3(0.03, 0.04, 0.05), new Color3(1, 0.1, 0.01));
  for (const z of [-0.55, 0.55]) {
    const nozzle = MeshBuilder.CreateCylinder(`nozzle-${z}`, { height: 0.4, diameter: 0.52, tessellation: 16 }, scene);
    nozzle.rotation.z = Math.PI / 2;
    nozzle.position = new Vector3(-7.55, -0.08, z);
    nozzle.parent = aircraft;
    nozzle.material = exhaust;
  }

  return aircraft;
}

function buildScene(engine: AbstractEngine): { scene: Scene; camera: ArcRotateCamera; aircraft: TransformNode } {
  const scene = new Scene(engine);
  scene.clearColor = new Color4(0.042, 0.105, 0.16, 1);
  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.006;
  scene.fogColor = new Color3(0.18, 0.25, 0.28);

  const camera = new ArcRotateCamera("test-camera", -1.88, 1.14, 47, new Vector3(0, 6, 3), scene);
  camera.lowerRadiusLimit = 19;
  camera.upperRadiusLimit = 88;
  camera.lowerBetaLimit = 0.34;
  camera.upperBetaLimit = 1.42;
  camera.wheelDeltaPercentage = 0.012;
  camera.attachControl(renderCanvas, true);
  renderCanvas.addEventListener("dblclick", () => camera.setPosition(new Vector3(-30, 22, -35)));

  const sun = new DirectionalLight("dusk-sun", new Vector3(-0.45, -0.75, 0.42), scene);
  sun.position = new Vector3(70, 85, -60);
  sun.intensity = 2.1;
  sun.diffuse = new Color3(1, 0.48, 0.22);

  const skyFill = new HemisphericLight("sky-fill", new Vector3(0, 1, 0), scene);
  skyFill.diffuse = new Color3(0.29, 0.47, 0.61);
  skyFill.groundColor = new Color3(0.08, 0.1, 0.08);
  skyFill.intensity = 0.56;

  const sea = MeshBuilder.CreateGround("sea", { width: 680, height: 680, subdivisions: 4 }, scene);
  sea.position.y = -2.8;
  const seaMaterial = new PBRMaterial("sea-material", scene);
  seaMaterial.albedoColor = new Color3(0.02, 0.1, 0.14);
  seaMaterial.metallic = 0.22;
  seaMaterial.roughness = 0.22;
  sea.material = seaMaterial;

  createTerrain(scene);
  createRunway(scene);
  createRangeStructures(scene);
  const aircraft = createAircraftProxy(scene);

  const glow = new GlowLayer("glow", scene, { mainTextureSamples: 2, blurKernelSize: 24 });
  glow.intensity = 0.32;
  const pipeline = new DefaultRenderingPipeline("cinematic-pipeline", true, scene, [camera]);
  pipeline.fxaaEnabled = true;
  pipeline.bloomEnabled = true;
  pipeline.bloomThreshold = 0.82;
  pipeline.bloomWeight = 0.14;
  pipeline.bloomKernel = 48;
  pipeline.imageProcessingEnabled = true;
  pipeline.imageProcessing.exposure = 1.14;
  pipeline.imageProcessing.contrast = 1.18;

  return { scene, camera, aircraft };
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
  altitudeElement.textContent = `${Math.round(state.position.y)} FT`;
  loadFactorElement.textContent = `${state.loadFactor.toFixed(1)} G`;
  throttleElement.textContent = `${Math.round(state.throttle * 100)}%`;
}

function updateFlightPresentation(aircraft: TransformNode, camera: ArcRotateCamera, state: FlightState): void {
  aircraft.position.copyFromFloats(state.position.x, state.position.y, state.position.z);
  aircraft.rotation.copyFromFloats(-state.pitchRadians, -state.headingRadians, state.rollRadians);
  camera.setTarget(aircraft.position.add(new Vector3(0, 1.2, 0)));
}

async function start(): Promise<void> {
  const { engine, backend } = await createEngine(renderCanvas);
  backendElement.textContent = backend;
  const { scene, camera, aircraft } = buildScene(engine);
  const input = createInputCapture();
  let flightState = createFlightState();
  let remainingSimulationSeconds = 0;
  const startedAt = performance.now();

  engine.runRenderLoop(() => {
    if (input.consumeReset()) flightState = createFlightState();
    const advanced = advanceFixedStep(flightState, input.controls() ?? neutralControls, remainingSimulationSeconds, engine.getDeltaTime() / 1000);
    flightState = advanced.state;
    remainingSimulationSeconds = advanced.remainingSeconds;
    updateFlightPresentation(aircraft, camera, flightState);
    updateFlightReadout(flightState);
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
