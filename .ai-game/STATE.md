# Project State

## Product

* **One-sentence goal:** A browser-first naval strike flight simulator with fast-entry controls, a readable combat theatre, and cinematic high-fidelity rendering.
* **Current phase:** Phase 1 — playable flight-box correction.

## Active task

* **Task ID:** P1.2
* **Turn type:** I1
* **Outcome:** Replace the failed prototype control contract with EF2000-style keyboard controls and a stable, readable assisted flight box.
* **Allowed scope:** Cursor-arrow pitch/roll, +/- throttle, comma/period rudder, force-model tuning, stable chase camera, original naval-strike silhouette, deterministic tests and records.
* **Explicit exclusions:** Exact or licensed aircraft reproduction, weapons, radar, damage, terrain collision beyond runway contact, cockpit switchology, campaign, multiplayer, gamepad/HOTAS implementation and final art assets.
* **Acceptance proof:** `npm run test`, `npm run typecheck`, `npm run build`, and a real-browser keyboard input check showing the aircraft stays airborne after release with no console errors.
* **Run budget:** Medium — one corrective controls and readability pass.
* **Stop condition:** Keyboard controls are explicit, throttle is separate, a short input recentres safely, and the result is recorded; defer controller support and final presentation.
* **Status:** Complete

## Latest verified state

* **Date:** 2026-12-04
* **Build/check command and result:** `npm run test` (5 passing), `npm run typecheck` and `npm run build` passed on 2026-12-04.
* **Visual/behavioural evidence:** `.ai-game/evidence/P1.2-2026-12-04-ef2000-control-browser-check.md` — real WebGPU browser check after arrows/+ input held 241 KT, 495 FT and 1.0 G with no console errors.
* **Performance evidence:** 16.7 ms median / 17.9 ms 1% low in the prior WebGPU route capture; measure again once the theatre art changes materially.
* **Known failure or limitation:** The current aircraft and theatre are procedural prototypes, not the art target; force coefficients remain unvalidated tuning values; 1,304.28 kB gzip initial rendering bundle remains to be addressed before production content.

## Invariants

* Simulation state will be authoritative; rendering and HUD observe it.
* The aircraft, theatre, artwork and avionics must be original; reference games and historic aircraft inform principles only.
* Visual quality must scale from WebGPU to a WebGL2 fallback without changing simulation truth.
* Commit every verified milestone locally before starting the next task.

## Next candidate tasks

1. P2.1 — Build a coherent low-level coastal theatre strip with art direction, route landmarks and a measured flight line.
2. P3.1 — Replace the procedural placeholder with an authored original naval strike hero-aircraft, materials and LOD prototype.
3. P4.1 — Add gamepad/HOTAS discovery, calibration, deadzones and remappable profiles after a keyboard human playtest.

