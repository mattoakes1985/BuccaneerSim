// Copies MediaPipe's WASM runtime from node_modules into public/ so it is served from our own origin.
import { cpSync, existsSync, mkdirSync } from "node:fs";
const from = "node_modules/@mediapipe/tasks-vision/wasm";
if (!existsSync(from)) { console.warn("copy-mediapipe: @mediapipe/tasks-vision is not installed, skipping"); process.exit(0); }
mkdirSync("public/mediapipe", { recursive: true });
cpSync(from, "public/mediapipe/wasm", { recursive: true });
