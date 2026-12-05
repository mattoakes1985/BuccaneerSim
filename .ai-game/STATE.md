# Project State

## Product

* **One-sentence goal:** A browser-first naval strike flight simulator with fast-entry controls, a readable combat theatre, and cinematic high-fidelity rendering.
* **Current phase:** A2.2 source-led S.2 geometry and 3D pilot cockpit pass; faithful art target remains open.

## Active task

* **Task ID:** A2.2
* **Turn type:** I1
* **Outcome:** Replace the oversized canopy and CSS cockpit with a more proportionate S.2 airframe and physical 3D pilot station guided by the user's drawings and photos.
* **Allowed scope:** Fuselage, wing, canopy and camera proportions; original 3D cockpit shell and live gauges; removal of CSS mock cockpit; browser evidence.
* **Explicit exclusions:** Flight physics, terrain, mission logic, unlicensed third-party art and historical fidelity claim.
* **Acceptance proof:** Local WebGPU chase, profile, plan, front and pilot views; no console errors; warmed frame time; `npm run typecheck`, `npm run test`, `npm run build`, `git diff --check`.
* **Run budget:** Medium; one corrective geometry and cockpit pass.
* **Stop condition:** Commit and deploy the verified milestone, then continue with an authored asset pass before seeking S.2 fidelity acceptance.
* **Status:** Implemented locally; browser and automated checks passed. User's faithful S.2 quality bar remains unmet.

## Latest verified state

* **Date:** 2026-12-05
* **Build/check command and result:** A2.2 passed `npm run typecheck`, `npm run test` (18/18), `npm run build` and `git diff --check` on 2026-12-05. Existing Vite large-chunk warning remains; no FDM force coefficient changed.
* **Visual/behavioural evidence:** `.ai-game/evidence/A2.2-2026-12-05-airframe-cockpit-review.md` — local WebGPU chase, pilot, profile, plan and front inspection; the CSS cockpit was removed and a 3D panel/canopy assembly observed; no console errors. Earlier reference ledger: `.ai-game/research/A0-s2-exterior-reference-board.md`.
* **Reference flight observation:** `.ai-game/research/2026-12-05-ef2000-playable-observation.md` — EF2000 Free Flight was flown from ground start to terrain impact; two later Quick Combat sorties reviewed cameras, cockpit, HUD and an intercept with weapon fire against the deployed Buccaneer scene. The deployed sky is a flat painted backdrop. This is a player/visual reference, not validation of Buccaneer dynamics or EF2000 combat results.
* **Proposed rebuild plan:** `.ai-game/plans/2026-12-05-buccaneer-rebuild-plan.md` — source-led flight/control work, an authored S.2 aircraft/cockpit, and a streamed 600 × 600 km theatre supporting a 300 km strike sortie. Planning only; no implementation or performance proof is claimed.
* **Performance evidence:** A2.2 local warmed WebGPU scene readout: `16.6 MS` median and `21.8 MS` 1% low. No full-route/streaming, LOD or WebGL2 budget result.
* **Known failure or limitation:** The exterior is still a simplified runtime mesh, with crude nacelle/fuselage blending and canopy glazing, no articulated surfaces, gear bays or LODs. The new 3D cockpit has live analogue needles but lacks the real pilot panel's instrument density, controls, labels and materials. The moving terrain is continuous but sparse and repeated; the sky remains a textured dome. The G1 target remains static with no full sortie. The live 11,500 kg FDM cannot represent the manual's 48,000 lb blown departure or 33,000 lb approach cases; it lacks selectable flap/BLC/gear/airbrake and fuel/load state and retains the excessive high-power climb. Human handling and full-route playtests remain undone. The requested MSFS/DCS visual and simulation bar remains unmet.

## Invariants

* Simulation state will be authoritative; rendering and HUD observe it.
* The aircraft, theatre, artwork and avionics must be original; reference games and historic aircraft inform principles only.
* Visual quality must scale from WebGPU to a WebGL2 fallback without changing simulation truth.
* Commit every verified milestone locally before starting the next task.

## Next candidate tasks

1. W1 — Author coastline, elevation, runway surroundings and scale landmarks across a long route; test tile transitions and route frame times on both backends.
2. A2.3 — Author a detailed S.2 exterior and cockpit mesh against the supplied orthographic drawings and pilot photographs. Validate matched side/plan/front/pilot silhouettes, materials, LODs and browser performance before calling it faithful.
3. F2.2 — Source the 48,000 lb clean S.2 fuel/stores mass breakdown and implement mass and gear/flap/droop/BLC state against D1/D2/A1/A2 in the flight card.
4. F1.2c-human — A human pilot completes takeoff, turn, approach and touchdown before playability is claimed. Defer G2 sortie expansion until the simulator foundation passes these checks.

