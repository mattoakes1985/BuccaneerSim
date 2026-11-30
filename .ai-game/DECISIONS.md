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

