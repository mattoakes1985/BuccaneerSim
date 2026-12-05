# Project State

## Product

* **One-sentence goal:** A browser-first naval strike flight simulator with fast-entry controls, a readable combat theatre, and cinematic high-fidelity rendering.
* **Current phase:** V2.1 collision-true visual foundation — verified baseline complete.

## Active task

* **Task ID:** V2.1
* **Turn type:** I1
* **Outcome:** Replace the non-navigable coast plate with a camera-readable sky/terrain/sea scene whose rendered land is the same heightfield used for collision; establish the minimum original Buccaneer-informed silhouette needed to judge scale in the chase camera.
* **Allowed scope:** Remove the flat scenic plate; use a sky dome and one actual visual/collision terrain heightfield; align runway, apron and sea; tune terrain material visibility; replace the generic flight mesh with an original, low-detail silhouette informed by public dimensions and feature descriptions.
* **Explicit exclusions:** Production-quality global scenery, copied aircraft geometry/textures/markings, exact historic aerodynamic claims, new FDM modes, weapons, cockpit systems, foliage/asset streaming/LOD systems, carrier operations, and a claim of MSFS/DCS visual parity.
* **Acceptance proof:** `npm run typecheck`, `npm run test`, `npm run build`; a real-browser `T` capture proving ground is present beside the visible runway; a real-browser `R` capture proving the same land appears from the flight camera; visual dossier and evidence that identify remaining art limitations; a 10-second HUD frame-time sample.
* **Run budget:** Medium, one bounded visual-truth and silhouette pass.
* **Stop condition:** Commit a verified collision-true visual baseline and explicitly record why it is still only a prototype, with the next art task isolated rather than expanded opportunistically.
* **Status:** Complete

## Latest verified state

* **Date:** 2026-12-05
* **Build/check command and result:** `npm run typecheck`, `npm run test` (11 passing tests) and `npm run build` passed on 2026-12-05.
* **Visual/behavioural evidence:** `.ai-game/evidence/V2.1-2026-12-05-visual-truth-baseline.md` — Vite/WebGPU `T` showed `1 KT` and `ALT AGL 8 FT` on the textured, collision-backed runway terrain; `R` showed the same terrain from the airborne chase view.
* **Performance evidence:** After a 10.5-second local WebGPU warm-up, the on-screen sampler reported `17.4 MS` median and `26.9 MS` 1% low. This is a baseline observation, not a performance target or hardware-general claim.
* **Known failure or limitation:** Coefficients are original provisional design values, not a validated Buccaneer data set. There is no sweep/flap/gear configuration state, wind/turbulence, landing/taxi playtest, gamepad/HOTAS calibration or closed-loop human handling evidence. The V2.1 airframe is an original low-detail silhouette; terrain is flat/tiled close to the strip and has no production LOD, detail objects, weather, shadows, clouds or authored theatre. It does not meet the requested MSFS/DCS visual bar.

## Invariants

* Simulation state will be authoritative; rendering and HUD observe it.
* The aircraft, theatre, artwork and avionics must be original; reference games and historic aircraft inform principles only.
* Visual quality must scale from WebGPU to a WebGL2 fallback without changing simulation truth.
* Commit every verified milestone locally before starting the next task.

## Next candidate tasks

1. V3.1 — Build one original, documented hero-aircraft asset/LOD pass around the proven silhouette, including a material/geometry budget and gameplay-distance review; do not use a downloaded or copied aircraft mesh.
2. F1.2b — Run the human handling card and tune only against exact recorded take-off, level/turn, approach, stall/recovery and touchdown observations; do not call values Buccaneer-like yet.
3. F3.1 — Build one collision-true base → coastal landmark → recovery route only after F1 handling passes; do not make a larger theatre first.
4. F2.1 — Add gamepad/HOTAS discovery, calibration, deadzones and remappable profiles after the raw keyboard human playtest.

