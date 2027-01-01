import { isIosDevice } from "./iosSession";
import { loadAsset } from "./assetUrls";
import {
  AbstractEngine,
  Color3,
  Color4,
  DirectionalLight,
  Engine,
  FreeCamera,
  GlowLayer,
  HemisphericLight,
  Quaternion,
  Scene,
  TransformNode,
  Vector3,
} from "@babylonjs/core";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import "@babylonjs/loaders/glTF/2.0";
import { renderDensity } from "./framePacing";
import { WebGPUEngine } from "@babylonjs/core/Engines/webgpuEngine";
import { DefaultRenderingPipeline } from "@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline";
import {
  flightPresentation,
  SIMULATION_STEP_SECONDS,
  type FlightControls,
  type FlightEnvironment,
  type FlightState,
} from "./simulation";
import { createMorayTheatre } from "./morayTheatre";
import { lineText } from "./navSpeech";
import { createCallWatch, type CallWatch } from "./callStatus";
import { clearTheStart, liveBetweenFlights, newWorld, placeShips, repairShips, restoreWorld, saveWorld, strikeTarget, targetMotion } from "./morayWorld";
import { isLost, lossesFromLink, missing } from "./losses";
import { isSceneLink, readWorld, takeForgotten, writeWorld } from "./worldStore";
import { createShip } from "./vessels";
import { CRUISER_ID, type SurfaceShip } from "./sovietCruiser";
import { ARK_BUCCANEER_ID } from "./arkBuccaneer";
import { createArkBuccaneerView } from "./arkBuccaneerView";
import { catapultFree, deckAdvice, deckUse, foulDeck, type DeckUse } from "./deckTraffic";
import { createMarshal, withoutKeys, type Marshal, type Marshalling } from "./deckMarshal";
import { createPhantomPatrolView } from "./phantomPatrolView";
import type { AutonomousAircraft } from "./autonomousAircraft";
import { createSimulationSession } from "./simulationSession";
import { aircraftRegistry, DEFAULT_AIRCRAFT_ID, powerText } from "./aircraftRegistry";
import { phantomDefinition } from "./aircraftDefinitions/phantom";
import { bindPhantom, loadPhantomAirframe, PHANTOM_EYE_IN_FLIGHT, PHANTOM_NOZZLES, PHANTOM_OUTLINE, PHANTOM_RAILS, PHANTOM_WING_TIPS } from "./phantomAirframe";
import { createPhantomCockpit } from "./phantomCockpit";
import { createFighter } from "./fighter";
import { createRadarScope } from "./radarScope";
import { contactName } from "./radarPicture";
import { createMissileView } from "./missileView";
import { fighterRadioStation, flyAs } from "./radioStations";
import { BADGER_ID, isSovietAircraft } from "./badgerPatrol";
import { replaceAircraft } from "./sovietForces";
import { commandCodes, commandForCode, combineControls, type CommandSink } from "./inputCommands";
import { keyboardAxisTargets } from "./controlMap";
import { byPlot, selectedShip, shipsHit, createStores, releaseStores, strikeGuide, type Stores, type StrikeGuide } from "./stores";
import { createFlightAudio } from "./flightAudio";
import { createCrewPanel } from "./crewPanel";
import { TALKDOWN_REACH, type Steer } from "./talkdown";
import { findLanding, landingRunway, landingRunways, type LandingRunway } from "./landing";
import { createMapPanel, type MapPanel } from "./mapPanel";
import { ARK_POINT, isRaider } from "./missionChoices";
import { hostileRaider } from "./raidExercise";
import { morayTowns } from "./navChart";
import { arkReadout } from "./shipTalkdown";
import { taxiReadout } from "./parking";
import { createDeckService, serviceGuidance, servicing } from "./deckService";
import { createDeckServicePanel } from "./deckServicePanel";
import { AIRFRAME_SHIFT, AIRFRAME_YAW, travelTicks } from "./bombBay";
import { createStoreView } from "./storeView";
import { headingText } from "./navigator";
import { createWorld, loadTerrain } from "./worldView";
import { createAircraftShadow } from "./shadow";
import { bindAirframe } from "./airframe";
import { createParkedBuccaneers } from "./parked";
import { createVisitors } from "./visitors";
import { createWingVapour } from "./wingVapour";
import { createExhaust } from "./exhaust";
import { SUN_TOWARD } from "./sun";
import type { TerrainStore } from "./terrain";
import { baseVector } from "./airfieldGeometry";
import { AIR_START, BASE, RUNWAY_START, region } from "./scenario";
import { createSky, skyReflection, lightAirframe } from "./sky";
import { createAtmosphere, shadeScenery } from "./atmosphere";
import { HORIZON_COLOUR } from "./airLight";
import { pilotViewSettings } from "./cockpitLayout";
import { createPilotCockpit, type PilotCockpit, SCALE as COCKPIT_SCALE } from "./cockpit";
import { createSight } from "./sight";
import { createHead, stepHead, type HeadState } from "./headMotion";
import { ZERO_POSE, type TrackedPose } from "./headTracking";
import { createHeadTrackingService } from "./headTrackingService";
import { createHeadTrackingUi } from "./headTrackingUi";
import { apronView, createChaseState, exteriorView, stepChaseCamera, type ChaseState, type ChaseTarget } from "./chaseCamera";
import { contacts, CRUISER_TARGET, HULK, strikeName } from "./fleet";
import { judgeExercise, readMeasures } from "./measures";
import { createNews, createTaskHold, isResult, TAG, taskText, type TaskStatus } from "./taskStatus";
import { onPatrol, PATROL_POINT, type Charge } from "./airPatrol";
import { createExercise, debriefText, exerciseMarks, exerciseStatus, exerciseTask, onExercise, randomFrom, stepExercise, tasking, type Exercise, type ExerciseEvent } from "./exercise";
import { addResult, kindsFor, nextKind, record, termsFor, USUAL, type ExerciseResult } from "./exerciseResults";
import { createRangeMarks } from "./rangeView";
import { damagedFrom, damageReport } from "./airframeDamage";
import { lostText } from "./crash";
import { createGunfire } from "./gunfire";
import { createCockpitAlerts } from "./cockpitAlerts";
import { createFlakView } from "./flakView";
import { createTouchControls, isTouchDevice } from "./touch";
import { createGamepadControls } from "./gamepad";

import { carrierAction, carrierPose, DECK, overDeck, pushBack, toggleWingFold } from "./carrier";
import { createCarrierView } from "./carrierView";
import { carrierCue, guidance } from "./carrierUi";

import { defaultSea, defaultWeather, readPlan, objectives, type Objective, setPlan, type Start } from "./missions";
import { startMoray, runwayApproach, runwayReadout } from "./sortie";
import { showAreaSelect } from "./areaSelect";
import { createNavigatorSeat } from "./navigatorSeat";
import { NAV_POSES, createNavCockpit } from "./navCockpit";
import { canUseCruisePilot, createCruisePilot, hasPilotInput } from "./aiPilot";

const params = new URLSearchParams(location.search);
/** Chosen once for each page: another aircraft has its own model, cockpit and sounds, so changing it loads the page again. */
const AIRCRAFT_ID = readPlan(params).aircraft && !params.has("bench") ? phantomDefinition.id : DEFAULT_AIRCRAFT_ID;
const phantom = AIRCRAFT_ID === phantomDefinition.id;
if (phantom) flyAs(fighterRadioStation);
const { createFlightState, selectConfiguration, definition: aircraftDefinition } = aircraftRegistry.model(AIRCRAFT_ID);
const missionsEnabled = !params.has("bench");
const pilotView = pilotViewSettings(params);
const lossie = region.airfields.find((field) => field.id === "lossiemouth");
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
const fuelReadout = document.querySelector<HTMLElement>("#fuel");
const headingReadout = document.querySelector<HTMLElement>("#heading");
const baseReadout = document.querySelector<HTMLElement>("#base");

