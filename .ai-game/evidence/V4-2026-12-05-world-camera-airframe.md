# V4 browser inspection — 2026-12-05

## Baseline defect observed on the deployed build

Opened the live Render scene in WebGPU. The initial pilot view was a large floating glass frame over a painted sky; C showed a small generic rear silhouette above a short, abrupt sea horizon. The source confirmed a 1.6 km terrain mesh and a 3.6 km sea plane. This does not satisfy the requested simulator presentation.

## Local revision observed

Opened the Vite scene in the in-app browser on WebGPU. R restored the air start; T put the aircraft on the visible runway at 0 KIAS and 8 ft AGL. C cycled chase, pilot, profile and plan views. The plan view exposed an overly triangular wing; its planform was narrowed. The profile exposed incorrectly tail-mounted engine outlets; these were moved to wing-root ducts. An 80 km sky dome with fog disabled on its material resolved a visible far-plane clipping artefact seen during the first browser pass. The local browser console had no errors after the fix.

The scene now generates 7 × 7 moving 4 km terrain tiles from the same continuous height function queried by the flight model, with a 40 km recentered sea plane. The height function is deterministic at 100 km sample points. No full-route tile transition flight has been observed; the visual proof is near the runway and the first few kilometres of air start.

Observed warmed WebGPU chase readout: 16.7 ms median, 18.3 ms 1% low frame time. This is one local machine/browser sample, not a broad performance result. `npm run typecheck`, `npm run test` (18/18), `npm run build`, and `git diff --check` passed. Vite retains its existing large-chunk warning.

## Quality gap

The world is continuous but sparse: one repeated ground albedo, a simple sea plane, no towns, trees, roads, elevation assets or authored long-range landmarks. The sky is still a texture on a dome, not a volumetric atmosphere. The airframe is an improved procedural silhouette with area-ruled loft, tandem canopies and wing-root ducts, but it is not a detailed or historically faithful S.2 model. The pilot interior remains CSS framing rather than a modelled cockpit. No flight-model or mission changes were made. The requested DCS/MSFS visual bar remains unmet.

Shape constraints used: [BAE Systems Buccaneer heritage](https://heritage.baesystems.com/page/blackburn-buccaneer) for 19.33 m length, 13.41 m span, area-ruled fuselage, tandem crew, large S.2 intakes and wing-root engines. The mesh is original and approximate.
