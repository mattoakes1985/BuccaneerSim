# Project State

## Product

* **One-sentence goal:** A browser-first naval strike flight simulator with fast-entry controls, a readable combat theatre, and cinematic high-fidelity rendering.
* **Current phase:** G1 coastal strike interaction — pilot-commanded hit/miss/retry replaces the automatic navigation gate.

## Active task

* **Task ID:** G1
* **Turn type:** I1
* **Outcome:** Replace the automatic navigation gate with a short player-commanded strike objective, one store, release guidance, hit/miss and retry.
* **Allowed scope:** Original radar target geometry, deterministic ballistic store and mission state, Space input, HUD guidance/outcome, evidence and plan priority correction.
* **Explicit exclusions:** FDM force changes, weapon damage systems, threats, full theatre, aircraft art rework, campaign and historic weapons claims.
* **Acceptance proof:** Local WebGPU early miss, on-cue hit and R retry; deterministic hit/miss/single-store tests; `npm run typecheck`, `npm run test`, `npm run build`, `git diff --check`.
* **Run budget:** Medium; one bounded strike interaction.
* **Stop condition:** Commit and deploy the observed loop, then stop before a larger sortie.
* **Status:** Implemented; browser interaction and automated checks passed.

## Latest verified state

* **Date:** 2026-12-05
* **Build/check command and result:** G1 passed `npm run typecheck`, `npm run test` (16/16), `npm run build` and `git diff --check` on 2026-12-05. Existing Vite large-chunk warning remains; no FDM force coefficient changed.
* **Visual/behavioural evidence:** `.ai-game/evidence/G1-2026-12-05-strike-loop.md` — local WebGPU early Space release missed by 340 m; timed release on the cue disabled the radar; R rearmed the sortie. No console errors in the local browser. Previous IAS and flight-card evidence remains in F2.1/F0.2 files.
* **Reference flight observation:** `.ai-game/research/2026-12-05-ef2000-playable-observation.md` — EF2000 Free Flight was flown from ground start to terrain impact; two later Quick Combat sorties reviewed cameras, cockpit, HUD and an intercept with weapon fire against the deployed Buccaneer scene. The deployed sky is a flat painted backdrop. This is a player/visual reference, not validation of Buccaneer dynamics or EF2000 combat results.
* **Proposed rebuild plan:** `.ai-game/plans/2026-12-05-buccaneer-rebuild-plan.md` — source-led flight/control work, an authored S.2 aircraft/cockpit, and a streamed 600 × 600 km theatre supporting a 300 km strike sortie. Planning only; no implementation or performance proof is claimed.
* **Performance evidence:** V2.1’s 10.5-second WebGPU observation remains `17.4 MS` median and `26.9 MS` 1% low. The F1.4 live browser session reported `16.6 MS` median and `17.8 MS` 1% low after its short warm state; neither is a full-route budget result.
* **Known failure or limitation:** G1 is one static target on a few kilometres of terrain, with a drag-free store and no navigation legs, threats, egress, recovery or debrief. The live 11,500 kg FDM cannot represent the manual's 48,000 lb blown departure or 33,000 lb approach cases; it lacks selectable flap/BLC/gear/airbrake and fuel/load state and retains the excessive high-power climb. A human has not completed the handling or gameplay card. The pilot overlay is not an S.2 cockpit; the aircraft is still a low-detail silhouette; terrain/sea end within kilometres and the sky remains painted. The requested MSFS/DCS visual and simulation bar remains unmet.

## Invariants

* Simulation state will be authoritative; rendering and HUD observe it.
* The aircraft, theatre, artwork and avionics must be original; reference games and historic aircraft inform principles only.
* Visual quality must scale from WebGPU to a WebGL2 fallback without changing simulation truth.
* Commit every verified milestone locally before starting the next task.

## Next candidate tasks

1. G2/W0 — Define a multi-leg strike sortie and larger theatre contract so navigation, target run, egress and recovery create sustained gameplay. Keep the current short strike as a regression card.
2. F2.2 — Source the 48,000 lb clean S.2 fuel/stores mass breakdown and implement mass and gear/flap/droop/BLC state against D1/D2/A1/A2 in the flight card. Do not repeat mass-only or uncalibrated high-lift tuning.
3. F1.2c-human — A human pilot completes takeoff, turn, approach and touchdown, then the G1 strike and retry card, before playability is claimed.
4. A0/A1 — Build the S.2 reference board and model a four-view original silhouette before surface detail.

