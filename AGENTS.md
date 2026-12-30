# Buccaneer Sim agent instructions

Read [DIRECTION.md](.ai-game/DIRECTION.md) first: it is one page, and all gameplay work follows it. If a task conflicts with it, stop and ask Matt; only Matt changes it. Then read `.ai-game/CURRENT.md` and `.ai-game/config.yaml` before changing code. Use the roadmap, module notes, DECISIONS.md and foundation-reset plan only for relevant architectural decisions or task constraints. Search STATE.md and ITERATION_LOG.csv for relevant history; do not load them wholesale by default. If a historical constraint is uncertain, inspect its source before editing.

## Where things are written

| Kind | Answers | Where |
|---|---|---|
| Direction | What the game is and how it should feel | [DIRECTION.md](.ai-game/DIRECTION.md). One page; only Matt changes it. Keep it short: build detail goes below. |
| Roadmap | What to build next, and when it is done | [northern-spear-roadmap.md](.ai-game/plans/northern-spear-roadmap.md) |
| Technical documentation | How the systems work | [docs/](docs/) |
| Research | Evidence and references behind choices | [.ai-game/research/](.ai-game/research/README.md) |

Priorities can change in the roadmap without changing the direction. Put a fact in one of these and link to it from the others.

## Task discovery

- Start with [CURRENT.md](.ai-game/CURRENT.md) and [config.yaml](.ai-game/config.yaml).
- [Northern Spear Roadmap II](.ai-game/plans/northern-spear-roadmap.md) is the canonical functional backlog, in order: take work from Now before Next. Select a milestone ID and read its acceptance conditions before implementation. For carrier work (E25), also read [carrier.md](docs/carrier.md).
- Verify the current branch, open PRs and relevant implementation before relying on handover status. Distinguish planned, implemented, tested and user-accepted work. Record newly agreed scope in the roadmap, not only in chat or historical logs.

## Asset delivery (mandatory for asset changes)

Read [asset-pipeline.md](docs/asset-pipeline.md#f113-r2-delivery) before adding, replacing or loading runtime assets. Git is the source of truth; approved assets in the five synced public folders are published automatically to versioned Cloudflare R2 releases. Use the shared `src/assetUrls.ts` loader with local fallback; do not hardcode R2 URLs or upload assets manually. Keep local copies and verify the matching release and browser requests after asset changes. Never expose credentials or delete release snapshots without an agreed retention policy.

## Context and credit discipline

* Scope one milestone; inspect relevant files and tests first, not the entire repository.
* Prefer local scripts, targeted tests and concise logs to repeated AI analysis. Run appropriate regression checks before claiming completion.
* Avoid unrelated changes, repeated full-file reads and speculative abstractions. After two unsuccessful passes, follow K1 rather than spending more on the same method.
* Keep CURRENT.md concise (target under 5 kB); use it for handover between sessions. Do not duplicate historical evidence.

Work on one milestone at a time and state its pass condition before editing.

## Foundations before polish

* **Ambition check.** Before implementation, state the quality bar as observable comparisons with a reference, and for each foundation (simulation, assets, world, interface, engine) say why its current method can reach that bar. If it cannot, replace it or lower the bar with the user. Do not refine it.
* **Stalled bar rule.** After two passes that leave the same quality bar unmet, even if each passed its own checks, the next turn is `K1` (keep, replace or descope). A third pass with the same method is not allowed.
* **Sufficient change.** Choose the smallest change that can meet the bar. This may be replacing a subsystem. Do not choose a smaller change that cannot meet it.
* **Tests are not all requirements.** Label each threshold as sourced, user-agreed or characterisation. Characterisation thresholds only record current behaviour and may be replaced with the foundation they describe. Never reject a sourced correction only because they fail.
* **Reuse before building.** Look for licensed assets, data and libraries first. Record licence and provenance. Require original work only when the user asks for it.
* **The user judges quality.** Builds and agent screenshots prove that something runs, not that it is good. Show a side-by-side with the reference and record the user's verdict.

## Reporting

Report observed evidence and what remains unmet. A build or unit test does not prove visual or handling quality. Update `.ai-game/CURRENT.md` and append concise milestone evidence to `.ai-game/STATE.md` and `.ai-game/ITERATION_LOG.csv` at the end of each milestone.
