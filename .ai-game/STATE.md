# Project State

## Product

* **One-sentence goal:** A browser-first naval strike flight simulator with fast-entry controls, a readable combat theatre, and cinematic high-fidelity rendering.
* **Current phase:** A2.3a supplied-GLB proportion audit complete; faithful authored S.2 art target remains open.

## Active task

* **Task ID:** A2.3a
* **Turn type:** R1 reference audit
* **Outcome:** Inspect the user-supplied GLB and record usable exterior proportions, provenance and limitations for an original S.2 mesh.
* **Allowed scope:** Read-only asset inspection; derivative review silhouettes; research and evidence notes.
* **Explicit exclusions:** Shipping or adapting the third-party GLB, changing aircraft/cockpit geometry, flight physics, terrain or missions.
* **Acceptance proof:** GLB opens; aligned plan, side and front silhouettes; recorded dimensions and licence; `git diff --check`.
* **Run budget:** Medium; one bounded asset audit.
* **Stop condition:** Commit the reference card and review evidence, then begin the authored A2.3 mesh as a separate task.
* **Status:** Audit complete; source model is useful for broad proportions, but S.2 variant and cockpit accuracy remain unverified.

## Latest verified state

* **Date:** 2026-12-05
* **Supplied model audit:** `.ai-game/research/A2.3a-supplied-glb-reference.md` records a 19.35 × 13.68 unit aligned exterior envelope, three review silhouettes, CC BY 4.0 provenance and the limits of variant/material inspection. No source mesh is shipped.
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

