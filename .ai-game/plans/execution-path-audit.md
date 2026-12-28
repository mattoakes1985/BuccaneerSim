# F01.1 — Execution-path audit
2026-12-28. Static review of main branch source; no tests or profiling executed. Extends architecture-audit.md. Findings are confirmed code relationships; performance impact remains unmeasured.

## State and execution map
main.ts 530–599 initialises engine, terrain, scene, one FlightState, stores and input. Lines 652–747 own pause, worldSeconds and restart; restart resets worldSeconds, stores and flight. Lines 716–720 advance world time, visual vapour and stores on physics ticks. Lines 753–781 process commands, merge keyboard/touch/gamepad and advance fixed-step physics. Lines 782–808 update views, HUD, sound and render. simulation.ts 792–813 caps frame contribution at 0.25 seconds. Keep existing 120 Hz numerical integration.

## Prioritised findings
| ID | Evidence | Severity / effort | Proposed change and gate |
|---|---|---|---|
| TD08 | main.ts 730–747 resets world clock and stores | High / medium | Separate sortie reset from theatre reset; preserve legacy restart until explicit persistent mode; test independent clock and entity continuity |
| TD09 | stores.ts 21–38,80–82 owns and advances patrol; fleet.ts 48–63 integrates track time | High / medium | Move patrol ownership to world state, inject into existing stores logic; exactly one advance per tick; preserve current ship trajectories |
| TD10 | main.ts 716–720,721–818 ties orchestration to render loop and vapour | High / medium | Extract headless session step with explicit elapsed time and commands; renderer observes snapshots; compare legacy deterministic traces |
| TD11 | main.ts 656–666,714,729,778 pauses on hidden tab; simulation.ts 800 clamps elapsed | High / medium | Define local pause versus theatre pause; server authority later; test clock policy without changing existing solo semantics |
| TD12 | main.ts 753–779, gamepad.ts 149–177: synthetic key actions, input precedence and throttle pickup | High / medium | Semantic command queue and explicit arbitration; retain profiles, axis dead zones, edge/hold and throttle pickup; test keyboard/touch/HOTAS/AI parity |
| TD13 | worldView.ts 939–945,972–994 scans all chunks each frame, sorts stale chunks | Medium / medium | Measure CPU and allocations first; spatial candidate selection and budgeted queue if justified; preserve hysteresis and visual continuity |
| TD14 | worldView.ts 160–198,974–983: detail and imagery eviction; map/building caches need lifecycle review | Medium / medium | Measure long-route memory, cache counts and disposal; establish bounded caches only where evidence warrants |
| TD15 | worldView.ts 951–959 fixed fleet views and linear patrol lookup | High / medium | ID-keyed view registry, create/update/dispose lifecycle; test spawn/despawn and no leaked resources |
| TD16 | fleet.ts 51 and stores.ts 35 use Infinity sentinels | High / low | Explicit versioned snapshot encoding; JSON converts Infinity to null; round-trip tests for untouched and damaged entities |
| TD17 | scenario.ts 5–8 selects region/base at module load | Medium / medium | Inject scenario configuration into session; preserve URL compatibility; test two independent sessions |

## Architecture decisions proposed (not yet accepted)
- Keep flight physics and current renderer; no rewrite or engine migration.
- World state owns clock, entities and persistent events. A sortie owns player assignment and local objectives, not the fleet.
- Use existing NED metre coordinates and radians internally; document render conversion and region offsets before adding geography.
- Full physics for player and nearby relevant aircraft; cheaper distant simulation only after benchmarks.
- Network authority belongs to a future host/server, not browser render frames. No networking dependency yet.
- Do not assume deterministic replay across browsers; test before making that guarantee.

## Implementation order
1. F14/F15: record commit, npm test/typecheck/build; benchmark existing ?bench=250 and ?bench=1000, pilot/chase, Moray/Glens. Record hardware/backend/resolution, median/p95/p99 frame time, heap and scene resources. Existing window.__bench captures frames, heap and resource counts (main.ts 575–581,809–816). Add long-route and cloud tests later; no invented FPS targets.
2. F06: semantic input adapter, HOTAS regression and user hardware check. Existing setup key is K (gamepad.ts 87–90).
3. F02: extract aircraft data with unchanged numerical outputs.
4. F08: navigation registry.
5. F03/F05/F04: extract headless session step and theatre clock, migrate patrol ownership, dynamic entity view registry; preserve existing single-sortie mode.
6. F10/F13/F24: versioned snapshots and authority boundary; multiplayer transport only after state round-trip and two-session tests.

## Exit criteria
Each refactor has a narrow diff, existing tests pass, new regression tests cover changed contracts, and relevant browser/hardware checks are recorded. No application code changed by this audit. Further inspection of full carrier/cockpit lifecycle, terrain asynchronous loading and actual runtime performance remains necessary.
