/**
 * Webcam head tracking: opens the camera only when asked, runs MediaPipe's face landmarker on the
 * main thread at a throttled rate, and hands the calibrated pose to the render loop. The maths lives
 * in headTracking.ts. Detection is synchronous, so the rate backs off if it costs too much frame time;
 * moving it to a worker is the planned next step once the model is confirmed to load on real hardware.
 */
import type { FaceLandmarker } from "@mediapipe/tasks-vision";
import {
  DEFAULT_TUNING, ZERO_POSE, createSmoother, createTracker, stepSmoother, eulerYxz, poseFromMatrix, recentre, relativeRotation, updateWithPose, updateWithoutFace,
  type RawPose, type TrackedPose,
} from "./headTracking";

export type TrackingState = "off" | "loading" | "calibrating" | "tracking" | "lost" | "error";
export interface TrackingStatus { state: TrackingState; message: string }

/** Self-hosted copy first, then Google's own hosting of the same Apache-2.0 model. */
const LOCAL_MODEL = "/mediapipe/face_landmarker.task";
const REMOTE_MODEL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
const WASM_PATH = "/mediapipe/wasm";
const SENSITIVITY_KEY = "buccaneer.headtracking.sensitivity";
/** The face must be seen steadily for this long, after enabling or re-centring, before its pose becomes neutral. */
const CALIBRATION_SECONDS = 0.8;
/** Follow speed of the per-frame smoother, radians per second: about 0.07 s to settle, a little lag for a lot less stepping. */
const SMOOTHING_OMEGA = 16;

export interface HeadTrackingService {
  status: () => TrackingStatus;
  onStatus: (listener: (status: TrackingStatus) => void) => void;
  enable: () => Promise<void>;
  disable: () => void;
  /** Makes the present head pose the neutral one. */
  recentre: () => void;
  sensitivity: () => number;
  setSensitivity: (value: number) => void;
  /** Called every rendered frame; returns the pose to add to the camera. */
  update: (seconds: number) => TrackedPose;
  /** Raw yaw/pitch/roll (radians, camera axes) of the last face, for the debug readout. */
  debug: () => { yaw: number; pitch: number; roll: number; x: number; y: number; z: number; detectMs: number; hz: number } | null;
}

