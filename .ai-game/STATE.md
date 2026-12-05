# Project State

## Product

* **One-sentence goal:** A browser-first naval strike flight simulator with fast-entry controls, a readable combat theatre, and cinematic high-fidelity rendering.
* **Current phase:** F1.2b digital raw-control handling calibration — deterministic/browser baseline complete.

## Active task

* **Task ID:** F1.2b
* **Turn type:** I1
* **Outcome:** Rebalance raw digital elevator, aileron and rudder authority and repair the direct elevator-to-wing-lift error so the keyboard handling card produces an understandable pitch/roll/yaw and load relationship.
* **Allowed scope:** Instrument and test the existing original FDM; tune control/moment coefficients and keyboard axis shaping against measured response envelopes; correct the elevator/lift force path and update control evidence.
* **Explicit exclusions:** Historic performance claims, sourced aircraft data substitution, auto-level/recovery aid, configuration systems, terrain/art changes, joystick remapping, weapon systems, or blind retuning after the defined envelope passes.
* **Acceptance proof:** `npm run typecheck`, `npm run test`, `npm run build`; a deterministic pulse/hold handling card that establishes baseline stability, limited pitch response, stronger aileron than rudder bank authority, persistent throttle/trim and no auto-level; a real browser observation of the live raw-control route.
* **Run budget:** Medium one-pass control-calibration task.
* **Stop condition:** Commit one measured control-authority revision with before/after diagnostics and explicit limits; leave a human flight-test card for the player rather than claiming a human result.
* **Status:** Complete

## Latest verified state

* **Date:** 2026-12-05
* **Build/check command and result:** `npm run typecheck`, `npm run test` (11 passing tests) and `npm run build` passed on 2026-12-05.
* **Visual/behavioural evidence:** `.ai-game/evidence/F1.2b-2026-12-05-digital-control-calibration.md` — deterministic and Vite/WebGPU holds showed shaped keyboard pitch, substantially stronger aileron bank, limited rudder roll and load building through angle of attack.
* **Reference flight observation:** `.ai-game/research/2026-12-05-ef2000-playable-observation.md` — EF2000 Free Flight was flown from ground start to terrain impact; two later Quick Combat sorties reviewed cameras, cockpit, HUD and an intercept with weapon fire against the deployed Buccaneer scene. The deployed sky is a flat painted backdrop. This is a player/visual reference, not validation of Buccaneer dynamics or EF2000 combat results.
* **Proposed rebuild plan:** `.ai-game/plans/2026-12-05-buccaneer-rebuild-plan.md` — source-led flight/control work, an authored S.2 aircraft/cockpit, and a streamed 600 × 600 km theatre supporting a 300 km strike sortie. Planning only; no implementation or performance proof is claimed.
* **Performance evidence:** V2.1’s 10.5-second WebGPU observation remains `17.4 MS` median and `26.9 MS` 1% low. F1.2b changed coefficient values/tests only; the live browser control check reported `16.7 MS` median and `17.7 MS` 1% low after its short warm state.
* **Known failure or limitation:** Coefficients are original provisional design values, not a validated Buccaneer data set. The handling pass is deterministic and browser-observed but has not yet been completed by a human using the written card. There is no sweep/flap/gear configuration state, wind/turbulence, landing/taxi playtest or gamepad/HOTAS calibration. The V3.1 airframe remains a low-detail original silhouette without authored surfaces, control animations, paint maps or LODs. Terrain is flat/tiled near the strip and has no production LOD, detail objects, weather, shadows, clouds or authored theatre. The project does not meet the requested MSFS/DCS visual bar.

## Invariants

* Simulation state will be authoritative; rendering and HUD observe it.
* The aircraft, theatre, artwork and avionics must be original; reference games and historic aircraft inform principles only.
* Visual quality must scale from WebGPU to a WebGL2 fallback without changing simulation truth.
* Commit every verified milestone locally before starting the next task.

## Next candidate tasks

1. F1.4 — Add a forward flight view with horizon, pitch/bank/heading and energy instruments, then run matched pulse/release manoeuvres. The hands-on EF2000 reference in `.ai-game/research/2026-12-05-ef2000-playable-observation.md` shows why this feedback is necessary.
2. F1.2c — Have a human run the written handling card and tune only from exact recorded take-off, level/turn, approach, stall/recovery and touchdown observations; do not call values Buccaneer-like yet.
3. F3.1 — Build one collision-true base → coastal landmark → recovery route with explicit success/failure and retry.
4. V3.2 — Choose one original aircraft detail or terrain investment with a browser budget.