if (!canvas || !backendReadout || !medianReadout || !onePercentReadout || !airspeedReadout || !altitudeReadout || !loadFactorReadout || !throttleReadout || !pitchReadout || !bankReadout || !angleOfAttackReadout || !trimReadout || !missionReadout || !startup || !configurationReadout || !massReadout || !fuelReadout || !headingReadout || !baseReadout) {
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
const fuelElement = fuelReadout;
const headingElement = headingReadout;
const baseElement = baseReadout;

const warmupMilliseconds = 10_000;
const frameSampleCount = 120;
const samples: number[] = [];

const CONFIGURATION_KEYS = ["KeyG", "KeyF", "KeyV", "KeyB", "KeyX", "KeyZ"];

function applySelection(state: FlightState, code: string): FlightState {
  if (code === "KeyG") return selectConfiguration(state, { gearDown: !state.gearDown });
  if (code === "KeyF") return selectConfiguration(state, { flapSetting: state.flapSetting + 1 });
  if (code === "KeyV") return selectConfiguration(state, { flapSetting: state.flapSetting - 1 });
  if (code === "KeyB") return selectConfiguration(state, { blow: !state.blow });
  return selectConfiguration(state, { airbrake: !state.airbrake });
}

function createInputCapture(): { command: CommandSink; queueStart: (start: Start) => void; controls: () => FlightControls; consumeStart: () => Start | undefined; consumeViewToggle: () => boolean; consumeRelease: () => boolean; consumeHook: () => boolean; consumeSelections: () => string[] } {
  let selectionQueue: string[] = [];
  const pressed = new Set<string>();
  let startQueued: Start | undefined;
  let viewToggleQueued = false;
  let releaseQueued = false, hookQueued = false;
  let lastSampleSeconds = performance.now() / 1000;
  const keyboardAxes = { pitch: 0, roll: 0, yaw: 0 };
  const relevantCodes = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Equal", "Minus", "NumpadAdd", "NumpadSubtract", "Comma", "Period", "KeyW", "KeyA", "KeyD", "BracketLeft", "BracketRight", "KeyC", "KeyU", "KeyL", "KeyO", "Space", ...CONFIGURATION_KEYS]);

  const queueCommand: CommandSink = (command) => {
    const code = commandCodes[command];
    if (document.querySelector(".area-select")) return;
    if (command === "view") viewToggleQueued = true;
    else if (command === "release") releaseQueued = true;
    else if (command === "hook") hookQueued = true;
    else if (command === "deck" && missionsEnabled) startQueued = "deck";
    else if (command === "approach" && missionsEnabled) startQueued = "approach";
    else if (CONFIGURATION_KEYS.includes(code)) selectionQueue.push(code);
  };
  window.addEventListener("keydown", (event) => {
    if (!relevantCodes.has(event.code) || event.target instanceof HTMLInputElement || document.querySelector(".area-select")) return;
    event.preventDefault();
    const command = commandForCode(event.code);
    if (command) { if (!event.repeat) queueCommand(command); }
    else pressed.add(event.code);
  });
  window.addEventListener("keyup", (event) => pressed.delete(event.code));
  window.addEventListener("blur", () => pressed.clear());

  const moveToward = (current: number, target: number, rate: number, seconds: number): number =>
    current + Math.max(-rate * seconds, Math.min(rate * seconds, target - current));
  return {
    command: queueCommand,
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
    queueStart: (start) => { startQueued = start; },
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
    consumeHook: () => { const toggle = hookQueued; hookQueued = false; return toggle; },
    consumeRelease: () => {
      const requested = releaseQueued;
      releaseQueued = false;
      return requested;
    },
  };
}

async function createEngine(target: HTMLCanvasElement, ios: boolean): Promise<{ engine: AbstractEngine; backend: string }> {
  // Use the existing WebGL path on iOS to limit exposure to WebGPU driver failures.
  if (!ios && "gpu" in navigator) {
    try {
      const engine = new WebGPUEngine(target, { antialias: true });
      await engine.initAsync();
      return { engine, backend: "WEBGPU" };
    } catch (error) {
      console.warn("WebGPU initialisation failed; using WebGL2 fallback.", error);
    }
  }

  return { engine: new Engine(target, !ios, {
    preserveDrawingBuffer: !ios, stencil: true, loseContextOnDispose: ios,
  }), backend: "WEBGL2" };
}


// Licensed model: "Buccaneer" by manilov.ap, CC BY 4.0. See public/models/CREDITS.md.
const AIRFRAME_URL = "/models/buccaneer-rigged.glb";
// Undo the builder's centreline alignment, preserving the original nozzles and shadow.
const AIRFRAME_OFFSET = new Vector3(AIRFRAME_SHIFT * Math.cos(AIRFRAME_YAW), 0, -AIRFRAME_SHIFT * Math.sin(AIRFRAME_YAW));

async function loadBuccaneerAirframe(scene: Scene): Promise<TransformNode> {
  const aircraft = new TransformNode("buccaneer-exterior", scene);
  const mount = new TransformNode("buccaneer-model-mount", scene);
  const container = await loadAsset(AIRFRAME_URL, url => LoadAssetContainerAsync(url, scene));
  container.addAllToScene();
  for (const node of container.rootNodes) node.parent = mount;
  mount.rotation.y = AIRFRAME_YAW;
  mount.position.copyFrom(AIRFRAME_OFFSET);
  mount.parent = aircraft;
  aircraft.metadata = { container };
  return aircraft;
}

async function buildScene(engine: AbstractEngine, terrain: TerrainStore, cinematic: boolean): Promise<{ scene: Scene; camera: FreeCamera; aircraft: TransformNode; buccaneer: TransformNode; updateWorld: ReturnType<typeof createWorld>["update"]; updateShadow: (state: FlightState, marshal?: Marshal) => void; updateVisitors: (eye: Vector3) => void; air: ReturnType<typeof createAtmosphere>; environment: ReturnType<typeof skyReflection> }> {
  const scene = new Scene(engine);
  scene.clearColor = new Color4(0.35, 0.48, 0.59, 1);
  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.000032;
  scene.fogColor = new Color3(...HORIZON_COLOUR);
  const camera = new FreeCamera("chase-camera", new Vector3(0, 152, -562), scene);
  camera.fov = 0.88;
  // Depth precision at range is proportional to the near distance. Nothing is drawn closer than this:
  // the chase camera stays well back and the cockpit is enlarged to match.
  camera.minZ = missionsEnabled ? 1 : 6;
  camera.maxZ = 100_000;

  const sun = new DirectionalLight("sun", new Vector3(-SUN_TOWARD[0], -SUN_TOWARD[1], -SUN_TOWARD[2]), scene);
  sun.position = new Vector3(SUN_TOWARD[0] * 100, SUN_TOWARD[1] * 100, SUN_TOWARD[2] * 100);
  // Low winter sun: warmer and a touch stronger to make up for the grazing angle; less sky fill, so lee slopes read dark.
  sun.intensity = 2.7;
  sun.diffuse = new Color3(1, 0.86, 0.68);

  const skyFill = new HemisphericLight("sky-fill", new Vector3(0, 1, 0), scene);
  skyFill.diffuse = new Color3(0.5, 0.63, 0.72);
  skyFill.groundColor = new Color3(0.24, 0.26, 0.22);
  skyFill.intensity = 0.8;

  const scenario = readPlan(params);
  const air = createAtmosphere(scene, scenario.weather);
  air.sea = scenario.sea ?? defaultSea;
  createSky(scene, air);
  const environment = skyReflection(scene, air);
  const world = createWorld(scene, terrain, air, environment);
  // Parked aircraft and Ark Royal's own are Buccaneers, whatever the player flies.
  const [buccaneer, flown] = await Promise.all([loadBuccaneerAirframe(scene), phantom ? loadPhantomAirframe(scene) : undefined]);
  const aircraft = flown ?? buccaneer;
  buccaneer.setEnabled(!flown);
  for (const body of new Set([buccaneer, aircraft])) lightAirframe(body.metadata.container.materials, environment);
  let ship = carrierPose(0);
  const shadow = createAircraftShadow(scene, missionsEnabled ? (x,z) => overDeck(ship,z,x) ? DECK : terrain.groundHeight(x,z)
    : terrain.groundHeight, sun.direction, missionsEnabled ? air : undefined, phantom ? PHANTOM_OUTLINE : undefined);
  const carrier = missionsEnabled ? createCarrierView(scene, aircraft, air) : undefined;
  const updateShadow = (state: FlightState, marshal?: Marshal) => {
    if (carrier) {
      ship = carrierPose(state.simulationTime);
      carrier(state, marshal);
    }
    shadow(aircraft);
  };
  for (const field of region.airfields) {
    const parked = createParkedBuccaneers(scene, field, buccaneer.metadata.container, AIRFRAME_YAW, AIRFRAME_OFFSET, terrain.groundHeight);
    for (const body of parked) createAircraftShadow(scene, terrain.groundHeight, sun.direction)(body);
  }

  shadeScenery(scene.materials, air);
  const updateVisitors = createVisitors(scene, region.airfields, terrain.groundHeight, air);

  // Use the single-sample LDR scene target verified in the iPhone Lightning preview.
  const pipeline = new DefaultRenderingPipeline("cinematic-pipeline", cinematic, scene, [camera]);
  pipeline.fxaaEnabled = true;
  if (cinematic) {
    const glow = new GlowLayer("glow", scene, { mainTextureSamples: 2, blurKernelSize: 24 });
    glow.intensity = 0.32;
    // Multisampling steadies distant buildings, roads and ridge lines, which are thinner than a pixel.
    pipeline.samples = 4;
    pipeline.bloomEnabled = true;
    pipeline.bloomThreshold = 0.94;
    pipeline.bloomWeight = 0.06;
    pipeline.bloomKernel = 48;
  }
  pipeline.imageProcessingEnabled = true;
  pipeline.imageProcessing.exposure = 1.08;
  pipeline.imageProcessing.contrast = 1.16;

  return { scene, camera, aircraft, buccaneer, updateWorld: world.update, updateShadow, updateVisitors, air, environment };
}

function percentile(sorted: number[], percentileValue: number): number {
  const index = Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * percentileValue));
  return sorted[index];
}

function updateFrameReadout(engine: AbstractEngine, elapsed: number): void {
  if (elapsed < warmupMilliseconds) return;
  samples.push(engine.getDeltaTime());
  if (samples.length < frameSampleCount) return;

  samples.sort((a, b) => a - b);
  medianElement.textContent = `${percentile(samples, 0.5).toFixed(1)} MS`;
  onePercentElement.textContent = `${percentile(samples, 0.99).toFixed(1)} MS`;
  samples.length = 0;
}

function updateFlightReadout(state: FlightState, landing?: LandingRunway): void {
  airspeedElement.textContent = `${Math.round(state.indicatedAirspeedKnots)} KIAS`;
  altitudeElement.textContent = `${Math.round(state.heightAboveGroundMeters * 3.28084)} FT`;
  // The Buccaneer's are Aircrew Manual limits, clean below 0.88M up to 44,000 lb: +6.0 / -3.1 G.
  const { FLAP_SETTINGS, FUEL_CAPACITY_KG, gLimits = { high: 6, low: -3.1 }, automaticBlow } = aircraftDefinition;
  const overG = state.loadFactor > gLimits.high || state.loadFactor < gLimits.low;
  loadFactorElement.textContent = `${state.loadFactor.toFixed(1)} G${overG ? " OVER-G" : ""}`;
  loadFactorElement.classList.toggle("is-warning", overG);
  throttleElement.textContent = powerText(state);
  pitchElement.textContent = `${Math.round(state.pitchRadians * 180 / Math.PI)}°`;
  bankElement.textContent = `${Math.round(state.rollRadians * 180 / Math.PI)}°`;
  angleOfAttackElement.textContent = `${(state.angleOfAttackRadians * 180 / Math.PI).toFixed(1)}°`;
  trimElement.textContent = `${Math.round(state.pitchTrim * 100)}%`;
  const moving = (position: number, selected: boolean): string => Math.abs(position - (selected ? 1 : 0)) > 0.01 ? "…" : "";
  configurationElement.textContent = [
    `GEAR ${state.gearDown ? "DN" : "UP"}${moving(state.gearPosition, state.gearDown)}`,
    `FLAP ${FLAP_SETTINGS[state.flapSetting].name}${Math.abs(state.flapPosition - state.flapSetting) > 0.01 ? "…" : ""}`,
    ...(automaticBlow ? [] : [`BLOW ${state.blow ? "ON" : "OFF"}`]),
    `BRAKE ${state.airbrake ? "OUT" : "IN"}`,
  ].join(" · ");
  massElement.textContent = `${Math.round(state.massKg * 2.20462 / 100) * 100} LB`;
  const fuelPercent = Math.round(100 * state.fuelKg / FUEL_CAPACITY_KG);
  fuelElement.textContent = `${fuelPercent}% · ${Math.round(state.fuelKg * 2.20462 / 100) * 100} LB`;
  fuelElement.classList.toggle("is-warning", fuelPercent <= 10);
  const bearing = (radians: number): string => String(Math.round((radians * 180 / Math.PI + 360) % 360)).padStart(3, "0");
  headingElement.textContent = `${bearing(state.headingRadians)}°`;
  const { x: north, y: east } = state.positionNed;
  if (state.carrier?.phase === "flying" && state.onGround && state.throttle < 0.25 && state.airspeedKnots > 3) configurationElement.textContent += " · HOLD W TO BRAKE";
  const base = landing?.field ?? BASE, home = base && baseVector(base, north, east);
  baseElement.textContent = home && base ? `${base.icao}${landing ? "/" + landing.number : ""} ${bearing(home.bearing)}° ${home.nauticalMiles.toFixed(1)} NM` : "–";
}

const objectiveText = (objective: Objective, training: boolean) => (objective === "contact" ? "Go to contact" : objective === "target" && !training ? "Strike a ship" : objectives[objective]).toUpperCase();

