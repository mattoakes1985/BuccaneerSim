# Project State

## Product

* **One-sentence goal:** A browser-first naval strike flight simulator with fast-entry controls, a readable combat theatre, and cinematic high-fidelity rendering.
* **Current phase:** A2.3 original exterior geometry pass reviewed; faithful S.2 art target remains open.

## Active task

* **Task ID:** A2.3
* **Turn type:** I1 exterior implementation
* **Outcome:** Replace the current schematic exterior with a more convincing original S.2 silhouette guided by the supplied drawings and measured GLB reference.
* **Allowed scope:** Airframe mesh and exterior materials in `src/main.ts`; matched browser views and evidence.
* **Explicit exclusions:** Third-party geometry or textures, cockpit instruments, flight physics, terrain and missions.
* **Acceptance proof:** Local plan, side, front and chase views inspected against references; no relevant browser errors; warmed frame time; `npm run typecheck`, `npm run test`, `npm run build`, `git diff --check`.
* **Run budget:** Medium; one bounded exterior shape pass and one correction pass if needed.
* **Stop condition:** Commit the verified exterior milestone and record remaining fidelity gaps before starting cockpit work.
* **Status:** Bounded exterior shape pass implemented and reviewed; recognisability improved, but faithful S.2 geometry acceptance remains unmet.

## Latest verified state

* **Date:** 2026-12-05
* **A2.3 exterior review:** `.ai-game/evidence/A2.3-2026-12-05-exterior-review.md` records WebGPU plan, profile, front and chase observations. The wing, canopy, nose and intakes improved; pod-like ducts and oversized rear taper remain. Warmed frame readouts were around 16.6–16.7 ms median and 19.0–20.6 ms 1% low; no browser console errors. Typecheck, 18 tests, build and diff check passed.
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
2. A2.4 — Replace overlapping procedural fuselage/duct lofts with a continuous authored S.2 exterior surface and correct the rear taper. Validate matched side/plan/front/chase silhouettes, materials, LODs and browser performance before calling it faithful. Cockpit detail follows exterior acceptance.
3. F2.2 — Source the 48,000 lb clean S.2 fuel/stores mass breakdown and implement mass and gear/flap/droop/BLC state against D1/D2/A1/A2 in the flight card.
4. F1.2c-human — A human pilot completes takeoff, turn, approach and touchdown before playability is claimed. Defer G2 sortie expansion until the simulator foundation passes these checks.

