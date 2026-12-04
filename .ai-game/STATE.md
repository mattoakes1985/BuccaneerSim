# Project State

## Product

* **One-sentence goal:** A browser-first naval strike flight simulator with fast-entry controls, a readable combat theatre, and cinematic high-fidelity rendering.
* **Current phase:** Phase 2 — theatre art and readability.

## Active task

* **Task ID:** P2.1
* **Turn type:** I1
* **Outcome:** Replace the empty flat-colour test world with an original, coherent low-level coastal theatre presentation.
* **Allowed scope:** Original generated atmosphere plate, procedural sea/terrain/landmarks, shadow and colour-grade tuning, camera framing, art records and visual proof.
* **Explicit exclusions:** Exact or licensed aircraft reproduction, weapons, radar, damage, cockpit switchology, campaign, multiplayer, gamepad/HOTAS input and a final scanned terrain dataset.
* **Acceptance proof:** `npm run typecheck`, `npm run build` and a real-browser capture with a visible coast, sea, depth cue and aircraft silhouette.
* **Run budget:** Medium — one focused theatre art pass.
* **Stop condition:** A default chase view reads as an atmospheric coastal range rather than a blank-blue visual spike; record limitations and stop.
* **Status:** Complete

## Latest verified state

* **Date:** 2026-12-04
* **Build/check command and result:** `npm run typecheck` and `npm run build` passed on 2026-12-04; `npm run test` remained green with 5 tests in the preceding controls milestone.
* **Visual/behavioural evidence:** `.ai-game/evidence/P2.1-2026-12-04-coastal-art-pass.md` — WebGPU browser capture showed a coastal horizon, detailed exterior presentation, route progression and no console errors.
* **Performance evidence:** 16.7 ms median / 17.8 ms 1% low after warm-up in the P2.1 browser capture.
* **Known failure or limitation:** The exterior is a generated chase-distance imposter, not an authored 3D aircraft; the horizon plate is not navigable terrain; force coefficients remain unvalidated tuning values; the initial rendering bundle is 1,305.50 kB gzip before the two image assets and needs an asset-loading budget.

## Invariants

* Simulation state will be authoritative; rendering and HUD observe it.
* The aircraft, theatre, artwork and avionics must be original; reference games and historic aircraft inform principles only.
* Visual quality must scale from WebGPU to a WebGL2 fallback without changing simulation truth.
* Commit every verified milestone locally before starting the next task.

## Next candidate tasks

1. P3.1 — Replace the chase-distance imposter with an authored original naval strike 3D hero-aircraft, materials and LOD prototype.
2. P2.2 — Add navigable terrain, water, vegetation and route landmarks that agree with visual collision/mission truth.
3. P4.1 — Add gamepad/HOTAS discovery, calibration, deadzones and remappable profiles after a keyboard human playtest.

