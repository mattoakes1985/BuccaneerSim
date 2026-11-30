# Project State

## Product

* **One-sentence goal:** A browser-first naval strike flight simulator with fast-entry controls, a readable combat theatre, and cinematic high-fidelity rendering.
* **Current phase:** Phase 0 — project contract and technical spike.

## Active task

* **Task ID:** P0.1
* **Turn type:** I1
* **Outcome:** Establish a WebGPU-capable browser runtime, build command, canonical visual-test scene and baseline frame-time readout.
* **Allowed scope:** Build tooling; Babylon renderer setup; procedural test meshes/materials; camera/atmosphere; debug/performance overlay; project harness and research record.
* **Explicit exclusions:** Flight physics, real aircraft geometry, weapons, terrain streaming, campaign, external art packs, deployment and multiplayer.
* **Acceptance proof:** `npm run typecheck`, `npm run build`, and an observed browser capture of `P0.1-visual-baseline` showing the runtime and performance readout.
* **Run budget:** Medium — one focused setup and visual-spike pass.
* **Stop condition:** Baseline scene builds, opens and records a frame-time sample; record the next candidate task and stop.
* **Status:** Complete

## Latest verified state

* **Date:** 2026-11-30
* **Build/check command and result:** `npm run typecheck` and `npm run build` passed on 2026-11-30.
* **Visual/behavioural evidence:** `.ai-game/evidence/P0.1-2026-11-30-browser-baseline.md` — canonical real-browser scene observed with WebGPU and no console errors.
* **Performance evidence:** `.ai-game/evidence/P0.1-2026-11-30-browser-baseline.md` — 16.6 ms median / 18.2 ms 1% low after warm-up in the local in-app browser.
* **Known failure or limitation:** 1,302.04 kB gzip initial rendering bundle; P0.1 does not establish device-qualified budgets or WebGL2 parity.

## Invariants

* Simulation state will be authoritative; rendering and HUD observe it.
* The aircraft, theatre, artwork and avionics must be original; reference games and historic aircraft inform principles only.
* Visual quality must scale from WebGPU to a WebGL2 fallback without changing simulation truth.
* Commit every verified milestone locally before starting the next task.

## Next candidate tasks

1. P0.2 — Fixed-tick input and telemetry spike.
2. P1.1 — One-aircraft flight box: pitch, roll, throttle, camera and horizon.
3. P2.1 — Readable coastal theatre strip and fixed-route performance capture.

