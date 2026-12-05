# Project State

## Product

* **One-sentence goal:** A browser-first naval strike flight simulator with fast-entry controls, a readable combat theatre, and cinematic high-fidelity rendering.
* **Current phase:** F2.1 ideal IAS instrument — manual-speed units now visible; mass/high-lift FDM still provisional.

## Active task

* **Task ID:** F2.1
* **Turn type:** I1
* **Outcome:** Add ideal subsonic indicated-speed telemetry and show it in the HUD while physics keeps true airspeed.
* **Allowed scope:** Derived airspeed state, instrument labels, flight-card output, one physical conversion test and evidence.
* **Explicit exclusions:** Mass/force coefficient changes, flaps/BLC/gear/loadout implementation, art, terrain and historic-performance claims.
* **Acceptance proof:** Sea-level IAS≈TAS and high-altitude IAS<TAS, 120 Hz determinism, local browser HUD/console check, `npm run flight:card`, `npm run typecheck`, `npm run test`, `npm run build`, `git diff --check`.
* **Run budget:** Medium; one bounded instrument correction.
* **Stop condition:** Commit and deploy the measured IAS telemetry; then stop before mass/high-lift calibration.
* **Status:** Implemented; local WebGPU instrument check and automated checks passed.

## Latest verified state

* **Date:** 2026-12-05
* **Build/check command and result:** F2.1 passed `npm run flight:card`, `npm run typecheck`, `npm run test` (14/14), `npm run build` and `git diff --check` on 2026-12-05. Existing Vite large-chunk warning remains; no FDM force coefficient changed.
* **Visual/behavioural evidence:** `.ai-game/evidence/F2.1-2026-12-05-ias-telemetry.md` — local WebGPU pilot HUD showed IAS at 226–227 KT without console errors. The card measured 160 KIAS/160 KT TAS lift-off and a 227.5→270.6 KIAS power response still ending at 38.1° pitch/+18,108 ft/min. The source manual cases remain in `.ai-game/research/F0.2-s2-flight-reference-card.md` and are not yet comparable to the current mass/configuration.
* **Reference flight observation:** `.ai-game/research/2026-12-05-ef2000-playable-observation.md` — EF2000 Free Flight was flown from ground start to terrain impact; two later Quick Combat sorties reviewed cameras, cockpit, HUD and an intercept with weapon fire against the deployed Buccaneer scene. The deployed sky is a flat painted backdrop. This is a player/visual reference, not validation of Buccaneer dynamics or EF2000 combat results.
* **Proposed rebuild plan:** `.ai-game/plans/2026-12-05-buccaneer-rebuild-plan.md` — source-led flight/control work, an authored S.2 aircraft/cockpit, and a streamed 600 × 600 km theatre supporting a 300 km strike sortie. Planning only; no implementation or performance proof is claimed.
* **Performance evidence:** V2.1’s 10.5-second WebGPU observation remains `17.4 MS` median and `26.9 MS` 1% low. The F1.4 live browser session reported `16.6 MS` median and `17.8 MS` 1% low after its short warm state; neither is a full-route budget result.
* **Known failure or limitation:** The live 11,500 kg fixed-mass prototype cannot represent the manual's 48,000 lb blown departure or 33,000 lb approach cases; it has no selectable flap/BLC/gear/airbrake or fuel/load configuration. IAS is ideal subsonic pitot/calibrated speed with no instrument or installation errors, not a measured Buccaneer calibration. A heavier mass plus provisional high lift did not resolve the high-power climb. The exact fuel/stores breakdown of the chosen departure case has not been sourced. This is not a validated or well-behaved Buccaneer FDM. A human has not completed the handling card. The pilot overlay is not an S.2 cockpit; the aircraft is still a low-detail silhouette; terrain/sea end within kilometres and the sky remains painted. The requested MSFS/DCS visual and simulation bar remains unmet.

## Invariants

* Simulation state will be authoritative; rendering and HUD observe it.
* The aircraft, theatre, artwork and avionics must be original; reference games and historic aircraft inform principles only.
* Visual quality must scale from WebGPU to a WebGL2 fallback without changing simulation truth.
* Commit every verified milestone locally before starting the next task.

## Next candidate tasks

1. F2.2 — Source the 48,000 lb clean S.2 fuel/stores mass breakdown and implement mass and gear/flap/droop/BLC state against D1/D2/A1/A2 in the flight card. Do not repeat mass-only or uncalibrated high-lift tuning.
2. F1.2c-human — A human pilot completes takeoff, turn, approach and touchdown with exact observations before playability is claimed.
3. A0/A1 — Build the S.2 reference board and model a four-view original silhouette before surface detail.
4. W0/W1 — Establish a large-theatre coordinate/height contract and streamed terrain prototype; the current flat sky/short horizon is a visible limit in the pilot view.

