# Project State

## Product

* **One-sentence goal:** A browser-first naval strike flight simulator with fast-entry controls, a readable combat theatre, and cinematic high-fidelity rendering.
* **Current phase:** Flight-dynamics reset — browser FDM foundation.

## Active task

* **Task ID:** F0.1
* **Turn type:** R1
* **Outcome:** Decide whether a browser-native nonlinear FDM can be loaded and advanced through the actual Vite delivery path before rewriting the simulator.
* **Allowed scope:** JSBSim WebAssembly dependency evaluation, original non-aircraft integrity configuration, Node/browser smoke proof, Vite compatibility configuration, decision record and evidence.
* **Explicit exclusions:** Shipping an upstream aircraft model, calling the probe a Buccaneer model, replacing the player aircraft, visual work, terrain, weapons, avionics or gameplay.
* **Acceptance proof:** `npm run test`, `npm run typecheck`, `npm run build`, and `jsbsim-spike.html` visibly reporting a loaded, initialised 120-step result in a Vite browser.
* **Run budget:** Medium technical decision spike.
* **Stop condition:** Record whether the Vite browser path is technically viable, its licensing/data caveats and the smallest next production task; do not expand into a flight model in this spike.
* **Status:** Complete

## Latest verified state

* **Date:** 2026-12-05
* **Build/check command and result:** `npm run test` passed 6 tests, `npm run typecheck` passed and `npm run build` passed on 2026-12-05.
* **Visual/behavioural evidence:** `.ai-game/evidence/F0.1-2026-12-05-jsbsim-browser-spike.md` — Vite's real browser route reported `loaded: true`, `initialized: true`, 120 fixed steps and approximately one simulated second.
* **Performance evidence:** The integrity probe completed 120 JSBSim steps in the browser. A full-frame-time route is deliberately deferred until an aircraft FDM is connected.
* **Known failure or limitation:** The live simulator still uses the invalidated target-attitude flight box. The JSBSim integration is beta and currently proves only a small original test vehicle; it includes no aircraft data. The visible aircraft is low-detail, the horizon plate is not navigable terrain and the scenery/physics scales remain unvalidated.

## Invariants

* Simulation state will be authoritative; rendering and HUD observe it.
* The aircraft, theatre, artwork and avionics must be original; reference games and historic aircraft inform principles only.
* Visual quality must scale from WebGPU to a WebGL2 fallback without changing simulation truth.
* Commit every verified milestone locally before starting the next task.

## Next candidate tasks

1. F1.1 — Define an original, data-led naval-strike FDM state/control contract and flight-test card; replace target attitude with raw input semantics.
2. F1.2 — Add a second deterministic backend test for trim, power-on/off energy, coordinated turn, stall onset/recovery and ground-contact behaviour.
3. F2.1 — Add gamepad/HOTAS discovery, calibration, deadzones and remappable profiles after the raw keyboard human playtest.
4. F3.1 — Build one collision-true base → coastal landmark → recovery route only after F1 handling passes.

