# Current development state
Updated 2026-12-29. This is the short handover, not a historical log.

## Product
Northern Spear (working title): evolve the existing browser Buccaneer simulator into a persistent British Cold War aviation theatre. Preserve the playable Buccaneer and browser-first performance. Historical year and exact fleet assignments remain provisional.

## Current milestone
E06.1 radio identity contract in review. E11.2 merged 580ee01 (CI 52492523116); E10.4a merged df0f46f (CI 52495049596). AI gear commands exist but model rigging deferred while user sources replacement Nimrod/Shackleton. User located Nimrod in flight and reported gear down. E06.1 assigns stable station IDs, provisional callsigns and voice slots; actual audio and comms UI remain outstanding. Existing recorded navigator unchanged.

## Existing baseline
TypeScript/Vite/Babylon.js, WebGPU with WebGL2 fallback; fixed-step 120 Hz flight simulation; modular terrain, carrier, fleet, navigator, input and cockpit code. Existing test command: npm run test; also npm run typecheck and npm run build.
Verified foundation CI: 185 tests passed, typecheck and build passed (run 52412358004). VIS7 cockpit accepted; VIS8 panel fit and lower eye height await user review. Rear observer station and shared carrier occupancy remain open.

## User-reported priorities
HOTAS mapping; cockpit completion; less repetitive navigator with position/altitude/approach guidance; Kinloss and Inverness; shoreline and cloud jitter; outer terrain, vegetation, buildings, water and canopy spray. See plans/northern-spear-roadmap.md.

## Invariants
Simulation truth independent of rendering; preserve existing behaviour during refactors; licensed assets with provenance; evidence before claiming quality; commit verified milestones. Existing quality bars and K1 stalled-method rule remain in force.

## Handover
Keep this file under 5 kB where practical. Record only current task, verified baseline, open issues and next step. Append milestone evidence to STATE.md and ITERATION_LOG.csv; consult historical sections selectively. Verify branch and current code before relying on historical status.
