# Current development state
Updated 2026-12-29. This is the short handover, not a historical log.

## Product
Northern Spear (working title): evolve the existing browser Buccaneer simulator into a persistent British Cold War aviation theatre. Preserve the playable Buccaneer and browser-first performance. Historical year and exact fleet assignments remain provisional.

## Current milestone
Main includes E06.4a radar picture (9524915) and the follow-on role requirements (92336ca). The radar report is a text readout of simulation truth. Radio playback, mobile validation, model rigging and HOTAS menu navigation remain open.

The VIS9 cockpit review branch is based on 92336ca. It adds an authored sight and rebuilt gauge panels fitted to the accepted lower pilot view. Straight-ahead and oblique views and a head-tracking sweep are in the VIS9 evidence. User visual review is pending.

## Existing baseline
TypeScript/Vite/Babylon.js, WebGPU with WebGL2 fallback; fixed-step 120 Hz flight simulation; modular terrain, carrier, fleet, navigator, input and cockpit code. Existing test command: npm run test; also npm run typecheck and npm run build.
VIS7 and VIS8 are deployed milestones. Typecheck, production build and 221 tests passed on the VIS9 review branch. Rear observer station and shared carrier occupancy remain open.

## User-reported priorities
HOTAS mapping; cockpit completion; less repetitive navigator with position/altitude/approach guidance; Kinloss and Inverness; shoreline and cloud jitter; outer terrain, vegetation, buildings, water and canopy spray. See plans/northern-spear-roadmap.md.

## Invariants
Simulation truth independent of rendering; preserve existing behaviour during refactors; licensed assets with provenance; evidence before claiming quality; commit verified milestones. Existing quality bars and K1 stalled-method rule remain in force.

## Handover
Keep this file under 5 kB where practical. Record only current task, verified baseline, open issues and next step. Append milestone evidence to STATE.md and ITERATION_LOG.csv; consult historical sections selectively. Verify branch and current code before relying on historical status.
