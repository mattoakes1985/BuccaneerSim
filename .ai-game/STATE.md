# Project State

## Product

* **One-sentence goal:** A browser-first naval strike flight simulator with fast-entry controls, a readable combat theatre, and cinematic high-fidelity rendering.
* **Current phase:** F0.1 S.2 configuration diagnosis — two bounded FDM corrections failed; the shipped flight model is unchanged.

## Active task

* **Task ID:** F0.1
* **Turn type:** D1
* **Outcome:** Establish an S.2 source/assumption ledger and test a bounded loaded-mass/high-lift handling correction against departure and clean-flight gates.
* **Allowed scope:** Primary-source research, deterministic FDM trials and a diagnosis record; revert unsuccessful model changes.
* **Explicit exclusions:** Aircraft/cockpit art, terrain, fuel/stores and airbrake systems, joystick mapping and historic-performance claims.
* **Acceptance proof:** Source ledger, exact 120 Hz trial traces, restored baseline `npm run typecheck`, `npm run test` and `npm run build`.
* **Run budget:** Medium; stop after two failed bounded FDM trials rather than make a third blind coefficient change.
* **Stop condition:** Record the coupled mass/high-lift/trim failure, restore shipped FDM, commit the diagnosis and stop.
* **Status:** Diagnosis complete; implementation blocked on a specific load-state and coupled flight envelope

## Latest verified state

* **Date:** 2026-12-05
* **Build/check command and result:** Restored F0.1 baseline passed `npm run typecheck`, `npm run test` (13/13), `npm run build` and `git diff --check` on 2026-12-05. The existing Vite large-chunk warning remains. No FDM source change was retained.
* **Visual/behavioural evidence:** `.ai-game/evidence/F0.1-2026-12-05-configuration-diagnosis.md` — BAE/RAF Museum source ledger and two bounded trials; an engine-fed high-lift trial restored takeoff but failed airborne pulse/energy checks and retained excessive clean-flight climb. Both trials were reverted. Prior deployed browser evidence is in `.ai-game/evidence/F1.2c-2026-12-05-handling-diagnosis.md`.
* **Reference flight observation:** `.ai-game/research/2026-12-05-ef2000-playable-observation.md` — EF2000 Free Flight was flown from ground start to terrain impact; two later Quick Combat sorties reviewed cameras, cockpit, HUD and an intercept with weapon fire against the deployed Buccaneer scene. The deployed sky is a flat painted backdrop. This is a player/visual reference, not validation of Buccaneer dynamics or EF2000 combat results.
* **Proposed rebuild plan:** `.ai-game/plans/2026-12-05-buccaneer-rebuild-plan.md` — source-led flight/control work, an authored S.2 aircraft/cockpit, and a streamed 600 × 600 km theatre supporting a 300 km strike sortie. Planning only; no implementation or performance proof is claimed.
* **Performance evidence:** V2.1’s 10.5-second WebGPU observation remains `17.4 MS` median and `26.9 MS` 1% low. The F1.4 live browser session reported `16.6 MS` median and `17.8 MS` 1% low after its short warm state; neither is a full-route budget result.
* **Known failure or limitation:** The live 11,500 kg fixed-mass prototype lies below BAE's published takeoff figure and has no flap/BLC/gear/airbrake or fuel/load configuration. A heavier mass plus provisional high lift did not resolve the high-power climb and changed airborne controls/energy. This is not a validated or well-behaved Buccaneer FDM. A human has not completed the handling card. The pilot overlay is not an S.2 cockpit; the aircraft is still a low-detail silhouette; terrain/sea end within kilometres and the sky remains painted. The requested MSFS/DCS visual and simulation bar remains unmet.

## Invariants

* Simulation state will be authoritative; rendering and HUD observe it.
* The aircraft, theatre, artwork and avionics must be original; reference games and historic aircraft inform principles only.
* Visual quality must scale from WebGPU to a WebGL2 fallback without changing simulation truth.
* Commit every verified milestone locally before starting the next task.

## Next candidate tasks

1. F0.2/F2 — Source a specific S.2 fuel/stores/load envelope and coupled departure/clean/approach points before implementing configuration-aware handling. Do not repeat mass-only or uncalibrated high-lift tuning.
2. F1.2c-human — A human pilot completes takeoff, turn, approach and touchdown with exact observations before playability is claimed.
3. A0/A1 — Build the S.2 reference board and model a four-view original silhouette before surface detail.
4. W0/W1 — Establish a large-theatre coordinate/height contract and streamed terrain prototype; the current flat sky/short horizon is a visible limit in the pilot view.

