# G1 — First playable coastal strike loop

* **Date:** 2026-12-05
* **Task:** Replace the self-completing navigation gate with a pilot-commanded strike outcome on the existing short range.
* **Scope:** One original static radar target, one gravity-driven store, Space release, a predicted-impact cue, hit/miss result and R retry. No aircraft FDM or terrain extent change.

## Acceptance observations

| Path | Input / setup | Observed outcome |
| --- | --- | --- |
| Hands-off | Airborne reset and no weapon input | Mission remains ready; crossing the former gate position cannot complete it. |
| Early release | `R`, then immediate `Space` in local WebGPU browser | `WEAPON AWAY`, followed by `STRIKE MISSED BY 340 M · R RETRY`. One store is consumed. |
| Timed release | `R`, wait until `RELEASE CUE`, then `Space` | `WEAPON AWAY`, then `RADAR DISABLED · STRIKE COMPLETE · R RETRY`; radar dome is disabled. |
| Retry | `R` after a hit | Ready mission restored with a short-impact prediction and fresh store. |

The local browser showed the radar target marker and range/impact guidance in the pilot view, with no console errors during these checks. This was an agent-operated browser check, not a human playability verdict. The 55 m objective zone and simple drag-free ballistic store are gameplay prototype assumptions, not Buccaneer weapons data. No ordnance effects, damage model, threat, navigation route, recovery, debrief or campaign exist yet.

`npm run typecheck`, all 16 tests, `npm run build` and `git diff --check` passed. The two new deterministic tests cover on-cue hit, early miss, single-store consumption and retry; the existing flight tests still pass. The existing Vite large-chunk warning remains.
