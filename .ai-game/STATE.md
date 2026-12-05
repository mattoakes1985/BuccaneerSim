# Project State

## Product

* **One-sentence goal:** A browser-first naval strike flight simulator with fast-entry controls, a readable combat theatre, and cinematic high-fidelity rendering.
* **Current phase:** F1.3 ground-loop foundation — runway take-off and collision truth.

## Active task

* **Task ID:** F1.3
* **Turn type:** I1
* **Outcome:** Add a controllable runway start whose visible surface and FDM collision height agree, and prove a power/elevator lift-off without a target-speed shortcut.
* **Allowed scope:** Runway start state, tyre rolling/brake force correction, runway/terrain collision alignment, visible runway bounds, input routing and deterministic lift-off card.
* **Explicit exclusions:** Full landing gear configuration, flaps/sweep/airbrakes, carrier operations, historic take-off data, terrain-art polish, aircraft art, new combat/gameplay systems or claims that the visual ground scene is finished.
* **Acceptance proof:** `npm run typecheck`, `npm run test` including runway acceleration/lift-off, `npm run build`, and a Vite browser `T` runway start showing 0 KT at the visible runway rather than an airborne reset.
* **Run budget:** Small ground-handling pass.
* **Stop condition:** Commit a verified raw-control take-off route, document the ground-level visual mismatch that it reveals, and make it the next bounded visual task.
* **Status:** Complete

## Latest verified state

* **Date:** 2026-12-05
* **Build/check command and result:** `npm run typecheck`, `npm run test` (11 passing tests) and `npm run build` passed on 2026-12-05.
* **Visual/behavioural evidence:** `.ai-game/evidence/F1.3-2026-12-05-runway-start.md` — Vite/WebGPU `T` produced the stationary runway start at 0 KT, with the visible runway used by the collision-height query and `ALT AGL 8 FT` derived from it.
* **Performance evidence:** The HUD sampler must be recorded during the human F1.2b card; no new performance target is claimed by this ground pass.
* **Known failure or limitation:** Coefficients are original provisional design values, not a validated Buccaneer data set. There is no sweep/flap/gear configuration state, wind/turbulence, landing/taxi playtest, gamepad/HOTAS calibration or closed-loop human handling evidence. The visible aircraft remains a low-detail proxy. The static coastal background and simple terrain mesh are visibly incoherent at runway height; that is the next visual-truth task, not an acceptable finished result.

## Invariants

* Simulation state will be authoritative; rendering and HUD observe it.
* The aircraft, theatre, artwork and avionics must be original; reference games and historic aircraft inform principles only.
* Visual quality must scale from WebGPU to a WebGL2 fallback without changing simulation truth.
* Commit every verified milestone locally before starting the next task.

## Next candidate tasks

1. V2.1 — Replace the non-navigable coastal ground plate with an actual terrain/sky presentation that remains coherent at the runway and in flight; do not hide collision geometry with a scenic impostor.
2. F1.2b — Run the human handling card and tune only against exact recorded take-off, level/turn, approach, stall/recovery and touchdown observations; do not call values Buccaneer-like yet.
3. F2.1 — Add gamepad/HOTAS discovery, calibration, deadzones and remappable profiles after the raw keyboard human playtest.
4. F3.1 — Build one collision-true base → coastal landmark → recovery route only after F1 handling passes.

