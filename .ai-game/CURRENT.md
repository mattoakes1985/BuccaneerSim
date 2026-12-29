# Current development state
Updated 2026-12-29. This is the short handover, not a historical log.

## Product
Northern Spear (working title): evolve the existing browser Buccaneer simulator into a persistent British Cold War aviation theatre. Preserve the playable Buccaneer and browser-first performance. Historical year and exact fleet assignments remain provisional.

## Current milestone
F04.1: headless session owns fixed-step orchestration, clock and patrol updates; CI pending. F05.1 merged after successful CI (52422752000). Browser supplies elapsed time and visual tick observer. Legacy sortie reset and player-driven scheduler retained. Next F20 asset pipeline, E10 AI Phantom; persistent world ownership remains open. Record exact asset licences and attribution before distribution. Physical playtest and hardware baseline pending.

## Existing baseline
TypeScript/Vite/Babylon.js, WebGPU with WebGL2 fallback; fixed-step 120 Hz flight simulation; modular terrain, carrier, fleet, navigator, input and cockpit code. Existing test command: npm run test; also npm run typecheck and npm run build.
Verified foundation CI: 185 tests passed, typecheck and build passed (run 52412358004). VIS7 cockpit accepted; VIS8 panel fit and lower eye height await user review. Rear observer station and shared carrier occupancy remain open.

## User-reported priorities
HOTAS mapping; cockpit completion; less repetitive navigator with position/altitude/approach guidance; Kinloss and Inverness; shoreline and cloud jitter; outer terrain, vegetation, buildings, water and canopy spray. See plans/northern-spear-roadmap.md.

## Invariants
Simulation truth independent of rendering; preserve existing behaviour during refactors; licensed assets with provenance; evidence before claiming quality; commit verified milestones. Existing quality bars and K1 stalled-method rule remain in force.

## Handover
Keep this file under 5 kB where practical. Record only current task, verified baseline, open issues and next step. Append milestone evidence to STATE.md and ITERATION_LOG.csv; consult historical sections selectively. Verify branch and current code before relying on historical status.
