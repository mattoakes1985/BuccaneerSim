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

