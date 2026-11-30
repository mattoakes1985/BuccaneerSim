# Project State

## Product

* **One-sentence goal:** A browser-first naval strike flight simulator with fast-entry controls, a readable combat theatre, and cinematic high-fidelity rendering.
* **Current phase:** Phase 0 — project contract and technical spike.

## Active task

* **Task ID:** P0.2
* **Turn type:** I1
* **Outcome:** Prove fixed-step control-state progression and observable telemetry in the visual test range.
* **Allowed scope:** Pure fixed-step state/controls; keyboard input mapping; the existing aircraft proxy/camera; telemetry HUD; automated deterministic test; project records.
* **Explicit exclusions:** Aerodynamic fidelity claims, ground contact, terrain collision, weapons, cockpit systems, new visual assets, campaign, multiplayer and deployment.
* **Acceptance proof:** `node --test src/simulation.test.ts`, `npm run typecheck`, `npm run build`, plus a real-browser observation of input changing telemetry.
* **Run budget:** Medium — one focused fixed-tick and telemetry pass.
* **Stop condition:** Equal simulated duration gives equal results across two render cadences; HUD observes keyboard controls; record the next task and stop.
* **Status:** Complete

## Latest verified state

* **Date:** 2026-11-30
* **Build/check command and result:** `npm run test`, `npm run typecheck` and `npm run build` passed on 2026-11-30.
* **Visual/behavioural evidence:** `.ai-game/evidence/P0.2-2026-11-30-fixed-step-controls.md` — browser input test showed speed, throttle and load telemetry changing on WebGPU with no console errors.
* **Performance evidence:** `.ai-game/evidence/P0.1-2026-11-30-browser-baseline.md` — 16.6 ms median / 18.2 ms 1% low after warm-up in the local in-app browser.
* **Known failure or limitation:** Control values are test-rig proxies, not validated aerodynamics; 1,302.99 kB gzip initial rendering bundle remains to be addressed before production content.

## Invariants

* Simulation state will be authoritative; rendering and HUD observe it.
* The aircraft, theatre, artwork and avionics must be original; reference games and historic aircraft inform principles only.
* Visual quality must scale from WebGPU to a WebGL2 fallback without changing simulation truth.
* Commit every verified milestone locally before starting the next task.

## Next candidate tasks

1. P1.1 — One-aircraft flight box: tune pitch, roll, throttle, chase camera and horizon against a handling test.
2. P2.1 — Readable coastal theatre strip and fixed-route performance capture.
3. P3.1 — Original hero-aircraft silhouette, material and LOD prototype.