export function createHeadTrackingService(): HeadTrackingService {
  let state: TrackingState = "off";
  let message = "Head tracking off";
  const listeners: Array<(s: TrackingStatus) => void> = [];
  const set = (next: TrackingState, text: string): void => {
    if (next === state && text === message) return;
    state = next; message = text; for (const l of listeners) l({ state, message });
  };

  let sensitivity = 1;
  try { const saved = Number(localStorage.getItem(SENSITIVITY_KEY)); if (saved >= 0.2 && saved <= 2.5) sensitivity = saved; } catch { /* storage may be unavailable */ }

  let tracker = createTracker();
  let output: TrackedPose = { ...ZERO_POSE };
  // Follows `output` every rendered frame so the camera moves smoothly between the tracker's 20-30 Hz updates.
  let smoother = createSmoother();
  let latest: RawPose | null = null;
  let calibratingSince = Number.NaN;
  let wantRecentre = false;
  let landmarker: FaceLandmarker | null = null;
  let stream: MediaStream | null = null;
  let video: HTMLVideoElement | null = null;
  // Each enable or disable bumps this, so a slow start that is cancelled cannot finish later.
  let session = 0;
  let nextAllowed = 0;
  let interval = 1 / 30;
  let detectMs = 0, hz = 0, lastDetect = 0;
  let lastDebug: ReturnType<HeadTrackingService["debug"]> = null;
  let frameHandle = 0;
  let pausedByVisibility = false;

  const stopCamera = (): void => {
    if (frameHandle && video && "cancelVideoFrameCallback" in video) (video as HTMLVideoElement & { cancelVideoFrameCallback: (h: number) => void }).cancelVideoFrameCallback(frameHandle);
    if (frameHandle) cancelAnimationFrame(frameHandle);
    frameHandle = 0;
    stream?.getTracks().forEach(track => track.stop());
    stream = null;
    if (video) { video.pause(); video.srcObject = null; video.remove(); }
    video = null;
    try { landmarker?.close(); } catch { /* already closed */ }
    landmarker = null;
  };

  const reset = (): void => { tracker = createTracker(); output = { ...ZERO_POSE }; smoother = createSmoother(); latest = null; calibratingSince = Number.NaN; lastDebug = null; };

  const fail = (id: number, text: string): void => {
    if (id !== session) return;
    stopCamera(); reset(); set("error", text);
  };

  const detect = (id: number, nowMs: number): void => {
    if (id !== session || !landmarker || !video) return;
    const now = nowMs / 1000;
    if (now >= nextAllowed && video.readyState >= 2 && !pausedByVisibility) {
      const began = performance.now();
      let result;
      try { result = landmarker.detectForVideo(video, nowMs); } catch (error) { fail(id, `Tracking stopped: ${(error as Error).message}`); return; }
      const took = performance.now() - began;
      detectMs += (took - detectMs) * 0.1;
      // Back off if detection eats the frame budget, and recover slowly.
      interval = detectMs > 12 ? Math.min(1 / 15, interval * 1.1) : Math.max(1 / 30, interval * 0.99);
      nextAllowed = now + interval;
      if (lastDetect) hz += (1 / Math.max(now - lastDetect, 1e-3) - hz) * 0.1;
      lastDetect = now;
      const matrix = result.facialTransformationMatrixes?.[0];
      const raw = matrix ? poseFromMatrix(matrix.data, now) : null;
      if (raw) {
        latest = raw;
        const e = eulerYxz(relativeRotation([1, 0, 0, 0, 1, 0, 0, 0, 1], raw.rotation));
        lastDebug = { yaw: e.yaw, pitch: e.pitch, roll: e.roll, x: raw.x, y: raw.y, z: raw.z, detectMs, hz };
        if (state === "calibrating" || state === "loading" || wantRecentre) {
          if (Number.isNaN(calibratingSince)) calibratingSince = now;
          if (now - calibratingSince >= CALIBRATION_SECONDS) {
            recentre(tracker, raw); wantRecentre = false; calibratingSince = Number.NaN;
            set("tracking", "Head tracking on");
          } else set("calibrating", "Hold still, looking at the screen");
        } else {
          output = updateWithPose(tracker, raw, DEFAULT_TUNING, sensitivity);
          set("tracking", "Head tracking on");
        }
      } else {
        calibratingSince = Number.NaN;
      }
    }
    schedule(id);
  };

  const schedule = (id: number): void => {
    if (id !== session || !video) return;
    const v = video as HTMLVideoElement & { requestVideoFrameCallback?: (cb: (now: number) => void) => number };
    frameHandle = v.requestVideoFrameCallback ? v.requestVideoFrameCallback(now => detect(id, now)) : requestAnimationFrame(now => detect(id, now));
  };

  const modelUrl = async (): Promise<string> => {
    try {
      const head = await fetch(LOCAL_MODEL, { method: "HEAD" });
      if (head.ok && !(head.headers.get("content-type") ?? "").includes("text/html")) return LOCAL_MODEL;
    } catch { /* fall through to the remote copy */ }
    return REMOTE_MODEL;
  };

  document.addEventListener("visibilitychange", () => {
    pausedByVisibility = document.hidden;
    if (document.hidden && state !== "off") output = { ...ZERO_POSE };
    // A tab left in the background may have a stale pose: start the calibration again on return.
    if (!document.hidden && (state === "tracking" || state === "lost")) { calibratingSince = Number.NaN; wantRecentre = true; }
  });

  return {
    status: () => ({ state, message }),
    onStatus: listener => { listeners.push(listener); },
    sensitivity: () => sensitivity,
    setSensitivity: value => {
      sensitivity = Math.max(0.2, Math.min(2.5, value));
      try { localStorage.setItem(SENSITIVITY_KEY, String(sensitivity)); } catch { /* ignore */ }
    },
    debug: () => lastDebug,
    enable: async () => {
      if (state !== "off" && state !== "error") return;
      const id = ++session;
      reset(); set("loading", "Starting camera");
      if (!navigator.mediaDevices?.getUserMedia) { fail(id, "This browser cannot use a camera here (needs https or localhost)"); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, frameRate: 30, facingMode: "user" }, audio: false });
      } catch (error) {
        const name = (error as DOMException).name;
        fail(id, name === "NotAllowedError" ? "Camera permission was refused" : name === "NotFoundError" ? "No camera found" : `Camera error: ${(error as Error).message}`);
        return;
      }
      if (id !== session) { stream.getTracks().forEach(track => track.stop()); return; }
      stream.getVideoTracks()[0].addEventListener("ended", () => fail(id, "Camera was disconnected"));
      video = document.createElement("video");
      video.playsInline = true; video.muted = true; video.srcObject = stream;
      video.style.cssText = "position:fixed;width:1px;height:1px;opacity:0;pointer-events:none";
      document.body.append(video);
      try { await video.play(); } catch (error) { fail(id, `Camera could not start: ${(error as Error).message}`); return; }
      set("loading", "Loading face model");
      try {
        const vision = await import("@mediapipe/tasks-vision");
        const files = await vision.FilesetResolver.forVisionTasks(WASM_PATH);
        const url = await modelUrl();
        landmarker = await vision.FaceLandmarker.createFromOptions(files, {
          baseOptions: { modelAssetPath: url, delegate: "CPU" },
          runningMode: "VIDEO", numFaces: 1, outputFacialTransformationMatrixes: true,
          outputFaceBlendshapes: false,
        });
      } catch (error) {
        fail(id, `Face model failed to load: ${(error as Error).message}`);
        return;
      }
      if (id !== session) { try { landmarker?.close(); } catch { /* ignore */ } landmarker = null; return; }
      nextAllowed = 0; interval = 1 / 30; detectMs = 0; hz = 0; lastDetect = 0;
      set("calibrating", "Hold still, looking at the screen");
      schedule(id);
    },
    disable: () => {
      session += 1;
      stopCamera(); reset(); wantRecentre = false;
      set("off", "Head tracking off");
    },
    recentre: () => {
      if (state === "off" || state === "error" || state === "loading") return;
      // Neutral is taken once the face has been steady, so that a shaky key press does not fix a bad pose.
      wantRecentre = true; calibratingSince = Number.NaN;
      set("calibrating", "Hold still, looking at the screen");
    },
    update: seconds => {
      if (state === "off" || state === "error" || state === "loading") return output;
      const seen = latest ? latest.time : Number.NaN;
      const clock = performance.now() / 1000;
      if (!Number.isNaN(seen) && clock - seen > DEFAULT_TUNING.holdSeconds && state === "tracking") set("lost", "Face lost");
      else if (state === "lost" && clock - seen <= DEFAULT_TUNING.holdSeconds) set("tracking", "Head tracking on");
      if (state === "lost") output = updateWithoutFace(tracker, clock, seconds, DEFAULT_TUNING);
      return stepSmoother(smoother, output, seconds, SMOOTHING_OMEGA);
    },
  };
}