function updateMissionReadout(state: FlightState, stores: Stores, guide: StrikeGuide, deck?: DeckUse, marshalling?: Marshalling, steer?: Steer): string {
  if (state.fuelKg <= 0 && !state.onGround) {
    missionElement.textContent = "FUEL EXHAUSTED · ENGINES OUT";
    return "NO FUEL";
  }
  if (state.carrier && (state.carrier.phase !== "flying" || stores.objective === "ark")) {
    const service = serviceGuidance(state), traffic = deckAdvice(state, deck);
    missionElement.textContent = marshalling ? (document.body.classList.contains("is-touch") ? withoutKeys(marshalling.text) : marshalling.text) + (traffic && "\n" + traffic)
      : guidance(state) + (service && "\n" + service) + (traffic && "\n" + traffic);
    if (foulDeck(state, deck)) return "GO AROUND";
    const down = stores.talkdown && steer ? arkReadout(state, steer, headingText) : undefined;
    if (!down) return carrierCue(state);
    missionElement.textContent = down.text + (traffic && "\n" + traffic);
    return down.cue;
  }
  if (stores.objective === "free") {
    missionElement.textContent = "FREE FLIGHT";
    return "";
  }
  if (stores.objective === "lossiemouth" && lossie) {
    const field = stores.landing?.field ?? lossie;
    if (state.onGround && !runwayApproach(state, field, stores.landing?.runway).onRunway) {
      const taxi = taxiReadout(state, field, headingText);
      missionElement.textContent = taxi.text;
      return taxi.cue;
    }
    const runway = runwayReadout(state, runwayApproach(state, stores.landing?.field ?? lossie, stores.landing?.runway, steer?.stage === "final" ? TALKDOWN_REACH : undefined), headingText, stores.talkdown ? steer ?? null : undefined);
    missionElement.textContent = runway.text;
    return runway.cue;
  }
  if (stores.objective === "contact" || (!guide.falling && !guide.complete && byPlot(stores, state))) {
    const { mark } = stores;
    if (!mark) {
      missionElement.textContent = "NO RECENT REPORT · ASK RADAR FROM MAP";
      return "";
    }
    const bearing = headingText(mark.bearing), minutes = Math.floor((mark.age ?? 0) / 60);
    missionElement.textContent = `${mark.name.toUpperCase()} · ${bearing}° · ${mark.nm.toFixed(1)} NM${minutes ? ` · SEEN ${minutes} MIN AGO` : ""}`;
    return "TGT " + bearing;
  }
  const ship = selectedShip(stores);
  const name = strikeName(ship.id).toUpperCase();
  if (guide.complete) {
    const practice = stores.ships.some(s => s.id === ship.id);
    if (practice && stores.ships.every(s => isFinite(s.disabledAt))) {
      missionElement.textContent = "3/3 DISABLED · CHOOSE NEXT ON MAP";
      return "3/3 OUT";
    }
    const count = practice ? shipsHit(stores) : ship.hits;
    const result = !count ? "MISS " + Math.round(stores.bestMiss) + " M" : !practice ? "HITS " + count : count + "/" + stores.ships.length + " HIT";
    missionElement.textContent = (isFinite(ship.disabledAt) ? name + " OUT · " : !stores.remaining ? "CLEAN · " : "") + result + " · CHOOSE NEXT ON MAP";
    return result;
  }
  const label = name + (isFinite(ship.hitAt) ? " HIT" : "");
  const { range, falling, onTarget, along, across } = guide;
  if (!falling && (range > 3200 || along < 0 && range > 1200)) {
    const bearing = headingText(guide.bearing);
    missionElement.textContent = label + " · " + bearing + "° · " + (range / 1852).toFixed(1) + " NM";
    return "TGT " + bearing;
  }
  const advice = onTarget ? "RELEASE" : falling ? falling + " AWAY" : state.onGround ? "ON GROUND"
    : along < 0 ? "GO AROUND" : Math.abs(across) > 50 ? (across > 0 ? "RIGHT" : "LEFT") : "ON LINE";
  missionElement.textContent = label + " " + Math.round(range) + " M · " + advice;
  return onTarget || falling ? advice : "TGT " + (range / 1852).toFixed(1);
}

const PILOT_EYE = phantom ? { forward: PHANTOM_EYE_IN_FLIGHT.z, up: PHANTOM_EYE_IN_FLIGHT.y } : { forward: 5.1, up: 1.68 };
const CHASE = 0, PILOT = 1, PROFILE = 2, BAY = 5;
/** The navigator's place, behind the pilot. Not one of the views that VIEW steps through. */
const BACK_SEAT = 6;
/** Where the navigator's head is now. It moves between the places in NAV_POSES. */
const navHead = { ...NAV_POSES.panel };
const standPositions = region.airfields.flatMap(field => field.stands.map(stand => stand.position));

/** Mouse or trackpad drag to look around; double click to look ahead again. */
function createLook(target: HTMLElement): { yaw: number; pitch: number; reset: () => void } {
  const look = { yaw: 0, pitch: 0, reset: () => { look.yaw = 0; look.pitch = 0; } };
  let held: { id: number; x: number; y: number } | null = null;
  target.addEventListener("pointerdown", (event) => {
    if (held) return;
    held = { id: event.pointerId, x: event.clientX, y: event.clientY };
    target.setPointerCapture(event.pointerId);
  });
  const release = (event: PointerEvent): void => { if (held?.id === event.pointerId) held = null; };
  target.addEventListener("pointerup", release);
  target.addEventListener("pointercancel", release);
  target.addEventListener("dblclick", look.reset);
  target.addEventListener("pointermove", (event) => {
    if (held?.id !== event.pointerId) return;
    look.yaw = Math.max(-2.7, Math.min(2.7, look.yaw + (event.clientX - held.x) * 0.005));
    look.pitch = Math.max(-1.1, Math.min(1.1, look.pitch - (event.clientY - held.y) * 0.005));
    held.x = event.clientX;
    held.y = event.clientY;
  });
  return look;
}

/** Points the camera along `forward`, turned by the look angles within the frame given by `up`. */
function aim(camera: FreeCamera, forward: Vector3, above: Vector3, yaw: number, pitch: number): void {
  // The rotation helper needs the two directions at right angles, or the horizon tilts.
  const up = above.subtract(forward.scale(Vector3.Dot(above, forward))).normalize();
  const right = Vector3.Cross(up, forward).normalize();
  const turned = forward.scale(Math.cos(yaw)).add(right.scale(Math.sin(yaw)));
  const direction = turned.scale(Math.cos(pitch)).add(up.scale(Math.sin(pitch))).normalize();
  const top = up.scale(Math.cos(pitch)).subtract(turned.scale(Math.sin(pitch))).normalize();
  // The helper maps local +Z away from its argument.
  camera.rotationQuaternion = Quaternion.FromLookDirectionLH(direction.scale(-1), top);
}

function updateFlightPresentation(
  aircraft: TransformNode, camera: FreeCamera, cockpit: PilotCockpit, state: FlightState, cameraMode: number,
  look: { yaw: number; pitch: number }, chase: { state?: ChaseState; jolt?: number }, head: { state: HeadState }, tracked: TrackedPose, seconds: number, ground: number,
): void {
  const presentation = flightPresentation(state);
  aircraft.position.copyFromFloats(presentation.position.x, presentation.position.y, presentation.position.z);
  const forward = new Vector3(presentation.forward.x, presentation.forward.y, presentation.forward.z).normalize();
  const right = new Vector3(presentation.right.x, presentation.right.y, presentation.right.z).normalize();
  const up = new Vector3(presentation.up.x, presentation.up.y, presentation.up.z).normalize();
  // The airframe's radome is local +Z; Babylon's helper faces local -Z at its argument.
  aircraft.rotationQuaternion = Quaternion.FromLookDirectionLH(forward.scale(-1), up);
  aircraft.setEnabled(cameraMode !== PILOT && cameraMode !== BACK_SEAT);
  cockpit.root.setEnabled(cameraMode === PILOT || cameraMode === BACK_SEAT);

  const target: ChaseTarget = {
    position: presentation.position, forward: presentation.forward, up: presentation.up,
    speedMps: Math.hypot(state.velocityNed.x, state.velocityNed.y, state.velocityNed.z), loadFactor: state.loadFactor,
  };
  // The chase camera is stepped in every mode so that returning to it is not a jump.
  const stepped = stepChaseCamera(chase.state ?? createChaseState(target), target, seconds, ground);
  chase.state = stepped.state;
  camera.fov = cameraMode === PILOT || cameraMode === BACK_SEAT ? 1.12 : cameraMode === CHASE ? 0.88 : 0.7;

  // The head is stepped in every mode so that changing view is not a jump.
  head.state = stepHead(head.state, {
    rollRate: state.angularVelocityBody.x, pitchRate: state.angularVelocityBody.y, yawRate: state.angularVelocityBody.z,
    loadFactor: state.loadFactor, speedMps: target.speedMps, angleOfAttackRadians: state.angleOfAttackRadians,
    rollRadians: state.rollRadians, onGround: state.onGround, jolt: chase.jolt,
  }, seconds);

  if (cameraMode === PILOT) {
    const eye = aircraft.position.add(forward.scale(PILOT_EYE.forward)).add(up.scale(PILOT_EYE.up));
    // The cockpit stays with the airframe and the eye moves within it, in the cockpit's enlarged units.
    const h = head.state;
    // Eye = seat + head springs + tracked head offsets, scaled once into cockpit units. The tracked offsets are already bounded.
    const lean = right.scale((h.right.value + tracked.right) * COCKPIT_SCALE)
      .add(up.scale((h.up.value + tracked.up + pilotView.eyeOffset) * COCKPIT_SCALE))
      .add(forward.scale((h.forward.value + tracked.forward) * COCKPIT_SCALE));
    camera.position.copyFrom(eye.add(lean));
    cockpit.eye.position.copyFrom(lean);
    cockpit.root.rotationQuaternion = aircraft.rotationQuaternion.clone();
    const roll = h.roll.value + tracked.roll;
    const tilted = up.scale(Math.cos(roll)).add(right.scale(Math.sin(roll)));
    // Mouse look, head springs and tracked head turn add up; the total is held inside the cockpit's view limits.
    const yaw = Math.max(-2.7, Math.min(2.7, look.yaw + h.yaw.value + tracked.yaw));
    const pitch = Math.max(-1.1, Math.min(1.1, look.pitch + h.pitch.value + tracked.pitch)) + pilotView.lookPitch;
    aim(camera, forward, tilted, yaw, pitch);
    aim(cockpit.eye, forward, tilted, yaw, pitch);
    return;
  }
  if (cameraMode === BACK_SEAT) {
    const back = forward.scale(navHead.forward).add(up.scale(navHead.up)).add(right.scale(navHead.right));
    camera.position.copyFrom(aircraft.position.add(forward.scale(PILOT_EYE.forward)).add(up.scale(PILOT_EYE.up)).add(back));
    cockpit.eye.position.copyFrom(back.scale(COCKPIT_SCALE));
    cockpit.root.rotationQuaternion = aircraft.rotationQuaternion.clone();
    aim(camera, forward, up, look.yaw, look.pitch);
    aim(cockpit.eye, forward, up, look.yaw, look.pitch);
    return;
  }
  const v = (p: { x: number; y: number; z: number }): Vector3 => new Vector3(p.x, p.y, p.z);
  const frameApron = (side: number): boolean => {
    if (!state.onGround) return false;
    const view = apronView(target, camera.position, camera.fov, side, standPositions);
    if (!view) return false;
    camera.position.copyFrom(v(view.position));
    camera.fov = view.fov;
    aim(camera, v(view.direction), Vector3.Up(), 0, 0);
    return true;
  };
  if (cameraMode === CHASE) {
    const view = stepped.view;
    // Looking around orbits the aircraft.
    const spin = Quaternion.RotationAxis(v(view.up), look.yaw);
    const offset = v(view.position).subtract(aircraft.position);
    // Keep the ramp visible above the tail when the hook is extended.
    if (state.carrier) offset.y += 3.2 * state.carrier.hookPosition;
    offset.applyRotationQuaternionInPlace(spin);
    camera.position.copyFrom(aircraft.position.add(offset).add(v(view.up).scale(-look.pitch * 14)));
    if (chase.jolt) camera.position.addInPlace(up.scale(Math.sin(state.simulationTime * 71) * chase.jolt * 0.35)).addInPlace(right.scale(Math.sin(state.simulationTime * 53) * chase.jolt * 0.25));
    camera.position.y = Math.max(camera.position.y, ground + 1.5);
    // A deliberate drag down to wheel height restores the close orbit.
    const side = Math.sin(look.yaw) * Math.max(0, 1 - Math.max(0, look.pitch) * 2.5);
    if (frameApron(side)) return;
    const focus = look.yaw || look.pitch ? aircraft.position : v(view.target);
    if (state.carrier && focus !== aircraft.position) focus.y -= 2.2 * state.carrier.hookPosition;
    aim(camera, focus.subtract(camera.position).normalize(), v(view.up), 0, 0);
    return;
  }
  if (cameraMode === BAY) {
    const focus = aircraft.position.add(up.scale(-1)).subtract(forward.scale(.175));
    const distance = Math.max(0, Math.min(1, (6 - state.heightAboveGroundMeters) / 4));
    camera.position.copyFrom(focus.add(right.scale(1.7 + distance * 4)).subtract(up.scale(4.05)).subtract(forward.scale(.4)));
    camera.position.y = Math.max(camera.position.y, ground + .45);
    camera.fov = .84;
    aim(camera, focus.subtract(camera.position).normalize(), up, 0, 0);
    return;
  }
  const ship = state.carrier && carrierPose(state.simulationTime);
  const nearShip = ship && Math.hypot(ship.north - state.positionNed.x, ship.east - state.positionNed.y) < 1000;
  const view = exteriorView(cameraMode, target, stepped.state, ground, nearShip ? -1 : 1);
  camera.position.copyFrom(v(view.position));
  if (cameraMode === PROFILE && frameApron(1)) return;
  aim(camera, v(view.direction), v(view.up), 0, 0);
}

