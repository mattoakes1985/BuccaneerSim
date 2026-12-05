# Project State

## Product

* **One-sentence goal:** A browser-first naval strike flight simulator with fast-entry controls, a readable combat theatre, and cinematic high-fidelity rendering.
* **Current phase:** A0/A1 Royal Navy S.2 exterior reference and authored silhouette.

## Active task

* **Task ID:** A0/A1
* **Turn type:** I1
* **Outcome:** Replace primitive S.2 exterior cues with a source-led authored mesh recognisable from chase, plan, side and front views.
* **Allowed scope:** S.2 visual reference and rights ledger, fuselage/wing/canopy/intake/tail geometry and materials, front inspection camera, browser evidence.
* **Explicit exclusions:** Flight physics, detailed cockpit systems, terrain, mission logic, imported third-party art and historical fidelity claim.
* **Acceptance proof:** Local WebGPU chase, profile, plan, front and runway views; no console errors; warmed frame time; `npm run typecheck`, `npm run test`, `npm run build`, `git diff --check`.
* **Run budget:** Medium; one exterior-focused modelling pass.
* **Stop condition:** Commit and deploy the verified exterior milestone, then stop before cockpit and world asset work.
* **Status:** Implemented locally; visual browser pass and automated checks passed. Detailed S.2 quality bar remains unmet.

## Latest verified state

* **Date:** 2026-12-05
* **Build/check command and result:** A0/A1 passed `npm run typecheck`, `npm run test` (18/18), `npm run build` and `git diff --check` on 2026-12-05. Existing Vite large-chunk warning remains; no FDM force coefficient changed.
* **Visual/behavioural evidence:** `.ai-game/evidence/A1-2026-12-05-exterior-browser-review.md` — local WebGPU runway, chase, pilot, profile, plan and front inspection; wing normal error corrected; no console errors. Reference ledger: `.ai-game/research/A0-s2-exterior-reference-board.md`.
* **Reference flight observation:** `.ai-game/research/2026-12-05-ef2000-playable-observation.md` — EF2000 Free Flight was flown from ground start to terrain impact; two later Quick Combat sorties reviewed cameras, cockpit, HUD and an intercept with weapon fire against the deployed Buccaneer scene. The deployed sky is a flat painted backdrop. This is a player/visual reference, not validation of Buccaneer dynamics or EF2000 combat results.
* **Proposed rebuild plan:** `.ai-game/plans/2026-12-05-buccaneer-rebuild-plan.md` — source-led flight/control work, an authored S.2 aircraft/cockpit, and a streamed 600 × 600 km theatre supporting a 300 km strike sortie. Planning only; no implementation or performance proof is claimed.
* **Performance evidence:** A0/A1 local warmed WebGPU runway readout: `16.6 MS` median and `20.8 MS` 1% low. No full-route/streaming, LOD or WebGL2 budget result.
* **Known failure or limitation:** The new exterior is an authored runtime mesh but lacks detailed cockpit, control surfaces, normal detail, historical markings, gear bays and LODs. The moving terrain is continuous but sparse and repeated; the sky remains a textured dome. The G1 target remains static with no full sortie. The live 11,500 kg FDM cannot represent the manual's 48,000 lb blown departure or 33,000 lb approach cases; it lacks selectable flap/BLC/gear/airbrake and fuel/load state and retains the excessive high-power climb. Human handling and full-route playtests remain undone. The requested MSFS/DCS visual and simulation bar remains unmet.

## Invariants

* Simulation state will be authoritative; rendering and HUD observe it.
* The aircraft, theatre, artwork and avionics must be original; reference games and historic aircraft inform principles only.
* Visual quality must scale from WebGPU to a WebGL2 fallback without changing simulation truth.
* Commit every verified milestone locally before starting the next task.

## Next candidate tasks

1. W1 — Author coastline, elevation, runway surroundings and scale landmarks across a long route; test tile transitions and route frame times on both backends.
2. A2 — Replace the CSS pilot frame with an original S.2-informed 3D pilot cockpit and real instruments; add model LOD and articulated surfaces when their simulation states exist.
3. F2.2 — Source the 48,000 lb clean S.2 fuel/stores mass breakdown and implement mass and gear/flap/droop/BLC state against D1/D2/A1/A2 in the flight card.
4. F1.2c-human — A human pilot completes takeoff, turn, approach and touchdown before playability is claimed. Defer G2 sortie expansion until the simulator foundation passes these checks.

