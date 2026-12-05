# Buccaneer Sim agent instructions

Read `.ai-game/STATE.md`, `.ai-game/config.yaml`, `.ai-game/DECISIONS.md` and `.ai-game/plans/foundation-reset.md` before changing code.

Work on one milestone at a time and state its pass condition before editing.

## Foundations before polish

* **Ambition check.** Before implementation, state the quality bar as observable comparisons with a reference, and for each foundation (simulation, assets, world, interface, engine) say why its current method can reach that bar. If it cannot, replace it or lower the bar with the user. Do not refine it.
* **Stalled bar rule.** After two passes that leave the same quality bar unmet, even if each passed its own checks, the next turn is `K1` (keep, replace or descope). A third pass with the same method is not allowed.
* **Sufficient change.** Choose the smallest change that can meet the bar. This may be replacing a subsystem. Do not choose a smaller change that cannot meet it.
* **Tests are not all requirements.** Label each threshold as sourced, user-agreed or characterisation. Characterisation thresholds only record current behaviour and may be replaced with the foundation they describe. Never reject a sourced correction only because they fail.
* **Reuse before building.** Look for licensed assets, data and libraries first. Record licence and provenance. Require original work only when the user asks for it.
* **The user judges quality.** Builds and agent screenshots prove that something runs, not that it is good. Show a side-by-side with the reference and record the user's verdict.

## Reporting

Report observed evidence and what remains unmet. A build or unit test does not prove visual or handling quality. Update `.ai-game/STATE.md` and `.ai-game/ITERATION_LOG.csv` at the end of each milestone.
