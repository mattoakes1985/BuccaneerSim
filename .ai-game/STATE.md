# Project State

## Product

* **One-sentence goal:** A browser-first naval strike flight simulator with fast-entry controls, a readable combat theatre, and cinematic high-fidelity rendering.
* **Current phase:** F0.2 source-backed S.2 flight card — manual reference points and repeatable prototype gap measurement; live FDM unchanged.

## Active task

* **Task ID:** F0.2
* **Turn type:** I1
* **Outcome:** Use Royal Navy S.2 aircrew notes to define a configuration-specific departure/approach flight card and a repeatable current-prototype comparison command.
* **Allowed scope:** Primary-source research, source/assumption ledger, deterministic measurement script and package command.
* **Explicit exclusions:** FDM coefficient changes, aircraft/cockpit art, terrain, loadout/fuel implementation, joystick mapping and historic-performance claims.
* **Acceptance proof:** Cited 48,000 lb/142 KIAS blown departure and 33,000 lb/130 KIAS blown approach cases, `npm run flight:card`, `npm run typecheck`, `npm run test`, `npm run build` and `git diff --check`.
* **Run budget:** Medium; one bounded source and test-contract pass.
* **Stop condition:** Commit the reference card and comparison command, then stop before F2 implementation.
* **Status:** Flight card implemented and verified; exact fuel/stores breakdown remains unsourced.

## Latest verified state

* **Date:** 2026-12-05
* **Build/check command and result:** F0.2 passed `npm run flight:card`, `npm run typecheck`, `npm run test` (13/13), `npm run build` and `git diff --check` on 2026-12-05. Existing Vite large-chunk warning remains; no FDM source change was made.
* **Visual/behavioural evidence:** `.ai-game/research/F0.2-s2-flight-reference-card.md` — AP.4744B-AN S.2 handling data and target manoeuvre conditions. `npm run flight:card` measured prototype lift-off at 160 KT TAS/12 s and 38.1° pitch/+18,108 ft/min after a 2 s power increase plus 20 s hands-off; explicitly not comparable to the manual until mass/configuration and indicated speed are modelled. Prior browser flight evidence remains in `.ai-game/evidence/F1.2c-2026-12-05-handling-diagnosis.md`.
* **Reference flight observation:** `.ai-game/research/2026-12-05-ef2000-playable-observation.md` — EF2000 Free Flight was flown from ground start to terrain impact; two later Quick Combat sorties reviewed cameras, cockpit, HUD and an intercept with weapon fire against the deployed Buccaneer scene. The deployed sky is a flat painted backdrop. This is a player/visual reference, not validation of Buccaneer dynamics or EF2000 combat results.
* **Proposed rebuild plan:** `.ai-game/plans/2026-12-05-buccaneer-rebuild-plan.md` — source-led flight/control work, an authored S.2 aircraft/cockpit, and a streamed 600 × 600 km theatre supporting a 300 km strike sortie. Planning only; no implementation or performance proof is claimed.
* **Performance evidence:** V2.1’s 10.5-second WebGPU observation remains `17.4 MS` median and `26.9 MS` 1% low. The F1.4 live browser session reported `16.6 MS` median and `17.8 MS` 1% low after its short warm state; neither is a full-route budget result.
* **Known failure or limitation:** The live 11,500 kg fixed-mass prototype cannot represent the manual's 48,000 lb blown departure or 33,000 lb approach cases; it has no selectable flap/BLC/gear/airbrake or fuel/load configuration, and reports TAS rather than IAS. A heavier mass plus provisional high lift did not resolve the high-power climb. The exact fuel/stores breakdown of the chosen departure case has not been sourced. This is not a validated or well-behaved Buccaneer FDM. A human has not completed the handling card. The pilot overlay is not an S.2 cockpit; the aircraft is still a low-detail silhouette; terrain/sea end within kilometres and the sky remains painted. The requested MSFS/DCS visual and simulation bar remains unmet.

## Invariants

* Simulation state will be authoritative; rendering and HUD observe it.
* The aircraft, theatre, artwork and avionics must be original; reference games and historic aircraft inform principles only.
* Visual quality must scale from WebGPU to a WebGL2 fallback without changing simulation truth.
* Commit every verified milestone locally before starting the next task.

## Next candidate tasks

1. F2 — Source the 48,000 lb clean S.2 fuel/stores mass breakdown and implement mass, IAS and gear/flap/droop/BLC state against D1/D2/A1/A2 in the flight card. Do not repeat mass-only or uncalibrated high-lift tuning.
2. F1.2c-human — A human pilot completes takeoff, turn, approach and touchdown with exact observations before playability is claimed.
3. A0/A1 — Build the S.2 reference board and model a four-view original silhouette before surface detail.
4. W0/W1 — Establish a large-theatre coordinate/height contract and streamed terrain prototype; the current flat sky/short horizon is a visible limit in the pilot view.

