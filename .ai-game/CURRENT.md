# Current development state
Updated 2026-12-29. This is the short handover, not a historical log.

## Product
Northern Spear (working title): evolve the existing browser Buccaneer simulator into a persistent British Cold War aviation theatre. Preserve the playable Buccaneer and browser-first performance. Historical year and exact fleet assignments remain provisional.

## Current milestone
E11.2 compact mobile contact tray in review. E10.3 default Moray patrols merged 7174670 (CI 52429398629). E11.1 contact overlay merged 5bb0d28 (CI 52430743080); user successfully located Nimrod, reported tray too large on phone. Phantom inspection previously accepted. E11.2 collapses contact list, adds independent marker control and horizontal closure rate; mobile visual validation pending. Nimrod MR2 is provisional era stand-in. Persistence, radar and navigator integration remain open.

## Existing baseline
TypeScript/Vite/Babylon.js, WebGPU with WebGL2 fallback; fixed-step 120 Hz flight simulation; modular terrain, carrier, fleet, navigator, input and cockpit code. Existing test command: npm run test; also npm run typecheck and npm run build.
Verified foundation CI: 185 tests passed, typecheck and build passed (run 52412358004). VIS7 cockpit accepted; VIS8 panel fit and lower eye height await user review. Rear observer station and shared carrier occupancy remain open.

## User-reported priorities
HOTAS mapping; cockpit completion; less repetitive navigator with position/altitude/approach guidance; Kinloss and Inverness; shoreline and cloud jitter; outer terrain, vegetation, buildings, water and canopy spray. See plans/northern-spear-roadmap.md.

## Invariants
Simulation truth independent of rendering; preserve existing behaviour during refactors; licensed assets with provenance; evidence before claiming quality; commit verified milestones. Existing quality bars and K1 stalled-method rule remain in force.

## Handover
Keep this file under 5 kB where practical. Record only current task, verified baseline, open issues and next step. Append milestone evidence to STATE.md and ITERATION_LOG.csv; consult historical sections selectively. Verify branch and current code before relying on historical status.
