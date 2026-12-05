# Project State

## Product

* **One-sentence goal:** A browser-first naval strike flight simulator with fast-entry controls, a readable combat theatre, and cinematic high-fidelity rendering.
* **Current phase:** F1.4 pilot view and keyboard contract — deterministic/browser baseline complete.

## Active task

* **Task ID:** F1.4
* **Turn type:** I1
* **Outcome:** Correct EF2000-style keyboard pitch and brake mapping; add a forward pilot view with horizon and flight/energy readouts plus a chase-view toggle.
* **Allowed scope:** Input mapping, pilot/chase camera presentation, readouts, control documentation and observed browser proof.
* **Explicit exclusions:** Coefficient retuning, sourced aircraft data substitution, aircraft/cockpit asset production, terrain streaming, joystick remapping, weapon systems and historic-performance claims.
* **Acceptance proof:** `npm run typecheck`, `npm run test`, `npm run build`; keyboard-sign test and real-browser runway, pull-up, bank and camera-toggle observations.
* **Run budget:** Medium single-milestone control/view pass.
* **Stop condition:** Commit the verified control/view change with browser evidence and leave the human handling card for the player.
* **Status:** Complete

## Latest verified state

* **Date:** 2026-12-05
* **Build/check command and result:** `npm run typecheck`, `npm run test` (13 passing tests) and `npm run build` passed on 2026-12-05.
* **Visual/behavioural evidence:** `.ai-game/evidence/F1.4-2026-12-05-pilot-view-controls.md` — WebGPU runway/pilot view, 500 ms Down pull-up, 1-second Right bank and C chase toggle were observed. The earlier raw-control envelope remains in `.ai-game/evidence/F1.2b-2026-12-05-digital-control-calibration.md`.
* **Reference flight observation:** `.ai-game/research/2026-12-05-ef2000-playable-observation.md` — EF2000 Free Flight was flown from ground start to terrain impact; two later Quick Combat sorties reviewed cameras, cockpit, HUD and an intercept with weapon fire against the deployed Buccaneer scene. The deployed sky is a flat painted backdrop. This is a player/visual reference, not validation of Buccaneer dynamics or EF2000 combat results.
* **Proposed rebuild plan:** `.ai-game/plans/2026-12-05-buccaneer-rebuild-plan.md` — source-led flight/control work, an authored S.2 aircraft/cockpit, and a streamed 600 × 600 km theatre supporting a 300 km strike sortie. Planning only; no implementation or performance proof is claimed.
* **Performance evidence:** V2.1’s 10.5-second WebGPU observation remains `17.4 MS` median and `26.9 MS` 1% low. The F1.4 live browser session reported `16.6 MS` median and `17.8 MS` 1% low after its short warm state; neither is a full-route budget result.
* **Known failure or limitation:** Coefficients are original provisional design values, not a validated Buccaneer data set. The handling pass is deterministic and browser-observed but has not yet been completed by a human using the written card. The new pilot display is a functional overlay, not a modelled S.2 cockpit. There is no flap/gear configuration state, wind/turbulence, landing/taxi playtest or gamepad/HOTAS calibration. The V3.1 airframe remains a low-detail original silhouette without authored surfaces, control animations, paint maps or LODs. Terrain and sea end within a few kilometres, so the airborne forward view can still show mostly the painted sky. The project does not meet the requested MSFS/DCS visual bar.

## Invariants

* Simulation state will be authoritative; rendering and HUD observe it.
* The aircraft, theatre, artwork and avionics must be original; reference games and historic aircraft inform principles only.
* Visual quality must scale from WebGPU to a WebGL2 fallback without changing simulation truth.
* Commit every verified milestone locally before starting the next task.

## Next candidate tasks

1. F1.2c — Have a human run the updated handling card and tune only from exact recorded take-off, level/turn, approach, stall/recovery and touchdown observations; do not call values Buccaneer-like yet.
2. A0/A1 — Build the S.2 reference board and model a four-view original silhouette before surface detail.
3. W0/W1 — Establish a large-theatre coordinate/height contract and streamed terrain prototype; the current flat sky/short horizon is a visible limit in the pilot view.
4. F3.1 — Build one collision-true coastal strike sortie with explicit success/failure and retry.