export async function start(markIosStage?: (stage: string) => void): Promise<void> {
  const sceneName = document.getElementById("scene-name");
  if (sceneName) sceneName.textContent = region.label;
  const ios = isIosDevice(navigator);
  const reportContextLost = () => markIosStage?.("WebGL context lost");
  const reportContextRestored = () => markIosStage?.("WebGL context restored");
  if (ios) {
    renderCanvas.addEventListener("webglcontextlost", reportContextLost);
    renderCanvas.addEventListener("webglcontextrestored", reportContextRestored);
  }
  markIosStage?.("initialising renderer");
  const { engine, backend } = await createEngine(renderCanvas, ios);
  if (ios) engine.maxFPS = 60;
  backendElement.textContent = backend;
  const touchDevice = isTouchDevice();
  const plan = readPlan(params);
  const refit = (): void => {
    if (engine.isDisposed) return;
    const density = renderDensity(renderCanvas.clientWidth, renderCanvas.clientHeight,
      ios ? Math.min(window.devicePixelRatio, 1.25) : window.devicePixelRatio,
      touchDevice, backend === "WEBGPU", plan.weather ?? defaultWeather);
    if (engine.getHardwareScalingLevel() !== 1 / density) engine.setHardwareScalingLevel(1 / density);
    else engine.resize();
  };
  refit();
  // The Moray world carries on from flight to flight. Each new one has its own pattern of intruders; `?seed=` repeats one.
  const hasTraffic = missionsEnabled && region.id === "moray" && params.get("traffic") !== "off";
  const remembers = hasTraffic && !isSceneLink(params);
  const pageSeed = Number(params.get("seed")) || 1 + Math.floor(Math.random() * 1e6);
  const openWorld = (seed = pageSeed) => (remembers ? restoreWorld(readWorld()) : undefined) ?? newWorld(seed, {
    sortie: Number(params.get("sortie")) || 0, bear: params.has("bear") ? Number(params.get("bear")) || 0 : undefined, badger: params.has("badger") ? Number(params.get("badger")) || 0 : undefined,
    ark: Number(params.get("ark")) || 0, closeCruiser: params.get("cruiser") === "close", cruiserHits: params.has("cruiser") ? Number(params.get("hits")) || 0 : 0, traffic: hasTraffic });
  takeForgotten();
  let world = openWorld();
  markIosStage?.("loading terrain data");
  const terrain = await loadTerrain([
    ...(missionsEnabled ? [{ x: carrierPose(world.time).east, z: carrierPose(world.time).north }] : []),
    { x: AIR_START.eastMetres, z: AIR_START.northMetres },
    ...(RUNWAY_START ? [{ x: RUNWAY_START.eastMetres, z: RUNWAY_START.northMetres }] : []),
  ]);
  markIosStage?.("building the scene");
  const { scene, camera, aircraft, buccaneer, updateWorld, updateShadow, updateVisitors, air, environment } = await buildScene(engine, terrain, !ios);
  const arkView = hasTraffic ? createArkBuccaneerView(scene, buccaneer.metadata.container, AIRFRAME_YAW, AIRFRAME_OFFSET, (x, z) => {
    return overDeck(carrierPose(session.flight.simulationTime), z, x) ? DECK : terrain.groundHeight(x, z);
  }) : undefined;
  /** The Buccaneers that play the raiders in the Phantom's exercise. Only the nearest is ever close enough to see. */
  const raiderView = hasTraffic && phantom ? createArkBuccaneerView(scene, buccaneer.metadata.container, AIRFRAME_YAW, AIRFRAME_OFFSET, terrain.groundHeight) : undefined;
  const updateAirframe: (state: FlightState, bay?: number) => void = phantom ? bindPhantom(scene, aircraft) : bindAirframe(aircraft.getChildTransformNodes());
  const vapour = createWingVapour(camera, air, phantom ? PHANTOM_WING_TIPS : undefined);
  const updateExhaust = createExhaust(camera, aircraft, phantom ? PHANTOM_NOZZLES : undefined);
  /** The Phantom's radar and missiles. Only what is unknown is not a friend, and only the big Soviet aircraft are large echoes. Raiders are strangers only while the trigger is a practice one. */
  const createArms = () => phantom && missionsEnabled ? createFighter((north, east) => terrain.coarseHeight(east, north), PHANTOM_RAILS, id => !isSovietAircraft(id) && !(stores.simulated && hostileRaider(exercise?.raid, id)), isSovietAircraft, () => stores.simulated) : undefined;
  let fighter = createArms();
  markIosStage?.("building the cockpit");
  const phantomCockpit = phantom ? await createPhantomCockpit(scene, environment, aircraft) : undefined, pilotCockpit = phantomCockpit ?? createPilotCockpit(scene, environment, ios);
  const scope = fighter && phantomCockpit && createRadarScope(scene, phantomCockpit.radarMount);
  const drawMissiles = fighter && createMissileView(scene, aircraft, PHANTOM_RAILS);
  const sight = createSight();
  const look = createLook(renderCanvas);
  let padLooking = false;
  const chase: { state?: ChaseState; jolt?: number } = {};
  const head: { state: HeadState } = { state: createHead() };
  const headTracking = createHeadTrackingService();
  const input = createInputCapture();
  const touch = touchDevice ? createTouchControls(input.command) : undefined;

  let map: MapPanel | undefined;
  const pad = createGamepadControls(command => {
    if (map?.command(command) || panel?.command(command)) return;
    if (command === "pause") { if (!document.querySelector(".area-select")) togglePaused(); }
    else input.command(command);
  });
  // Head tracking needs a webcam and a pointer-and-keyboard setup; it never starts without being asked.
  const headTrackingUi = touch ? undefined : createHeadTrackingUi(headTracking);
  const groundHeight = (northMetres: number, eastMetres: number) => terrain.groundHeight(eastMetres, northMetres);
  /** `?land=kinloss-26` picks a runway. Otherwise it is the one the final lines up with, or the one into wind. */
  const briefedLanding = (start: Start): LandingRunway | undefined => findLanding(region.airfields, params.get("land"))
    ?? (lossie && (start === "lossie-final" ? landingRunway(lossie) : landingRunways(lossie)[0]));
  const flightAt = (start: Start, time: number): FlightState => {
    if (!missionsEnabled || !lossie) return createFlightState("airborne", 0, AIR_START);
    const final = start === "lossie-final" ? briefedLanding(start) : undefined;
    const field = final?.field ?? region.airfields.find(f => f.id === start) ?? (start === "runway" && params.has("base") && BASE ? BASE : lossie);
    const ship = targetMotion(world, strikeTarget(world, plan.target));
    const air = plan.objective === "target"
      ? { ...region.strikeStart, headingRadians: Math.atan2(ship.east - region.strikeStart.eastMetres, ship.north - region.strikeStart.northMetres) }
      : AIR_START;
    // A damaged aircraft starts at about 6,000 ft, so there is time to feel what is wrong with her.
    return startMoray(start, field, air, params.get("damage") ? 1_830 : air.altitudeMetres, time, final?.runway, AIRCRAFT_ID);
  };
  const startFlight = (start: Start): FlightState => {
    repairShips(world);
    if (remembers) liveBetweenFlights(world, Math.random());
    if (remembers) clearTheStart(world, time => flightAt(start, time));
    const flight = flightAt(start, world.time), airframe = damagedFrom(params.get("damage") ?? "");
    return airframe ? { ...flight, airframe } : flight;
  };
  const terrainEnvironment: FlightEnvironment = {
    groundHeightMetres: groundHeight,
    isSea: (north, east) => !terrain.isLand(east, north),
  };
  // Repeatable benchmark flight (roadmap P0): ?bench=250 or ?bench=1000 (feet), optional &view=pilot (default chase).
  // Hands-off level flight from a fixed start over Lossiemouth; per-frame times go to window.__bench.
  const benchParams = new URLSearchParams(window.location.search);
  const benchFeet = Number(benchParams.get("bench"));
  const bench = benchFeet > 0 ? { frames: [] as number[], simSeconds: 0, loadMs: performance.now(), done: false, heapMb: [] as number[], resources: [] as number[][] } : undefined;
  const benchSeconds = Number(benchParams.get("seconds")) || 31;
  (window as unknown as { __bench?: unknown }).__bench = bench;
  // Optional &east=&north=&heading= use the source terrain grid (metres, metres, radians).
  const BENCH_START = Object.freeze({
    ...region.benchStart,
    ...(benchParams.has("east") ? { eastMetres: Number(benchParams.get("east")) } : {}),
    ...(benchParams.has("north") ? { northMetres: Number(benchParams.get("north")) + region.northOffsetMetres } : {}),
    ...(benchParams.has("heading") ? { headingRadians: Number(benchParams.get("heading")) } : {}),
  });
  // Glens: altitude above the highest ground along the 31 s path, so the requested height is the minimum clearance. Moray keeps the BL1 baseline (feet above sea level).
  const benchGround = bench && region.id !== "moray" ? Math.max(...Array.from({ length: 40 }, (_, step) => terrain.groundHeight(
    BENCH_START.eastMetres + Math.sin(BENCH_START.headingRadians) * 118 * step * 0.8,
    BENCH_START.northMetres + Math.cos(BENCH_START.headingRadians) * 118 * step * 0.8))) : 0;
  const initialFlight = bench
    ? createFlightState("airborne", 0, { ...BENCH_START, altitudeMetres: benchGround + benchFeet * 0.3048, speedMps: 118 })
    : startFlight(plan.start);
  document.body.classList.toggle("strike", missionsEnabled);
  document.body.classList.toggle("is-phantom", phantom);
  const updateStores = missionsEnabled && !phantom ? createStoreView(scene, aircraft) : undefined;
  const createLoad = () => { const load = createStores(plan.objective === "exercise" || plan.objective === "patrol" ? "free" : plan.objective, strikeTarget(world, plan.target), phantom ? 0 : plan.loadout); load.landing = briefedLanding(plan.start); load.talkdown = params.has("talkdown") || (hasTraffic && plan.start === "approach"); placeShips(world, load); if (plan.objective === "patrol" && hasTraffic) Object.assign(load, { patrol: "ark", objective: "contact", contact: PATROL_POINT }); return load; };
  const createSupplies = () => createDeckService(world.stocks.fuelKg, Math.floor(world.stocks.stores));
  let stores = createLoad();
  /** The exercise being flown, if the flight was briefed as one. */
  let exercise: Exercise | undefined, exerciseNews: ExerciseEvent[] = [], hulkView: ReturnType<typeof createShip> | undefined, rangeShown = false, flights = 0;
  /** The exercises flown before this one. */
  let flownBefore: readonly ExerciseResult[] = [];
  let service = createSupplies();
  let session = createSimulationSession(initialFlight, stores, missionsEnabled, service);
  const traffic = world.aircraft;
  const inspectIndex = params.get("phantom") === "inspect" ? 0 : ["phantom","wingman","nimrod","shackleton","bear","ark","badger"].indexOf(params.get("inspect") ?? "");
  const patrolViews = traffic.map((a,i) => a.id === ARK_BUCCANEER_ID && arkView ? (state: AutonomousAircraft | undefined, eye: Vector3) => arkView(state, eye, session.flight.simulationTime) : createPhantomPatrolView(scene, air, a.model, a.label, i === inspectIndex, terrain.groundHeight));
  const { cruiser } = world;
  const already = scene.materials.length;
  const drawFlak = createFlakView(scene);
  let gunfire = createGunfire(), alertsFor = createCockpitAlerts(session.flight);
  // The mission block is hidden in the cockpit, so being shot at and damage have their own line there.
  const cockpitWarning = document.createElement("div");
  cockpitWarning.className = "cockpit-warning";
  cockpitWarning.setAttribute("role", "alert");
  document.body.append(cockpitWarning);
  const cruiserView = cruiser && createShip(scene, cruiser.kind, cruiser.id, air, cruiser.speedMps);
  shadeScenery(scene.materials.slice(already), air);
  const surfaceShips = () => { const state = session.registry.get(CRUISER_ID)?.state as SurfaceShip | undefined; return state ? [{ id: CRUISER_ID, state }] : []; };
  /** What has been lost in fights and not replaced. `?lost=nimrod,buccaneer` begins without them. */
  const losses = () => params.has("lost") ? lossesFromLink(params.get("lost")) : world.saved?.theatre.losses;
  const spawnTraffic = () => { for (const a of world.aircraft) if (!missing(losses()).has(a.id)) session.addAircraft(a.id, a.state); if (world.cruiser) session.addShip(CRUISER_ID, world.cruiser); };
  spawnTraffic();
  const trafficStates = () => traffic.flatMap(a => { const state = session.registry.get(a.id)?.state as AutonomousAircraft | undefined; return state ? [{ id: a.id, state }] : []; });
  /** An aircraft that was shot down is gone once it reaches the sea. Another Soviet one takes its place, far away. */
  const clearWrecks = () => { for (const { id, state } of trafficStates()) if (state.down && state.altitude <= 0) { if (isSovietAircraft(id)) Object.assign(state, { down: undefined }, replaceAircraft(state)); else session.removeAircraft(id); } };
  /** The same for the saved world, which has no falling aircraft in it. */
  const keptTraffic = () => trafficStates().map(a => isSovietAircraft(a.id) && a.state.down ? { ...a, state: replaceAircraft(a.state) } : a);
  const arkUse = () => deckUse(session.registry.get(ARK_BUCCANEER_ID)?.state as AutonomousAircraft | undefined, session.flight.simulationTime);
  const marshal = createMarshal();
  let marshalling: Marshalling | undefined;
  const createRadio = () => {
    if (!traffic.length || !lossie) return undefined;
    const theatre = createMorayTheatre(lossie, (north, east) => terrain.coarseHeight(east, north), world.seed, world.saved);
    // `?tension=0..100` begins on edge, and `?skirmish` has the cruiser open fire on the Nimrod soon after the start.
    if (params.has("tension")) theatre.state.tension = Math.max(0, Math.min(100, Number(params.get("tension")) || 0));
    if (params.has("lost")) theatre.state.losses = lossesFromLink(params.get("lost"));
    if (params.has("skirmish")) theatre.startFight(world.time + 25);
    if (params.has("bear") || params.has("badger") || params.has("cruiser")) theatre.interrupt();
    return theatre;
  };
  let radioTraffic = createRadio();
  let keptAt = world.time;
  /** The contact the player is on a real job about, and how it stands. */
  const watchCall = createCallWatch();
  let fighting = false, lockPlottedAt = -Infinity;
  let realCall: CallWatch = { over: false }, plotted: CallWatch["watched"];
  const keepWorld = () => {
    const time = session.flight.simulationTime, cruiser = surfaceShips()[0]?.state;
    if (!remembers || !radioTraffic || !cruiser || (time === keptAt && !map?.edited)) return;
    keptAt = time;
    writeWorld(saveWorld(world, { time, aircraft: keptTraffic(), ships: stores.ships, cruiser, stocks: service, theatre: radioTraffic.state, soviet: radioTraffic.soviet, measures: radioTraffic.measures, radio: radioTraffic.memory(), navigation: map?.save() }));
  };
  window.addEventListener("pagehide", keepWorld);
  const title = document.querySelector("h1")!;
  const subtitle = document.querySelector(".hud__brand p")!;
  const hint = document.querySelector(".hud__hint")!;
  if (updateStores) hint.innerHTML = hint.innerHTML.replace("PLAN / FRONT", "PLAN / FRONT / BAY · I BOMB BAY");
  if (phantom) hint.innerHTML = hint.innerHTML.replace("+/- POWER", "+/- POWER (HOLD + PAST 100% FOR REHEAT)").replace(" · B BLOW", "").replace(" · X AIRBRAKE · SPACE RELEASE", " · X AIRBRAKE · SPACE FIRE · I RADAR LOCK · M SPARROW / SIDEWINDER · N MISSIONS · Q COMMS · T MAP · E NEXT POINT · 9 NEXT RUNWAY · 0 FIX POSITION · S STOPWATCH · Y VOICE");
  if (missionsEnabled && !phantom) hint.innerHTML = hint.innerHTML.replace("P PAUSE", "P PAUSE · / NAVIGATOR'S SEAT (THERE: ←/→ TURN · ↑/↓ HEIGHT · +/- SPEED · SPACE CLEAR TO DROP · C LOOK OUT)");
  if (missionsEnabled) {
    title.textContent = region.id === "moray" ? "MORAY FIRTH" : region.label;
    hint.innerHTML = hint.innerHTML.replace("SPACE RELEASE", "SPACE LAUNCH / RELEASE · O HOOK / WIRE · Z WING FOLD · R DECK SERVICE · M SINGLE / RIPPLE · N MISSIONS · Q COMMS · T MAP · E NEXT POINT · 9 NEXT RUNWAY · 0 FIX POSITION · S STOPWATCH · Y VOICE");
  } else {
    document.querySelector("h1")!.textContent = region.label;
    document.querySelector(".hud__brand p")!.textContent = "FREE FLIGHT";
    missionElement.hidden = true;
    hint.innerHTML = hint.innerHTML.replace(" · SPACE RELEASE", "");
    document.querySelector<HTMLButtonElement>(".t-release")?.setAttribute("hidden", "");
  }
  let cameraMode = bench && benchParams.get("view") === "pilot" ? PILOT : 0;
  const startedAt = performance.now();
  // Hold the aircraft still until the world has loaded and frames are coming steadily, behind a cover,
  // so the first seconds of flight are not spent stuttering through terrain builds.
  const cover = document.createElement("div");
  cover.className = "sim-cover";
  cover.classList.add("is-hidden");
  document.body.appendChild(cover);
  const pauseText = document.createElement("div");
  cover.append(pauseText);
  // The keys and credits are for reading while stopped, not while flying.
  if (missionsEnabled) cover.append(hint);
  const sound = bench ? undefined : createFlightAudio(missionsEnabled, cover);
  const askRadar = () => map?.radar(radioTraffic?.reports());
  const panel = sound && missionsEnabled ? createCrewPanel(sound, region.airfields, input.command, lossie, region.id === "moray" ? (request, station) => { if (request === "picture") askRadar(); return radioTraffic?.ask(request, station) ?? false; } : undefined, (now, channel) => {
    const call = radioTraffic?.next(now, channel);
    if (call?.contact) map?.plot([call.contact]);
    return call;
  }, point => map?.show(point), () => fighter) : undefined;
  // Practice ships tell the crew where they are, so the chart and the navigator agree.
  const practice = () => stores.training ? stores.ships.map(({ id, motion: { north, east } }) => ({ id, name: contacts[id].name + " (practice)", kind: "target" as const, north, east })) : [];
  /** A flight sent against the cruiser is told where she was at the start. */
  const brief = () => {
    if (stores.objective !== "target" || stores.selected !== CRUISER_TARGET || !world.cruiser) return;
    const { north, east } = world.cruiser.motion;
    map?.plot([{ id: CRUISER_ID, name: "Soviet cruiser", friendly: false, surface: true, position: { bearing: 0, rangeNm: 0, from: { north, east } } }]);
  };
  /** The patrol station, which the controller keeps the crew told of. */
  const stationMark = (charge: Charge) => {
    const at = radioTraffic?.stationFor(charge, session.flight.simulationTime, trafficStates());
    return at && [{ id: PATROL_POINT, name: "Patrol station", kind: "target" as const, ...at }];
  };
  if (panel) map = createMapPanel({ terrain, seed: world.seed + world.time, fields: region.airfields, towns: region.id === "moray" ? morayTowns : [], askRadar: radioTraffic && askRadar,
    runways: { all: region.airfields.flatMap(field => landingRunways(field)), current: () => panel.landing },
    tasks: { stores: () => stores, assign: panel.assign, order: () => radioTraffic?.order, accept: () => radioTraffic?.accept(),
      charges: () => radioTraffic ? (["ark", "nimrod"] as const).filter(charge => stationMark(charge)) : [] },
    places: () => [{ id: ARK_POINT, name: "Ark Royal", kind: "ship", ...carrierPose(session.flight.simulationTime) }, ...(exercise ? exerciseMarks(exercise) : []), ...(stores.patrol && stationMark(stores.patrol) || []), ...practice()] });
  map?.reset(world.navigation, world.time);
  brief();
  /** Sets up the exercise the flight was briefed for. Called once the map has the world's chart. */
  const beginExercise = () => {
    map?.rub(HULK);
    map?.rubAll(isRaider);
    exercise = undefined;
    exerciseNews = [];
    hulkView?.root.setEnabled(false);
    if (plan.objective !== "exercise" || !hasTraffic || !panel) return;
    // Each flight in the lasting world starts at a new time, so each gets a new exercise. `?exercise=` repeats one.
    const seed = params.has("exercise") ? Number(params.get("exercise")) || 0 : world.seed + Math.floor(world.time) + flights++ * 7919;
    flownBefore = world.exercises;
    // `?kind=` asks for one kind. Otherwise it is never the same kind twice running.
    const mood = readMeasures(world.saved);
    const kinds = kindsFor(phantom), kind = kinds.find(k => k === params.get("kind")) ?? (phantom ? "raid" : params.has("exercise") ? "ship" : nextKind(randomFrom(seed), flownBefore, mood));
    exercise = createExercise(seed, world.time, region.airfields, plan.start === "deck" || plan.start === "approach" ? "ship" : "shore", stores, kind, params.has("exercise") ? USUAL : termsFor(mood, isLost(losses(), "buccaneer")));
    if (exercise.raid) fighter?.practiseWith(!exercise.raid.sidewinders);
    else stores.others.push(exercise.target);
    const first = exerciseTask(exercise);
    Object.assign(stores, first.kind === "contact" ? { objective: "contact", contact: first.contact } : { objective: "target", selected: exercise.target.id });
    exerciseNews = [tasking(exercise)];
    if (kind === "range" && !rangeShown) {
      const before = scene.materials.length;
      createRangeMarks(scene, terrain.groundHeight);
      shadeScenery(scene.materials.slice(before), air);
      rangeShown = true;
    }
    if (kind === "ship") hulkView?.root.setEnabled(true);
    if (kind === "ship" && !hulkView) {
      const before = scene.materials.length;
      hulkView = createShip(scene, "frigate", HULK, air, 0, true);
      shadeScenery(scene.materials.slice(before), air);
    }
  };
  beginExercise();
  const awaitingOrders = () => !!exercise && exercise.elapsed < 1 && exerciseNews.length > 0;
  const showTask = createTaskHold(), taskNews = createNews(), waitingNews = createNews();
  /** How the job in hand stands, from whoever owns it. */
  const taskStatus = (): TaskStatus | undefined => radioTraffic?.danger ?? realCall.status ?? (exercise && !awaitingOrders() ? exerciseStatus(exercise, stores) : stores.objective === "contact" && !onPatrol(stores) && !radioTraffic?.patrol.end ? undefined : radioTraffic?.patrol.status());
  /** The crew hears the news once the panel is ready for it. */
  const tellCrew = () => {
    for (const { plot, rub, assign, say, debrief, result } of exerciseNews.splice(0)) {
      if (rub) map?.rub(rub);
      if (plot) map?.plot([plot]);
      if (assign) panel?.assign(assign);
      if (say) panel?.warn({ keys: [], caption: say }, session.flight.simulationTime);
      // The world may have been kept already at this very moment, without the result.
      if (result) { world.exercises = addResult(world.exercises, result); if (radioTraffic) judgeExercise(radioTraffic.measures, { met: result.met, judged: result.of, lost: !!result.lost }); keptAt = -1; keepWorld(); }
      if (debrief) { map?.rub(HULK); map?.rubAll(isRaider); map?.close(); if (!session.flight.lost) setPaused(true); }
    }
  };
  const servicePanel = panel && createDeckServicePanel();
  const pauseButton = document.createElement("button");
  pauseButton.className = "sim-pause";
  pauseButton.type = "button";
  pauseButton.textContent = "II";
  pauseButton.setAttribute("aria-label", "Pause");
  document.body.appendChild(pauseButton);
  let cruisePilot: ReturnType<typeof createCruisePilot> | undefined;
  const cruiseEligible = () => !session.flight.lost && stores.objective === "free" && canUseCruisePilot(session.flight);
  const takeControl = document.createElement("button");
  takeControl.className = "sim-ai-control";
  takeControl.type = "button";
  takeControl.textContent = "AI pilot · Take control";
  takeControl.hidden = true;
  document.body.appendChild(takeControl);
  const setCruisePilot = (enabled: boolean): void => {
    if (enabled && !cruiseEligible()) return;
    cruisePilot = enabled ? createCruisePilot(session.flight) : undefined;
    takeControl.hidden = !cruisePilot;
    if (enabled) touch?.reset();
  };
  let navCockpit: ReturnType<typeof createNavCockpit> | undefined;
  /** The Buccaneer's back seat. `&seat=back` begins there. */
  const seat = panel && !phantom ? createNavigatorSeat({ map: () => map, ground: groundHeight, coarse: (north, east) => terrain.coarseHeight(east, north),
    speak: reply => panel.pilot(reply), airbrake: out => { session.flight = selectConfiguration(session.flight, { airbrake: out }); }, changed: inBack => {
    panel.seat(inBack);
    // The panel is only fetched by someone who sits at it.
    if (inBack && pilotCockpit.model) navCockpit ??= createNavCockpit(scene, pilotCockpit.model, environment, seat!.tube, () => map?.picture);
    navCockpit?.root.setEnabled(inBack);
    if (inBack) {
      setCruisePilot(false);
      session.flight = selectConfiguration(session.flight, { flapSetting: 0, airbrake: false });
    }
    Object.assign(navHead, NAV_POSES.panel);
    look.reset();
    touch?.reset();
  } }) : undefined;
  // A tap on the radar or the chart board, as against a drag to look round.
  let tapFrom: { x: number; y: number } | undefined;
  canvas!.addEventListener("pointerdown", event => { tapFrom = { x: event.clientX, y: event.clientY }; });
  canvas!.addEventListener("pointerup", event => {
    if (!seat?.active || paused || !tapFrom || Math.hypot(event.clientX - tapFrom.x, event.clientY - tapFrom.y) > 8) return;
    const box = canvas!.getBoundingClientRect();
    const touched = navCockpit?.touched(is => scene.pick(event.clientX - box.left, event.clientY - box.top, is, false, pilotCockpit.eye));
    if (touched === "chart") seat.lookAt("chart");
    else if (touched) seat.touchRadar(touched.x, touched.y);
    else return;
    look.reset();
  });
  let seatWanted = params.get("seat") === "back";
  const changeSeat = () => {
    if (!seat || warming || session.flight.lost) return;
    if (seat.active) seat.leave();
    else if (!seat.take()) panel?.warn({ keys: [], caption: "Get her clean, level and above 350 feet before you change seats." }, session.flight.simulationTime);
  };
  takeControl.onclick = () => { setCruisePilot(false); seat?.takeHold(); };
  const seatButton = document.createElement("button");
  seatButton.className = "sim-retry";
  seatButton.type = "button";
  seatButton.onclick = () => { setPaused(false); changeSeat(); };
  const seatTap = document.querySelector<HTMLButtonElement>("[data-seat]");
  if (seatTap) {
    seatTap.hidden = !seat;
    seatTap.onclick = () => { seatTap.parentElement!.hidden = true; if (!paused) changeSeat(); };
  }
  window.addEventListener("keydown", event => {
    if (event.code !== "Slash" || event.repeat || event.ctrlKey || event.metaKey || event.altKey || paused || event.target instanceof HTMLInputElement || document.querySelector(".area-select")) return;
    event.preventDefault();
    changeSeat();
  });
  const engagePilot = document.createElement("button");
  engagePilot.className = "sim-retry";
  engagePilot.type = "button";
  engagePilot.hidden = true;

  const retryButton = document.createElement("button");
  let warming = !bench;
  let steadyFrames = 0;
  let paused = false;
  let flightMenuOpen = false;
  const syncRenderLoop = () => {
    if (engine.isDisposed) return;
    if (flightMenuOpen || (ios && document.hidden)) engine.stopRenderLoop(renderFrame);
    else engine.runRenderLoop(renderFrame);
  };
  /** When the aircraft was lost, on the page's clock. The end is shown a moment later. */
  let lostAt = 0;
  const setPaused = (value: boolean): void => {
    if (warming) return;
    if (paused !== value) markIosStage?.(value ? "flight paused" : "flight running");
    paused = value;
    if (ios) engine.maxFPS = paused ? 20 : 60;
    if (paused) { panel?.clear(); keepWorld(); }
    engagePilot.hidden = !!seat?.active || (!cruiseEligible() && !cruisePilot);
    seatButton.hidden = !seat || (!seat.active && !seat.ready(session.flight));
    seatButton.textContent = seat?.active ? "FRONT SEAT" : "NAVIGATOR'S SEAT";
    engagePilot.textContent = cruisePilot ? "TAKE CONTROL" : "ENGAGE AI PILOT";
    pauseButton.textContent = paused ? "▶" : "II";
    pauseButton.setAttribute("aria-label", paused ? "Resume" : "Pause");
    sound?.pause(paused);
    const debrief = exercise?.debrief && debriefText(exercise.debrief, record(flownBefore, exercise.kind));
    retryButton.textContent = debrief ? "NEXT EXERCISE" : "RESTART FLIGHT";
    pauseText.textContent = session.flight.lost ? [lostText(session.flight.lost), debrief].filter(Boolean).join("\n\n") : debrief ? debrief : pad.connected() ? `Paused\n\n${pad.legend}` : "Paused — tap ▶ or press P";
    cover.classList.toggle("is-hidden", !paused);
  };
  // A lost aircraft cannot be flown on, only replaced.
  const togglePaused = () => setPaused(!paused || !!session.flight.lost);
  if (!bench) {
    const retry = retryButton;
    retry.className = "sim-retry";
    retry.textContent = "RESTART FLIGHT";
    retry.onclick = () => {
      input.queueStart(plan.start);
      setPaused(false);
    };
    const change = document.createElement("button");
    change.textContent = "NEW FLIGHT";
    change.className = "sim-retry";
    change.onclick = () => {
      if (flightMenuOpen) return;
      markIosStage?.("opening flight menu");
      if (ios) {
        // Opening the briefing in a new document avoids retaining a flight scene beneath it.
        flightMenuOpen = true;
        syncRenderLoop();
        const menu = new URL(location.pathname, location.origin);
        menu.searchParams.set("briefing", "");
        setPlan(menu, plan);
        keepWorld();
        renderCanvas.removeEventListener("webglcontextlost", reportContextLost);
        renderCanvas.removeEventListener("webglcontextrestored", reportContextRestored);
        markIosStage?.("releasing flight renderer");
        try {
          engine.dispose();
        } finally {
          markIosStage?.("loading flight menu");
          location.replace(menu);
        }
        return;
      }
      showAreaSelect((area,next) => {
        if (area !== region.id || next.aircraft !== plan.aircraft) {
          const url = new URL(location.origin + location.pathname);
          url.searchParams.set("region", area);
          setPlan(url, next);
          location.assign(url);
          return;
        }
        Object.assign(plan,next);
        air.sea = plan.sea ?? defaultSea;
        air.weather = plan.weather ?? defaultWeather;
        refit();
        params.delete("base");
        params.delete("land");
        const url = new URL(location.href);
        url.searchParams.delete("base");
        url.searchParams.delete("land");
        setPlan(url, plan);
        history.replaceState(null,"",url);
        input.queueStart(plan.start);
        setPaused(false);
      }, plan, () => {
        flightMenuOpen = false;
        markIosStage?.("returning from flight menu");
        syncRenderLoop();
      });
      flightMenuOpen = true;
      syncRenderLoop();
      markIosStage?.("flight menu open");
    };
    const actions = document.createElement("div");
    actions.className = "flight-actions";
    engagePilot.onclick = () => {
      setCruisePilot(!cruisePilot);
      setPaused(false);
    };
    actions.append(retry, change, engagePilot, seatButton);
    cover.append(actions);
  }
  pauseButton.addEventListener("click", togglePaused);
  window.addEventListener("keydown", event => {
    if (!document.querySelector(".area-select") && !event.defaultPrevented && (event.code === "KeyP" || event.code === "Escape") && !event.repeat) togglePaused();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) setPaused(true);
    if (ios) syncRenderLoop();
  });

  markIosStage?.("starting the render loop");
  let firstRender = true;
  const renderFrame = () => {
    if (warming) {
      steadyFrames = engine.getDeltaTime() < 70 ? steadyFrames + 1 : 0;
      if ((steadyFrames > 45 && performance.now() - startedAt > 1500) || performance.now() - startedAt > 20_000) {
        warming = false;
        markIosStage?.("startup complete");
        startupElement.classList.add("is-hidden");
      }
    }
    const holding = warming || paused;
    clearWrecks();
    const asked = input.consumeStart();
    // The Phantom has no business with the ship yet, so the keys for a deck start or an approach to her do nothing.
    const requestedStart = phantom && (asked === "deck" || asked === "approach") ? undefined : asked;
    if (requestedStart) {
      setCruisePilot(false);
      seat?.reset();
      seatWanted = params.get("seat") === "back";
      if (session.flight.lost && paused) setPaused(false);
      gunfire = createGunfire();
      if (takeForgotten()) world = openWorld(1 + Math.floor(Math.random() * 1e6));
      else { keepWorld(); world = openWorld(); }
      const restartedFlight = startFlight(requestedStart);
      vapour.reset();
      if (requestedStart !== plan.start && (requestedStart === "deck" || requestedStart === "approach")) {
        plan.start = requestedStart;
        plan.objective = "ark";
      }
      stores = createLoad();
      service = createSupplies();
      fighter = createArms();
      session = createSimulationSession(restartedFlight, stores, missionsEnabled, service);
      alertsFor = createCockpitAlerts(session.flight);
      spawnTraffic();
      radioTraffic = createRadio();
      keptAt = world.time;
      panel?.reset();
      map?.reset(world.navigation, world.time);
      brief();
      beginExercise();
      chase.state = undefined;
      head.state = createHead();
      look.reset();
      touch?.reset();
    }
    if (input.consumeViewToggle()) {
      if (seat?.active) seat.lookOut();
      else cameraMode = (cameraMode + 1) % (updateStores ? 6 : 5);
      look.reset();
    }
    const view = seat?.active ? BACK_SEAT : cameraMode;
    document.body.classList.toggle("is-pilot-view", view === PILOT);
    document.body.classList.toggle("is-on-deck", !!session.flight.carrier && ["stopped", "taxi", "ready"].includes(session.flight.carrier.phase));
    // The levers and the hook are in the front.
    const selections = seat?.active ? (input.consumeSelections(), []) : input.consumeSelections();
    if (cruisePilot && selections.some(code => code !== "KeyZ")) setCruisePilot(false);
    for (const code of selections) {
      const phase = session.flight.carrier?.phase;
      if (code === "KeyZ" && phantom) continue;
      if (code === "KeyZ") session.flight = toggleWingFold(session.flight);
      else if (!phase || phase === "flying" || phase === "bolter" || (phase === "taxi" && code !== "KeyG")) session.flight = applySelection(session.flight, code);
    }
    const { lost } = session.flight;
    if (!lost) lostAt = 0;
    else if (!lostAt) { lostAt = performance.now(); setCruisePilot(false); }
    else if (!paused && !bench && performance.now() - lostAt > 2500) setPaused(true);
    const pressed = input.consumeRelease() && !holding && !lost, release = pressed && !seat?.active;
    if (pressed && seat?.active) seat.toggleDrop();
    const hook = input.consumeHook() && !seat?.active && !phantom && !holding && !lost;
    const carrierPhase = session.flight.carrier?.phase;
    const deckAction = release && (carrierPhase === "ready" || carrierPhase === "taxi");
    const hookAction = hook && (carrierPhase === "stopped" || (!session.flight.onGround && carrierPhase !== "ready" && carrierPhase !== "taxi"));
    if (deckAction && marshalling?.canPushBack) session.flight = pushBack(session.flight);
    else if (hookAction || (deckAction && catapultFree(session.flight, arkUse()))) {
      session.flight = carrierAction(session.flight);
      if (session.flight.carrier?.phase === "power") touch?.reset();
    }
    const padRead = pad.read(session.flight.throttle);
    // The right stick looks around while held and springs back to straight ahead when let go.
    if ((!seat?.active || seat.view === "chart") && map?.look(padRead.look, engine.getDeltaTime() / 1000)) { if (padLooking) { look.reset(); padLooking = false; } }
    else if (padRead.look) { look.yaw = padRead.look.yaw * Math.abs(padRead.look.yaw) * 2.7; look.pitch = padRead.look.pitch * Math.abs(padRead.look.pitch) * 1.1; padLooking = true; }
    else if (padLooking) { look.reset(); padLooking = false; }
    const { look: _look, ...padControls } = padRead;
    if (release && fighter) {
      const shot = fighter.fire(session.flight, id => radioTraffic?.cleared(id) ?? false);
      if (shot === "warned") panel?.warn({ keys: ["notCleared"], caption: lineText("notCleared") }, session.flight.simulationTime);
      if (shot === "fired" && !stores.simulated) sound?.thump(0.7, 0);
    } else if (release && !deckAction && missionsEnabled) releaseStores(stores, session.flight, groundHeight);
    const frameSeconds = engine.getDeltaTime() / 1000;
    const pilotControls = combineControls(input.controls(), touch?.read(session.flight.throttle, frameSeconds), padControls);
    if (cruisePilot && (!cruiseEligible() || (!holding && hasPilotInput(pilotControls)))) setCruisePilot(false);
    if (!holding) seat?.felt(pilotControls);
    takeControl.hidden = !cruisePilot && !seat?.handing;
    session.advance(cruisePilot ?? seat?.pilot ?? pilotControls, holding ? 0 : frameSeconds, terrainEnvironment, groundHeight,
      (state, seconds) => { vapour.step(state, seconds);
        if (fighter) {
          const others = trafficStates();
          for (const id of fighter.step(state, SIMULATION_STEP_SECONDS, [...others, ...exercise?.raid?.raiders ?? []].map(a => ({ ...a.state, id: a.id })), stores.objective === "contact" ? stores.contact : undefined)) {
            const { state } = others.find(a => a.id === id)!;
            state.down = true;
            radioTraffic?.shotDown(id, state);
          }
          radioTraffic?.lockedOn(fighter.radar.lock?.id);
        }
        radioTraffic?.observe(state, trafficStates, surfaceShips, panel?.landing, stores.talkdown, stores); if (exercise) exerciseNews.push(...stepExercise(exercise, state, stores, region.airfields, SIMULATION_STEP_SECONDS, fighter)); });
    // Agreeing to go, by radio or by setting off, makes the contact the navigator's target.
    const agreed = radioTraffic?.takeTask();
    if (agreed && stores.contact !== agreed) panel?.assign({ kind: "contact", contact: agreed });
    // Once a real job is over, the crew takes the exercise up again, or is free.
    const danger = radioTraffic?.danger, wasFighting = fighting;
    fighting = !!radioTraffic?.fighting;
    if (radioTraffic) {
      const waiting = exercise && exercise.phase !== "done" ? exerciseTask(exercise) : undefined, station = stores.patrol && !radioTraffic.patrol.end ? { kind: "patrol", charge: stores.patrol } as const : undefined;
      // A fight puts any other business with her aside, and afterwards the crew goes back to what it was doing.
      if (fighting) realCall = { over: false };
      else if (wasFighting && ((stores.objective === "target" && stores.selected === CRUISER_TARGET) || (stores.objective === "contact" && stores.contact === CRUISER_ID))) panel?.assign(waiting ?? { kind: "free" });
      else
      realCall = watchCall(radioTraffic, CRUISER_ID, stores.objective === "contact" ? stores.contact : undefined, waiting ? "BACK TO THE EXERCISE" : station ? "BACK TO YOUR STATION" : "NOTHING ELSE FOR NOW · FREE FLIGHT", session.flight.simulationTime);
      if (realCall.over) {
        // A mark for something that has gone would only lead the crew after it again.
        if (stores.contact && stores.contact !== CRUISER_ID && !radioTraffic.recognised(stores.contact)) map?.rub(stores.contact);
        panel?.assign(waiting ?? station ?? { kind: "free" });
        const line = realCall.status?.state !== "done" ? "jobOver" : waiting ? "backToExercise" : station ? "backToStation" : "jobDone";
        panel?.warn({ keys: [line], caption: lineText(line) }, session.flight.simulationTime);
      }
    }
    if (stores.patrol && radioTraffic?.patrol.end) {
      stores.patrol = undefined;
      if (onPatrol(stores)) panel?.assign({ kind: "free" });
    }
    const fire = gunfire.step(session.guns, session.flight, session.clock.seconds);
    chase.jolt = fire.jolt;
    for (const { loudness, delay } of fire.heard) sound?.thump(loudness, delay);
    if (session.flight.lost && !lost) sound?.thump(1, 0);
    const alerts = alertsFor(session.guns, session.flight);
    if (alerts.tone) sound?.alarm(alerts.tone);
    if (alerts.tone === "hit") { gunfire.state.jolt = 1; sound?.thump(1, 0); }
    for (const { id, state } of surfaceShips()) state.named = radioTraffic?.recognised(id);
    if (session.flight.simulationTime - keptAt >= 5) keepWorld();
    updateStores?.(stores);
    updateWorld(session.flight.positionNed.y, session.flight.positionNed.x, session.clock.seconds, missionsEnabled ? stores.ships : undefined);
    for (const { state } of surfaceShips()) cruiserView?.place(state.motion.north, state.motion.east, state.motion.heading, session.clock.seconds, state);
    if (exercise?.kind === "ship") { const { motion } = exercise.target; hulkView?.place(motion.north, motion.east, motion.heading, session.clock.seconds, exercise.target); }
    updateVisitors(camera.globalPosition);
    if (view === BACK_SEAT && seat) {
      const to = NAV_POSES[seat.view], ease = 1 - Math.exp(-engine.getDeltaTime() / 130);
      for (const key of ["right", "up", "forward", "pitch"] as const) navHead[key] += (to[key] - navHead[key]) * ease;
    }
    updateFlightPresentation(aircraft, camera, pilotCockpit, session.flight, view, view === BACK_SEAT ? { yaw: look.yaw, pitch: Math.max(-1.45, look.pitch + navHead.pitch - 0.56 * (seat?.covers ?? 0)) } : look, chase, head, view === PILOT ? headTracking.update(frameSeconds) : ZERO_POSE, holding ? 0 : frameSeconds,
      session.flight.altitudeMeters - session.flight.heightAboveGroundMeters);
    updateAirframe(session.flight, stores.bay.ticks / travelTicks);
    marshalling = missionsEnabled ? marshal.update(session.flight, stores.remaining, service, arkUse()) : undefined;
    updateShadow(session.flight, marshal);
    vapour.draw(view !== PILOT && view !== BACK_SEAT);
    updateExhaust(session.clock.seconds, session.flight.engineSpool);
    if (view === PILOT || view === BACK_SEAT) pilotCockpit.update(session.flight, frameSeconds, alerts);
    if (view === BACK_SEAT && seat) navCockpit?.update(session.flight, { toGo: map?.steering(), brakes: session.flight.airbrakePosition > 0.1, bay: stores.bay.ticks > 0, hook: !!session.flight.carrier?.hook, cleared: seat.cleared }, seat.fresh());
    if (view === PILOT && fighter) scope?.(fighter.radar.view(), fighter.cue(session.flight), frameSeconds);
    headTrackingUi?.update();
    updateFlightReadout(session.flight, panel?.landing);
    touch?.update(session.flight);
    // The mark is kept up to date while the crew stays with a contact, so the distance shown agrees with the job.
    if (realCall.watched && realCall.watched !== plotted) map?.plot([plotted = realCall.watched]);
    // The navigator plots what the radar has locked, so that the way to it is right in every view.
    const { lock } = fighter?.radar ?? {};
    // The exercise keeps its own raiders plotted until one is dealt with.
    if (lock && !realCall.watched && !(isRaider(lock.id) && lock.friendly) && session.flight.simulationTime - lockPlottedAt >= 1) {
      lockPlottedAt = session.flight.simulationTime;
      map?.plot([{ id: lock.id, name: contactName(lock.id, id => exercise?.raid?.raiders.find(r => r.id === id)?.name ?? (radioTraffic?.recognised(id) === false ? "Unidentified" : id === BADGER_ID ? "Soviet Badger" : "Soviet Bear")), friendly: lock.friendly, altitudeFt: Math.round(lock.altitude / 0.3048), track: { northMps: lock.northMps, eastMps: lock.eastMps },
        position: { bearing: Math.atan2(lock.east - session.flight.positionNed.y, lock.north - session.flight.positionNed.x) * 180 / Math.PI, rangeNm: Math.hypot(lock.east - session.flight.positionNed.y, lock.north - session.flight.positionNed.x) / 1852 } }]);
    }
    stores.mark = map?.fix();
    const guide = missionsEnabled ? strikeGuide(stores, session.flight, groundHeight) : null;
    // Once the aircraft is flying steadily, a link that asks for the back seat gets it.
    seat?.update(session.flight, stores, guide, session.clock.seconds, holding ? 0 : frameSeconds, holding);
    if (seatWanted && seat && !holding && seat.ready(session.flight)) { seatWanted = false; seat.take(); }
    const cue = guide ? updateMissionReadout(session.flight, stores, guide, arkUse(), marshalling, radioTraffic?.steer()) : "";
    const damage = session.flight.lost ? "AIRCRAFT LOST" : [alerts.banner, damageReport(session.flight)].filter(Boolean).join("\n");
    const warning = session.flight.lost ? damage : [alerts.banner, damageReport(session.flight)].filter(Boolean).join("\n");
    if (cockpitWarning.textContent !== warning) cockpitWarning.textContent = warning;
    cockpitWarning.classList.toggle("flash", alerts.attention);
    if (guide && exercise && exercise.phase !== "done") missionElement.textContent = awaitingOrders() ? "EXERCISE · STAND BY FOR ORDERS" : onExercise(stores) ? "EXERCISE · " + missionElement.textContent : realCall.call ? "REAL · " + missionElement.textContent
      : missionElement.textContent + (waitingNews(stores.objective, session.flight.simulationTime) ? "\nEXERCISE WAITING · CHOOSE IT ON MAP" : "");
    // Nothing about a real ship that is warning or shooting may look like part of an exercise.
    if (guide && danger && !session.flight.lost && stores.objective === "target" && stores.selected === CRUISER_TARGET) missionElement.textContent = "REAL · " + (missionElement.textContent ?? "").replace(TAG, "");
    else if (guide && danger && !session.flight.lost) {
      const at = surfaceShips()[0]?.state.motion, n = at ? at.north - session.flight.positionNed.x : 0, e = at ? at.east - session.flight.positionNed.y : 0;
      missionElement.textContent = `REAL · SOVIET CRUISER · ${headingText(Math.atan2(e, n))}° · ${(Math.hypot(n, e) / 1852).toFixed(1)} NM`;
    }
    const job = guide ? showTask(taskStatus(), session.flight.simulationTime) : undefined;
    if (job) {
      const line = missionElement.textContent ?? "";
      const guiding = document.body.classList.contains("is-on-deck") || ["ark", "lossiemouth"].includes(stores.objective) || / \d+ M · /.test(line);
      missionElement.textContent = taskText(line, job, { fresh: taskNews(job.todo, session.flight.simulationTime), guiding });
    }
    missionElement.dataset.task = job?.state ?? "";
    document.body.classList.toggle("has-task", !!job);
    document.body.classList.toggle("has-result", isResult(job));
    map?.task(job);
    // In the cockpit the warning line says it, except on the deck, where there is none.
    if (guide && damage && (view !== PILOT || document.body.classList.contains("is-on-deck"))) missionElement.textContent += "\n" + damage;
    // Phones have no room to say that nothing is asked of the player.
    document.body.classList.toggle("is-idle", missionElement.textContent === "FREE FLIGHT");
    const doing = exercise && exercise.phase !== "done" && !danger && onExercise(stores) ? "EXERCISE" : onPatrol(stores) ? "COMBAT AIR PATROL" : objectiveText(stores.objective, stores.training);
    if (guide && subtitle.textContent !== doing) subtitle.textContent = doing;
    if (session.flight.lost) aircraft.setEnabled(false);
    sound?.update(session.flight, view === BACK_SEAT ? PILOT : view, holding || !!session.flight.lost);
    if (alerts.call) panel?.warn(alerts.call, session.flight.simulationTime);
    panel?.update(session.flight, stores, guide, holding, warming, marshalling?.canPushBack);
    if (!holding && exerciseNews.length && !(exercise?.phase === "done" && servicing(service))) tellCrew();
    map?.update(session.flight, warming);
    servicePanel?.(session.flight, stores, service, holding);
    for (let i=0;i<traffic.length;i++) {
      const contact = session.registry.get(traffic[i].id)?.state as AutonomousAircraft | undefined;
      if (i === inspectIndex && contact) {
        const target = new Vector3(contact.east, contact.altitude + 2, contact.north);
        camera.position.copyFromFloats(contact.east + 35, contact.altitude + 12, contact.north - 45);
        camera.setTarget(target);
      }
    }
    if (params.get("inspect") === "exercise" && exercise) {
      const { motion } = exercise.target, raider = exercise.raid?.raiders[0]?.state;
      const height = Math.max(0, terrain.groundHeight(motion.east, motion.north));
      if (raider) {
        camera.position.copyFromFloats(raider.east + 30, raider.altitude + 8, raider.north + 30);
        camera.setTarget(new Vector3(raider.east, raider.altitude + 2, raider.north));
      } else {
        camera.position.copyFromFloats(motion.east + 150, height + 40, motion.north - 90);
        camera.setTarget(new Vector3(motion.east, height + 8, motion.north));
      }
    }
    if (params.get("inspect") === "cruiser") for (const { state: { motion } } of surfaceShips()) {
      camera.position.copyFromFloats(motion.east + 260, 60, motion.north - 160);
      camera.setTarget(new Vector3(motion.east, 10, motion.north));
    }
    drawFlak(session.guns.flatMap(g => g.bursts), fire.rounds, session.flight, session.clock.seconds);
    for (let i=0;i<traffic.length;i++) patrolViews[i](session.registry.get(traffic[i].id)?.state as AutonomousAircraft | undefined, camera.position);
    if (raiderView) {
      const { x, y, z } = camera.position, away = ({ state: s }: { state: AutonomousAircraft }) => Math.hypot(s.east - x, s.altitude - y, s.north - z);
      raiderView([...exercise?.raid?.raiders ?? []].sort((a, b) => away(a) - away(b))[0]?.state, camera.position, session.flight.simulationTime);
    }
    const wreck = fighter && trafficStates().find(a => isSovietAircraft(a.id) && a.state.down);
    if (fighter) drawMissiles?.(fighter.missiles, wreck && { ...wreck.state, id: wreck.id }, session.flight.simulationTime);
    scene.render();
    if (firstRender) {
      firstRender = false;
      markIosStage?.("first frame rendered");
    }
    if (view === PILOT) {
      const impact = guide?.impact;
      sight.draw(camera, pilotCockpit.eye, pilotCockpit.glass, session.flight, {
        impact: impact ? { x: impact.y, y: -impact.z, z: impact.x } : null,
        cue,
        target: lock && { x: lock.east, y: lock.altitude, z: lock.north },
        format: phantom ? "phantom-optical" : undefined,
      });
    } else sight.hide();
    updateFrameReadout(engine, performance.now() - startedAt);
    if (bench && !bench.done) {
      bench.simSeconds = session.flight.simulationTime;
      if (bench.simSeconds > 1) bench.frames.push(engine.getDeltaTime());
      const heap = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
      if (heap && bench.frames.length % 30 === 0) bench.heapMb.push(heap.usedJSHeapSize / 1048576);
      // Resource counts every 60 frames: textures, geometries, meshes, materials (leak check for long flights).
      if (bench.frames.length % 60 === 0) bench.resources.push([scene.textures.length, scene.getEngine().getLoadedTexturesCache().length, scene.geometries.length, scene.meshes.length, scene.materials.length]);
      if (bench.simSeconds >= benchSeconds) bench.done = true;
    }
  };
  syncRenderLoop();

  // iOS reports the rotated window size late, so resize on every signal and again shortly after rotation.
  window.addEventListener("resize", refit);
  window.visualViewport?.addEventListener("resize", refit);
  window.addEventListener("orientationchange", () => { for (const wait of [0, 150, 400, 900]) setTimeout(refit, wait); });
  new ResizeObserver(refit).observe(renderCanvas);
  // Second stage: keep the startup screen up while the terrain builds; the render loop lifts it once frames are steady.
  if (bench) startupElement.classList.add("is-hidden");
  else startupElement.textContent = "BUILDING TERRAIN…";
}
