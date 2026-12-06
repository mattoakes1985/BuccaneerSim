# MediaPipe (head tracking)

* Runtime: `@mediapipe/tasks-vision` 1.3.0, Apache-2.0. `npm run dev` and `npm run build` copy its WASM files into `public/mediapipe/wasm/` (git-ignored) so they are served from our own origin.
* Model: `face_landmarker.task` (Google, float16). It is NOT in this repository. Unless a file exists at `public/mediapipe/face_landmarker.task`, the browser fetches it when head tracking is switched on from
  `https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task`.
  Its licence has not been checked by Claude (the download was blocked in the build sandbox): confirm against Google's model card before relying on it, and drop the file here to self-host it.
* The camera opens only after the player enables head tracking (button or H); frames stay in the browser and are never sent anywhere.
