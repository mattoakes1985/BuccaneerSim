# Prompt Library

Prepend the active task contract from `STATE.md` to one prompt below. Do not combine modes.

## R0 — Reconnaissance

```text
Read STATE.md, config.yaml, DECISIONS.md and only the named relevant paths. Do not edit.
Return current facts, the smallest viable task card, exact acceptance proof, dependencies and
risks. Do not recommend a rewrite without a measured blocker.
```

## R1 — Decision spike

```text
Answer one named technical/design question within the stated disposable scope and budget.
Build or measure only enough to choose between options. Return observed evidence, a
recommendation, remaining unknowns and a proposed decision record. Do not expand the spike
into production implementation.
```

## I1 — Bounded implementation

```text
Implement only the active task. Preserve working behaviour outside the allowed scope. Use the
smallest coherent implementation, run the specified proof, save evidence, update STATE.md and
ITERATION_LOG.csv, then stop. If scope cannot meet acceptance, stop after diagnosis and propose
one smaller replacement task.
```

## V1 — Verification

```text
Do not add features. Run the stated proof ladder against the configured truth scene/route.
Report pass/fail with commands, observed output and evidence paths. If it fails, create a D1
task card; do not speculate about a fix.
```

## D1 — Diagnosis

```text
Reproduce the symptom in the smallest relevant scene or route. Trace the earliest incorrect
state, asset or rendering transition. Return observations, likely root cause with confidence,
and no more than two bounded experiments. Do not make a speculative third fix.
```


## Visual upgrades

[Buccaneer Sim visual upgrade prompts](VISUAL_UPGRADE_PROMPTS.md) contains copy-ready implementation prompts for lighting, materials, sea, atmosphere, scenery and camera effects.
