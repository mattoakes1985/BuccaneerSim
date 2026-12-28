# F01 — Initial architecture audit
2026-12-28. Static inspection of selected source declarations only; no execution or performance profiling.

| ID | Evidence | Proposed next investigation |
|---|---|---|
| TD01 | simulation.ts 136–189: aircraft-specific geometry, thrust, mass, inertia, gear and lift data | Extract definition only after characterisation tests; assess JSBSim experiment |
| TD02 | main.ts: input, asset loading, presentation, missions and orchestration | Trace frame loop, state ownership and lifecycle before extracting controllers |
| TD03 | fleet.ts 2–34: fixed ship kinds and named contacts | Trace patrol/store/view dependencies; introduce stable entity IDs incrementally |
| TD04 | gamepad.ts 13: synthetic keyboard events | Trace keyboard, touch, gamepad and AI inputs; design semantic commands |
| TD05 | navigator.ts 15: fixed destination union | Trace navigation and approach dependencies; registry |
| TD06 | worldView.ts: terrain, water, woodland, buildings and ship rendering | Profile subsystem costs and cache lifecycle before splitting |
| TD07 | AGENTS.md mandates reading 93 kB STATE.md plus other documents | Short current handover and targeted historical reads |

Retain existing fixed-step physics, FlightState/FlightEnvironment, airframe binding, terrain LOD, thin instances, tests, gamepad profiles and quality framework. File size alone is not proof of poor design.

Next audit: trace main loop, clock, reset/pause, carrier and fleet state, rendering ownership, input arbitration, caches and resource disposal; identify serialisation boundaries and multiplayer authority. Record file/function evidence, severity, effort, dependencies and confidence. Run baseline tests and hardware-qualified benchmarks before changing behaviour. No application changes in F16.1.
