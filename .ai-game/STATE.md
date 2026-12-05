# Project State

## Product

* **One-sentence goal:** A browser-first naval strike flight simulator with fast-entry controls, a readable combat theatre, and cinematic high-fidelity rendering.
* **Current phase:** V3.1 original hero-airframe proportion pass — verified baseline complete.

## Active task

* **Task ID:** V3.1
* **Turn type:** I1
* **Outcome:** Make the original airframe read at gameplay distance as a compact twin-engine, low-wing naval strike jet with the public Buccaneer S.2 length/span/height relationship, rather than a generic T-tailed tube.
* **Allowed scope:** Refine only the procedural aircraft geometry, material values, landing-gear visual presentation and chase-camera framing required to judge the model; use public feature descriptions and overall dimensions as ratio references; add no external mesh or aircraft texture.
* **Explicit exclusions:** Exact reproduction claims, copied drawings/geometry/markings, new FDM or configuration states, weapons, cockpit interaction, terrain/scenery changes, dependencies, high-detail LOD system, or a claim of finished aircraft art.
* **Acceptance proof:** `npm run typecheck`, `npm run test`, `npm run build`; real-browser `T` and `R` gameplay-camera captures; a documented length/span ratio audit; an evidence note that identifies what remains below a production aircraft-asset bar.
* **Run budget:** Small-to-medium single airframe pass.
* **Stop condition:** Commit one proportionally coherent original mesh revision and evidence at the actual chase camera; do not start a material library or terrain overhaul in this task.
* **Status:** Complete

## Latest verified state

* **Date:** 2026-12-05
* **Build/check command and result:** `npm run typecheck`, `npm run test` (11 passing tests) and `npm run build` passed on 2026-12-05.
* **Visual/behavioural evidence:** `.ai-game/evidence/V3.1-2026-12-05-airframe-proportion-pass.md` — Vite/WebGPU `T` and `R` captures showed the compacted original airframe at the visible runway and airborne chase views; the parameter audit is 19.98 m length / 14.0 m span = 1.43, against the public 1.44 S.2 reference ratio.
* **Performance evidence:** V2.1’s 10.5-second WebGPU observation remains `17.4 MS` median and `26.9 MS` 1% low. V3.1 changed only primitive proportions/material values, not the scene budget.
* **Known failure or limitation:** Coefficients are original provisional design values, not a validated Buccaneer data set. There is no sweep/flap/gear configuration state, wind/turbulence, landing/taxi playtest, gamepad/HOTAS calibration or closed-loop human handling evidence. The V3.1 airframe is still an original low-detail silhouette without authored surfaces, control animations, paint maps or LODs. Terrain is flat/tiled close to the strip and has no production LOD, detail objects, weather, shadows, clouds or authored theatre. The project does not meet the requested MSFS/DCS visual bar.

## Invariants

* Simulation state will be authoritative; rendering and HUD observe it.
* The aircraft, theatre, artwork and avionics must be original; reference games and historic aircraft inform principles only.
* Visual quality must scale from WebGPU to a WebGL2 fallback without changing simulation truth.
* Commit every verified milestone locally before starting the next task.

## Next candidate tasks

1. F1.2b — Run the human handling card and tune only against exact recorded take-off, level/turn, approach, stall/recovery and touchdown observations; do not call values Buccaneer-like yet.
2. F3.1 — Build one collision-true base → coastal landmark → recovery route only after F1 handling passes; do not make a larger theatre first.
3. V3.2 — Choose one production-airframe visual investment (original authored mesh detail, materials or a tested LOD), with an explicit browser triangle/texture/frame-time budget; do not add all three at once.
4. F2.1 — Add gamepad/HOTAS discovery, calibration, deadzones and remappable profiles after the raw keyboard human playtest.

