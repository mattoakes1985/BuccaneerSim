# Project State

## Product

* **One-sentence goal:** A browser-first naval strike flight simulator with fast-entry controls, a readable combat theatre, and cinematic high-fidelity rendering.
* **Current phase:** F1.2c deployed handling diagnosis — structural FDM failure recorded; human handling validation pending.

## Active task

* **Task ID:** F1.2c
* **Turn type:** I1
* **Outcome:** Run the handling card on the deployed build, diagnose repeatable control/physics failures with deterministic runs, and correct only a measured input-capture fault.
* **Allowed scope:** Browser flight observations, deterministic FDM diagnosis, one bounded input-capture correction and updated evidence.
* **Explicit exclusions:** Broad coefficient retuning, aircraft/cockpit asset production, terrain streaming, joystick remapping, weapon systems and historic-performance claims.
* **Acceptance proof:** Exact-duration key trials, before/after deterministic traces, `npm run typecheck`, `npm run test`, `npm run build`, and live reset/input verification.
* **Run budget:** Medium diagnostic pass; stop after a rejected mass-only fix rather than tune blind.
* **Stop condition:** Commit the observed handling diagnosis and input-capture fix; leave the full human pilot card and source-led configuration model as the next gates.
* **Status:** Diagnostic complete; human playability validation pending

## Latest verified state

* **Date:** 2026-12-05
* **Build/check command and result:** `npm run typecheck`, `npm run test` (13 passing tests) and `npm run build` passed on 2026-12-05 after the rejected mass trial was reverted; the immediate reset/right-bank path was rechecked in local WebGPU.
* **Visual/behavioural evidence:** `.ai-game/evidence/F1.2c-2026-12-05-handling-diagnosis.md` — deployed WebGPU flight card exposed sustained high-power climb, over-consequential trim, automatic gate passage and a reset/input race. Deterministic reproduction confirmed the climb; an isolated mass increase failed takeoff and was reverted.
* **Reference flight observation:** `.ai-game/research/2026-12-05-ef2000-playable-observation.md` — EF2000 Free Flight was flown from ground start to terrain impact; two later Quick Combat sorties reviewed cameras, cockpit, HUD and an intercept with weapon fire against the deployed Buccaneer scene. The deployed sky is a flat painted backdrop. This is a player/visual reference, not validation of Buccaneer dynamics or EF2000 combat results.
* **Proposed rebuild plan:** `.ai-game/plans/2026-12-05-buccaneer-rebuild-plan.md` — source-led flight/control work, an authored S.2 aircraft/cockpit, and a streamed 600 × 600 km theatre supporting a 300 km strike sortie. Planning only; no implementation or performance proof is claimed.
* **Performance evidence:** V2.1’s 10.5-second WebGPU observation remains `17.4 MS` median and `26.9 MS` 1% low. The F1.4 live browser session reported `16.6 MS` median and `17.8 MS` 1% low after its short warm state; neither is a full-route budget result.
* **Known failure or limitation:** The 11,500 kg fixed-mass prototype lies below BAE's published takeoff figure and has no flap/BLC/gear/airbrake or fuel/load configuration. It is demonstrably not a validated or well-behaved Buccaneer FDM: a short rotation at full power led to excessive pitch and climb later. A human has not completed the handling card. The pilot overlay is not an S.2 cockpit; the aircraft is still a low-detail silhouette; terrain/sea end within kilometres and the sky remains painted. The requested MSFS/DCS visual and simulation bar remains unmet.

## Invariants

* Simulation state will be authoritative; rendering and HUD observe it.
* The aircraft, theatre, artwork and avionics must be original; reference games and historic aircraft inform principles only.
* Visual quality must scale from WebGPU to a WebGL2 fallback without changing simulation truth.
* Commit every verified milestone locally before starting the next task.

## Next candidate tasks

1. F0/F2 — Source a specific S.2 load/configuration envelope and implement configuration-aware takeoff/high-power handling behind the same manoeuvre card. Do not repeat mass-only coefficient tuning.
2. F1.2c-human — A human pilot completes takeoff, turn, approach and touchdown with exact observations before playability is claimed.
3. A0/A1 — Build the S.2 reference board and model a four-view original silhouette before surface detail.
4. W0/W1 — Establish a large-theatre coordinate/height contract and streamed terrain prototype; the current flat sky/short horizon is a visible limit in the pilot view.

