# Visual and systems roadmap (from the Codex review, pre head tracking)

* **Date:** 2026-12-07
* **Status:** Phase 0 review and baseline harness. No Phase 1 rendering change is made by this document.
* **Rule:** one phase at a time; each phase is shown against the baseline before the next starts. The user judges quality.

## Phase 0 findings: repository against roadmap

| Roadmap item | State in repo (observed) | Verdict |
| --- | --- | --- |
| Terrain data | OS Terrain 50: 50 m posts, 3200 x 3200, 10 km chunks (`scripts/build-terrain.py`, `src/terrain.ts`). Far chunks sampled at stride 5 (250 m). | Too coarse for 250 ft flight. Roadmap's 5 m LiDAR is 10x finer per axis. |
| Terrain LOD | Three levels in `src/worldView.ts`: detail < 9 km (2048 px texture per chunk), middle < 32 km (512 px), far = vertex colours. Skirts hide cracks. One chunk rebuilt per frame. | Exists, works, but resolution-limited. Rendered mesh and `terrainHeight` share the same diagonal (no render/collision mismatch). |
| Ground colour | Procedural (`groundColour`): height/slope bands, rotated illustrative field parcels, OS woodland and building footprints, OS map features painted into the texture. Not satellite colour. | Partly done. Fields are invented, not sourced. |
| Trees | One thin-instanced 5-sided cone, 14 m, within 2.2 km, on a regular grid where OS marks woodland. | Minimal. No variety, no LOD. |
| Buildings | OS footprints as oriented boxes within 4.5 km (walls + roofs, thin instances). | Geographic, but boxes only. Done at the scale-reference level. |
| Airfield | `src/airfield.ts` (147 lines). Not yet assessed in detail. | To review in P1. |
| Sea | Shader-ish StandardMaterial with swell and chop textures, sky reflection cube. | Exists; not yet assessed against a reference. |
| Cockpit fidelity (P2) | Largely done over many passes (grime, colour, dials, shroud, glints). | Mostly complete. Exterior aircraft was passed by the user. |
| Mechanical animation (P3) | GLB confirmed: 404 nodes, 101 meshes, 0 animation clips, 27 materials, 14 images. Gear is `setEnabled(state.gearPosition > 0.5)` (`main.ts`); flap and airbrake have sim state and HUD text only. | Not started. Needs Blender pivot work. |
| Head tracking (P4) | Implemented and user-verified: six axes, filtering, smoothing, H/J keys. Missing: isolated test page, worker inference, Continuity Camera notes, joystick recentre, formal perf numbers. | Mostly done. Remaining items are small. |
| Procedures and circuit (P5) | Flap/BLC/gear/airbrake modelled in `simulation.ts` with AP.4744B-calibrated lift increments. No circuit guidance or procedure checks. | Not started. Speeds in the roadmap are unverified starting points. |

## Baseline (this branch)

A repeatable benchmark flight is built into the game: `?bench=250` or `?bench=1000` (feet above ground), optional `&view=pilot` (default chase). It starts hands-off level at 118 m/s from a fixed point 3.8 km WSW of the runway midpoint on heading 063 and runs 31 s of simulation. Per-frame times and JS heap go to `window.__bench`. `scripts/` Playwright runner: see `.ai-game/evidence/BL1-*`.

Limitations, stated plainly:
* My sandbox renders in software (SwiftShader). Frame times there (about 1.3 s per frame) say nothing about a real GPU and must not be compared with one. Screenshots are valid for visual comparison.
* A GPU baseline needs the user to run the same URL on their machine and send the `__bench` summary (console: `JSON.stringify(__bench.frames.length)` etc.). A one-line copy helper will be added in P1.0.
* Asset load time here: about 5 s to ready in software mode (characterisation only).

## Ambition check for terrain (AGENTS.md section on ambition)

Bar (user-agreed in the roadmap, to be confirmed by the user's side-by-side judgement): at 250 ft the ground shows convincing speed and scale cues, varied surface, no popping or shimmer, no seams, and Lossiemouth is recognisable.

* Strong inference: a 50 m heightfield cannot reach this at 250 ft. Relief features that read at that height (dunes, field boundaries, the coastal edge, runway embankments) are 5 to 30 m across.
* Strong inference: the current ground texture method (2048 px over 10 km = about 4.9 m per pixel, painted procedurally) can carry 5 m LiDAR-derived detail, so the texture pipeline is keepable; the height data and tree/ground-cover layers are what must be replaced.
* Unknown: whether 5 m terrain for the whole 160 km theatre is affordable. It is not: 5 m over 160 km is 32,000 posts per axis. Proposal: 5 m (or 2 m where available) only for a Lossiemouth tile of about 10 x 10 km, with the existing 50 m data outside it. This is a scope reduction to agree with the user.
* Unverified: availability, format and licence of Scottish LiDAR (Scottish Remote Sensing Portal Phase 1 to 6, Open Government Licence) for the Lossiemouth area. Must be checked before committing. Sandbox network is allowlisted, so the user may need to download the tile.
* Flagged risk: if the data cannot be obtained, the fallback is to keep 50 m heights and add fine procedural relief and ground cover. That raises perceived detail but is invented, not sourced, and must be labelled so.

## Dependency order

1. P0 baseline and this plan (now). No dependency.
2. P1.0 shared terrain data source: obtain 5 m DTM for the Lossiemouth tile. Blocks P1.1 to P1.3.
3. P1.1 height and seam work: higher-resolution tile merged into the store so render and `groundHeight` use the same data. Blocks P1.2.
4. P1.2 ground materials: layered detail textures with distance blending and anti-repetition; Sentinel-2 or OS-feature colour. Independent of trees.
5. P1.3 trees, hedgerows, scale references placed from OS features. Needs P1.1 for ground heights.
6. P1.4 airfield surfaces and sea. Needs the airfield review.
7. P2 (remaining exterior material tweaks) and P3 (animation) are independent of P1 and of each other; P3 needs Blender pivot work on a copy of the GLB.
8. P4 remaining items are independent; may run in parallel at any time.
9. P5 depends on P3 (visible configuration) and on a validated flight model; indicative speeds stay unverified until checked against the Aircrew Notes.

## Smallest initial implementation with a visible gain

Recommendation (inference, not yet demonstrated): P1.2a only: replace the single procedural ground tint with two tiled detail textures (grass, ploughed or bare) blended by slope, height and distance with a noise-driven anti-repetition offset, applied in the existing 2048 px chunk texture pass. Reason: it gives the strongest speed and scale cue at 250 ft, needs no new data, and does not touch collision. Cost: low. It does not fix the 50 m relief, so the terrain bar remains unmet after it; it is a step, not the bar.

Then P1.0/P1.1 in parallel if LiDAR is obtainable.

## Pass conditions

* P0: baseline screenshots at 250 ft and 1000 ft exist, and the harness runs unattended. Evidence: `.ai-game/evidence/BL1-*`.
* P1.2a: same benchmark flight, side by side with BL1, user records a verdict on ground variation and scale at 250 ft. No new popping or shimmer in the 31 s flight. GPU frame time compared by the user's machine.

## Decisions needed from the user

* Confirm the Lossiemouth-only high-resolution tile scope (instead of the whole theatre).
* Can you download or supply the Scottish LiDAR tile, or should I try to fetch it?
* Confirm P1.2a first, then the data work.
