# FDM assumption ledger — original naval-strike prototype

**Status:** implementation assumptions, not aircraft facts.  
**Purpose:** prevent browser-playability values from being silently described as Buccaneer data.

## Coordinate and integration contract

| Item | Current contract | Evidence status |
| --- | --- | --- |
| World frame | Local North/East/Down metres; gravity is positive Down. | Engineering convention selected for the implementation. |
| Body frame | Forward/right/down; quaternion rotates body vectors into NED. | Engineering convention selected for the implementation. |
| Integration | Fixed 120 Hz semi-implicit linear/angular update; render observes the authoritative state. | Deterministic 60/120 Hz test passes. |
| Air model | Still air, exponential density approximation, no gust/turbulence. | Explicit simplification. |
| Ground | Three spring/damper/friction contacts against the active terrain height query. | Flat-runway non-penetration card passes. |

## Provisional values in code

| Quantity | Current value | Status / why it exists |
| --- | ---:| --- |
| Mass | 11,500 kg | Plausible development scale only; not a documented loading case. |
| Reference wing area | 46 m² | Prototype force scale only. |
| Reference span / chord | 13.4 m / 3.65 m | Prototype rate normalisation only. |
| Principal inertia | 72,000 / 190,000 / 225,000 kg·m² | Tuned for a damped keyboard-handling prototype; no inertia source yet. |
| Maximum installed thrust | 96 kN | Prototype energy scale only; no engine deck or altitude/Mach source. |
| Initial condition | 118 m/s, 145 m altitude, 18% throttle | Development test-route start, not a take-off or cruise figure. |
| Lift curve | Tabulated -24° to 40°, peak near 17° then reduced lift | Intentional stall-onset shape, not wind-tunnel data. |
| Drag / lateral / moment derivatives | Original coefficients in `src/simulation.ts` | Selected for stable, observable response and deterministic test cards. |

## Required before a Buccaneer-performance claim

1. For every dimensional value, record a public, lawful source, unit definition, configuration and loading condition.
2. Establish airframe configuration: wing sweep, flap/slat, gear/airbrake state, stores/fuel and centre of gravity.
3. Obtain or derive aerodynamic and propulsion tables across alpha, beta, Mach, altitude and configuration; record any interpolation/extrapolation.
4. Define objective validation points: trim, climb, acceleration, sustained turn, approach/stall, take-off and landing.
5. Compare against the same card in the browser, record tolerance, hardware/browser and player-input setup.
6. Only then evaluate moving the player backend to a source-led JSBSim configuration; preserve this raw-control contract and deterministic acceptance tests.

## Present claim boundary

The current implementation is a transparent original naval-strike **handling prototype**. It is deliberately more credible than target-attitude animation because input reaches surfaces, forces and moments, but it is not a validated recreation of the Blackburn Buccaneer.
