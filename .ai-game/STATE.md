# Project State

## Product

* **One-sentence goal:** A browser-first naval strike flight simulator with fast-entry controls, a readable combat theatre, and cinematic high-fidelity rendering.
* **Current phase:** F1.2 handling-card preparation — trim and observable state.

## Active task

* **Task ID:** F1.2a
* **Turn type:** I1
* **Outcome:** Make raw-flight handling observable and trimmable, then provide an honest human test card and source/assumption boundary.
* **Allowed scope:** Persistent pitch trim through elevator neutral, HUD attitude/AoA/trim telemetry, deterministic trim card, input documentation, assumption ledger and written human handling card.
* **Explicit exclusions:** Calling the human card passed without a person running it; claiming historic Buccaneer performance; auto-level/recovery assistance; gamepad mapping; terrain/art/gameplay expansion; third-party aircraft data.
* **Acceptance proof:** `npm run typecheck`, `npm run test` including persistent trim, `npm run build`, and a real Vite browser observation of non-zero trim persisting in the HUD after key release.
* **Run budget:** Small handling-observability pass.
* **Stop condition:** Commit the trimmable raw-control route, record exact human test instructions and state the remaining requirement for a person to run them.
* **Status:** Complete

## Latest verified state

* **Date:** 2026-12-05
* **Build/check command and result:** `npm run typecheck`, `npm run test` (10 passing tests) and `npm run build` passed on 2026-12-05.
* **Visual/behavioural evidence:** `.ai-game/evidence/F1.2a-2026-12-05-trim-and-telemetry.md` — Vite/WebGPU visibly showed 17% pitch trim retained after the bracket key was released, with pitch, bank and AoA telemetry.
* **Performance evidence:** The HUD sampler must be recorded during the human F1.2b card; no new performance target is claimed by this instrumentation pass.
* **Known failure or limitation:** Coefficients are original provisional design values, not a validated Buccaneer data set. There is no sweep/flap/gear configuration state, wind/turbulence, runway/taxi playtest, gamepad/HOTAS calibration or closed-loop human handling evidence. The visible aircraft remains a low-detail proxy and the coast background is still not collision-true terrain.

## Invariants

* Simulation state will be authoritative; rendering and HUD observe it.
* The aircraft, theatre, artwork and avionics must be original; reference games and historic aircraft inform principles only.
* Visual quality must scale from WebGPU to a WebGL2 fallback without changing simulation truth.
* Commit every verified milestone locally before starting the next task.

## Next candidate tasks

1. F1.2b — Run the human handling card and tune only against exact recorded take-off, level/turn, approach, stall/recovery and touchdown observations; do not call values Buccaneer-like yet.
2. F2.1 — Add gamepad/HOTAS discovery, calibration, deadzones and remappable profiles after the raw keyboard human playtest.
3. F2.2 — Add an explicit optional recovery-assistance mode only if novice playtest evidence calls for it; it must not alter the unassisted FDM.
4. F3.1 — Build one collision-true base → coastal landmark → recovery route only after F1 handling passes.

