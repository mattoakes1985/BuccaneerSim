# Project State

## Product

* **One-sentence goal:** A browser-first naval strike flight simulator with fast-entry controls, a readable combat theatre, and cinematic high-fidelity rendering.
* **Current phase:** A2.3 original exterior geometry pass reviewed; faithful S.2 art target remains open.

## Active task

* **Task ID:** FR3 (see `plans/foundation-reset.md`), merged to `main` (4e39dda)
* **Outcome:** Real Moray coast, terrain, sea, buildings and woodland.
* **Status:** First pass merged. User (2026-12-06): "OK LOOKING BETTER!" but town has no roads, sky has a break, ground is low res. Second pass (1363163): roads, rivers, railway, painted ground, new sky, sea reflection face order fixed. Merged and deployed 2026-12-06 (dep-dcaaljjrjlhs739bb8t0, live). Not yet judged.
* **Evidence:** `evidence/FR3-roads-sky.png` (software WebGL2).
* **Open:** frame rate and WebGPU unchecked on real hardware; painting a near ground chunk took 47-102 ms in headless Chromium, so a stutter is likely when crossing chunks; field pattern is invented; no crash detection; 3D trees and buildings appear only near the aircraft.
* **Earlier:** FR2 flight merged; user: "handling is alright for now. it can get better".

## Quality bar status

Aircraft passed by the user. Flight, world and cockpit are unmet. Repeated passes on the previous methods are closed.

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
* Licensed third-party assets and data are allowed with recorded licence and credit.
* Visual quality must scale from WebGPU to a WebGL2 fallback without changing simulation truth.
* Commit every verified milestone locally before starting the next task.

## Next candidate tasks

Follow the order in `plans/foundation-reset.md`. Earlier candidate tasks are superseded.
