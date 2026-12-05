# Project State

## Product

* **One-sentence goal:** A browser-first naval strike flight simulator with fast-entry controls, a readable combat theatre, and cinematic high-fidelity rendering.
* **Current phase:** Phase 2 — theatre art and readability.

## Active task

* **Task ID:** P2.2
* **Turn type:** I1
* **Outcome:** Restore genuine world-space aircraft presentation after the visual pass introduced a camera-facing imposter.
* **Allowed scope:** Remove the imposter asset and render path; preserve the authoritative 3D transform, coastal atmosphere and existing flight simulation; update records and proof.
* **Explicit exclusions:** Exact or licensed aircraft reproduction, another billboard or screenshot-only workaround, weapons, radar, damage, cockpit switchology, campaign, multiplayer and final terrain assets.
* **Acceptance proof:** `npm run test`, `npm run typecheck`, `npm run build`, and a real-browser control input that visibly advances the 3D flight mesh with no console errors.
* **Run budget:** Small corrective pass.
* **Stop condition:** The camera-facing aircraft is gone and the visible vehicle again occupies simulation world space; record the remaining true-3D asset gap and stop.
* **Status:** Complete

## Latest verified state

* **Date:** 2026-12-04
* **Build/check command and result:** `npm run typecheck` and `npm run build` passed on 2026-12-04; `npm run test` remained green with 5 tests in the preceding controls milestone.
* **Visual/behavioural evidence:** `.ai-game/evidence/P2.2-2026-12-04-true-3d-flight-mesh.md` — WebGPU browser input advanced the mission with a visible world-space aircraft mesh and no console errors.
* **Performance evidence:** Re-measure after the future true-3D hero asset; P2.1's atmosphere-only baseline was 16.7 ms median / 17.8 ms 1% low.
* **Known failure or limitation:** The visible aircraft is a low-detail 3D prototype, not an authored hero model; the horizon plate is not navigable terrain; force coefficients remain unvalidated tuning values; the initial rendering bundle is 1,305.37 kB gzip before the remaining atmosphere image and needs an asset-loading budget.

## Invariants

* Simulation state will be authoritative; rendering and HUD observe it.
* The aircraft, theatre, artwork and avionics must be original; reference games and historic aircraft inform principles only.
* Visual quality must scale from WebGPU to a WebGL2 fallback without changing simulation truth.
* Commit every verified milestone locally before starting the next task.

## Next candidate tasks

1. P3.1 — Replace the chase-distance imposter with an authored original naval strike 3D hero-aircraft, materials and LOD prototype.
2. P2.2 — Add navigable terrain, water, vegetation and route landmarks that agree with visual collision/mission truth.
3. P4.1 — Add gamepad/HOTAS discovery, calibration, deadzones and remappable profiles after a keyboard human playtest.

