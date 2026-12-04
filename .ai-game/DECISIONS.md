# Decisions

Record only choices that should not be rediscovered by a future agent.

```md
## ADR-### — Short title

* **Date:** YYYY-MM-DD
* **Status:** Proposed | Accepted | Superseded
* **Decision:** One sentence.
* **Why now:** Immediate problem solved.
* **Alternatives rejected:** Briefly explain.
* **Consequences:** What becomes easier, harder, or intentionally unavailable.
* **Revisit when:** A measurable trigger occurs.
```

## ADR-001 — Babylon.js with WebGPU preference and WebGL2 fallback

* **Date:** 2026-11-30
* **Status:** Accepted
* **Decision:** Use Babylon.js with a WebGPU-first engine selection path and rebuild into WebGL2 when WebGPU is unavailable.
* **Why now:** P0.1 needs a production-capable browser renderer that can demonstrate PBR, atmospheric post-processing and a durable route to later GPU effects without excluding compatible desktop browsers.
* **Alternatives rejected:** WebGPU-only rendering excludes useful fallback coverage; a raw WebGL/WebGPU renderer would spend the spike on engine plumbing; a heavy desktop-engine export is outside the browser-first contract.
* **Consequences:** Engine selection must occur before scene resources are created; visual features must be tested on both backends later. No claim of native-engine feature parity is made.
* **Revisit when:** A measured P2 scene misses the agreed frame-time target on either supported backend or an essential renderer feature fails parity.

## ADR-002 — Fixed 120 Hz simulation, variable-rate presentation

* **Date:** 2026-11-30
* **Status:** Accepted
* **Decision:** Advance authoritative flight-test state at a 120 Hz fixed step while input, rendering and HUD update at the browser's variable cadence.
* **Why now:** The first handling prototype needs repeatable tuning and must not make aircraft behaviour depend on monitor refresh rate or transient rendering stalls.
* **Alternatives rejected:** Rendering-time updates make repeatability impossible; a lower-fidelity presentation-only animation would conceal the eventual simulation boundary.
* **Consequences:** Simulation values are serializable and testable. Render transforms intentionally observe the latest state; interpolation is deferred until the flight box needs it.
* **Revisit when:** Measured P1.1 input latency or a later high-load scene shows the 120 Hz budget is unsuitable.

## ADR-003 — Coefficient-based flight box before detailed aircraft data

* **Date:** 2026-11-30
* **Status:** Accepted
* **Decision:** P1.1 uses tunable coefficient-based lift and drag plus thrust, gravity and flat-runway contact rather than target-speed animation or a claimed aircraft reproduction.
* **Why now:** The current rig cannot explain energy, climb, turn or recovery; these four forces form the smallest player-readable handling model.
* **Alternatives rejected:** More camera/UI polish over the target-speed rig leaves the central problem intact; a detailed exact-aircraft model needs data and validation beyond this flight-box task.
* **Consequences:** Flight parameters are visibly provisional and testable. Coefficients must be tuned against player observation; exact performance claims remain prohibited.
* **Revisit when:** P1.1 playtests expose a persistent handling ambiguity or we acquire a lawful, validated aircraft-data source for a higher-fidelity model.

## ADR-004 — EF2000-style primary keyboard flight contract

* **Date:** 2026-12-04
* **Status:** Accepted
* **Decision:** Use cursor arrows for pitch/roll, +/- for throttle and comma/period for rudder, with keyboard input returning towards a flyable trim after release.
* **Why now:** The first prototype mixed common game keys into primary flight control and stored accidental attitude, making its handling neither readable nor easy to recover.
* **Alternatives rejected:** Permanent key-driven attitude makes brief input destructive; a mouse-steered aircraft conflicts with EF2000's separate UI mouse model; a HOTAS-only scheme excludes the browser-first quick-start.
* **Consequences:** Keyboard play is assisted but the force model remains authoritative. Gamepad/HOTAS axes, deadzones, curves and user remapping are a future task.
* **Revisit when:** A human handling test shows sustained turns or approaches need explicit trim/autopilot controls, or an analogue input layer ships.

