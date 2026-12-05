# Project State

## Product

* **One-sentence goal:** A browser-first naval strike flight simulator with fast-entry controls, a readable combat theatre, and cinematic high-fidelity rendering.
* **Current phase:** V4 simulator presentation repair — continuous coastal terrain, camera views and source-led silhouette correction.

## Active task

* **Task ID:** V4
* **Turn type:** I1
* **Outcome:** Replace the finite range terrain, add useful external views, and correct the most obvious S.2 silhouette errors.
* **Allowed scope:** Deterministic procedural coastal heightfield and moving mesh tiles, sea/sky horizon, camera presentation, original airframe visual geometry, evidence.
* **Explicit exclusions:** FDM force changes, new mission logic, detailed cockpit systems, asset import and historical fidelity claim.
* **Acceptance proof:** Local WebGPU runway/air-start chase, pilot, profile and plan views; terrain continuity test; frame time; `npm run typecheck`, `npm run test`, `npm run build`, `git diff --check`.
* **Run budget:** Medium; one bounded world/camera/airframe pass.
* **Stop condition:** Commit the observed visual milestone, then stop before a larger asset programme.
* **Status:** Implemented locally; browser and automated checks passed, but visual target remains unmet.

## Latest verified state

* **Date:** 2026-12-05
* **Build/check command and result:** V4 passed `npm run typecheck`, `npm run test` (18/18), `npm run build` and `git diff --check` on 2026-12-05. Existing Vite large-chunk warning remains; no FDM force coefficient changed.
* **Visual/behavioural evidence:** `.ai-game/evidence/V4-2026-12-05-world-camera-airframe.md` — deployed baseline and local WebGPU runway, chase, pilot, profile and plan review; sky clipping fixed; no console errors. G1 strike evidence remains in its own file.
* **Reference flight observation:** `.ai-game/research/2026-12-05-ef2000-playable-observation.md` — EF2000 Free Flight was flown from ground start to terrain impact; two later Quick Combat sorties reviewed cameras, cockpit, HUD and an intercept with weapon fire against the deployed Buccaneer scene. The deployed sky is a flat painted backdrop. This is a player/visual reference, not validation of Buccaneer dynamics or EF2000 combat results.
* **Proposed rebuild plan:** `.ai-game/plans/2026-12-05-buccaneer-rebuild-plan.md` — source-led flight/control work, an authored S.2 aircraft/cockpit, and a streamed 600 × 600 km theatre supporting a 300 km strike sortie. Planning only; no implementation or performance proof is claimed.
* **Performance evidence:** V4 local warmed WebGPU chase readout: `16.7 MS` median and `18.3 MS` 1% low. No full-route/streaming or WebGL2 budget result.
* **Known failure or limitation:** The moving terrain is continuous but visually sparse and repeated, and the sky remains a textured dome. The procedural aircraft is still a low-detail approximation; the pilot overlay is not an S.2 cockpit. The G1 target remains static with no full sortie. The live 11,500 kg FDM cannot represent the manual's 48,000 lb blown departure or 33,000 lb approach cases; it lacks selectable flap/BLC/gear/airbrake and fuel/load state and retains the excessive high-power climb. Human handling and full-route playtests remain undone. The requested MSFS/DCS visual and simulation bar remains unmet.

## Invariants

* Simulation state will be authoritative; rendering and HUD observe it.
* The aircraft, theatre, artwork and avionics must be original; reference games and historic aircraft inform principles only.
* Visual quality must scale from WebGPU to a WebGL2 fallback without changing simulation truth.
* Commit every verified milestone locally before starting the next task.

## Next candidate tasks

1. A0/A1 — Build a sourced S.2 multi-view reference board and an authored detailed airframe/cockpit asset with measured proportions and four-view browser signoff. The V4 procedural mesh is only a stand-in.
2. W1 — Author coastline, elevation, runway surroundings and scale landmarks across a long route; test tile transitions and route frame times on both backends.
3. F2.2 — Source the 48,000 lb clean S.2 fuel/stores mass breakdown and implement mass and gear/flap/droop/BLC state against D1/D2/A1/A2 in the flight card.
4. F1.2c-human — A human pilot completes takeoff, turn, approach and touchdown before playability is claimed. Defer G2 sortie expansion until the simulator foundation passes these checks.

