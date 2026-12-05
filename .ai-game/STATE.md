# Project State

## Product

* **One-sentence goal:** A browser-first naval strike flight simulator with fast-entry controls, a readable combat theatre, and cinematic high-fidelity rendering.
* **Current phase:** Flight-dynamics reset — raw-control rigid-body foundation.

## Active task

* **Task ID:** F1.1
* **Turn type:** I1
* **Outcome:** Replace the target-attitude flight box with an original, deterministic raw-control six-degree-of-freedom handling foundation.
* **Allowed scope:** Authoritative NED/body state, quaternion attitude, force/moment integration, engine spool, control-surface response, post-peak lift curve, three-point ground contact, renderer mapping, keyboard help and deterministic manoeuvre cards.
* **Explicit exclusions:** Claiming historic Buccaneer performance, copying a third-party aircraft model, accessibility/autopilot assistance, gamepad mapping, weapons, avionics, new terrain/art or a production JSBSim aircraft configuration.
* **Acceptance proof:** `npm run typecheck`, `npm run test` with raw-control/energy/stall/ground/presentation cards, `npm run build`, then a real Vite browser route showing the input contract and WebGPU scene.
* **Run budget:** Medium corrective implementation pass.
* **Stop condition:** Commit a testable FDM foundation that makes release centre surfaces—not aircraft attitude—and record the remaining data/playtest gaps.
* **Status:** Complete

## Latest verified state

* **Date:** 2026-12-05
* **Build/check command and result:** `npm run typecheck`, `npm run test` (9 passing tests) and `npm run build` passed on 2026-12-05.
* **Visual/behavioural evidence:** `.ai-game/evidence/F1.1-2026-12-05-raw-control-fdm.md` — the local Vite route rendered on WebGPU and exposed the revised elevator/aileron/rudder/latching-throttle/brake contract.
* **Performance evidence:** The browser's existing sampler reported a 16.7 ms median and 28.1 ms 1% low in the local F1.1 chase scene. This is a development observation, not a performance target.
* **Known failure or limitation:** Coefficients are original provisional design values, not a validated Buccaneer data set. There is no trim UI, sweep/flap/gear configuration state, wind/turbulence, runway/taxi playtest, gamepad/HOTAS calibration or closed-loop human handling evidence. The visible aircraft remains a low-detail proxy and the coast background is still not collision-true terrain.

## Invariants

* Simulation state will be authoritative; rendering and HUD observe it.
* The aircraft, theatre, artwork and avionics must be original; reference games and historic aircraft inform principles only.
* Visual quality must scale from WebGPU to a WebGL2 fallback without changing simulation truth.
* Commit every verified milestone locally before starting the next task.

## Next candidate tasks

1. F1.2 — Run a human handling card and tune against explicit take-off, level/turn, approach, stall/recovery and touchdown observations; add a source/assumption ledger before calling values Buccaneer-like.
2. F2.1 — Add gamepad/HOTAS discovery, calibration, deadzones and remappable profiles after the raw keyboard human playtest.
3. F2.2 — Add an explicit optional recovery-assistance mode only if novice playtest evidence calls for it; it must not alter the unassisted FDM.
4. F3.1 — Build one collision-true base → coastal landmark → recovery route only after F1 handling passes.

