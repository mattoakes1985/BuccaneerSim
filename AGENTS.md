# Buccaneer Sim agent instructions

These rules apply equally to Claude and Codex. Codex reads this file; Claude reads it through `CLAUDE.md`.

Start from an up-to-date main. Read [DIRECTION.md](.ai-game/DIRECTION.md) first: one page, and all gameplay work follows it. If a task conflicts with it, stop and ask Matt; only Matt changes it. Then read [CURRENT.md](.ai-game/CURRENT.md). Nothing else is read by default. Search the roadmap for your milestone, and search the archive, STATE.md, ITERATION_LOG.csv, DECISIONS.md and `config.yaml` only when a task needs them.

## The five rules

Agreed by Matt on 2027-01-01. Where anything else in the repository disagrees, these win. Only Matt changes them. Rules marked ✓ are checked by GitHub.

1. **One milestone per thread, one feature at a time.** A session ends when its pull request merges; a fix after flying starts a new session from CURRENT.md. Batch small work on a cheaper model. Keep about a third of each week's allowance for fixes: when less than that is left, fix only.
2. **Nothing builds on a feature until Matt has flown it.** ✓ Put `[render preview]` in the title of a pull request Matt should fly and give Matt the link. Ask for one full sortie: exercise, interruption, recovery, debrief, reload. Merge a feature only after Matt has flown it and said so; "merge" alone does not mean "it's good". No more than two features wait at once. If Matt would see or feel something new, it is a feature, not a fix.
3. **One owner per area, one agent to join the work.** ✓ Codex owns models, cockpits, cameras and drawing. Claude owns aircraft behaviour, missions, crew, radio and the map. Do not touch files an open pull request is changing unless both pull requests name who joins them. The other agent gives one targeted review, not a second build. While Matt has one agent paused, the other owns every area and skips that review.
4. **Find the cause after the first miss, stop after the second.** ✓ After one failed pass, reproduce and explain the fault before changing anything. After two with the same method, stop and ask Matt whether to keep, replace or drop it. A third needs Matt's yes.
5. **Short handover, real gate.** ✓ Keep CURRENT.md under 5 kB, one row per agent. Do not update STATE.md or ITERATION_LOG.csv; the pull request is the record. While working, run only the affected tests (`node --test --test-reporter=dot src/name.test.ts`), then `npm test` once at the end. Never merge before GitHub's checks pass.

Never write Matt's verdict or yes for them. Quote their words and the date.

## Where things are written

| Kind | Answers | Where |
|---|---|---|
| Direction | What the game is and how it should feel | [DIRECTION.md](.ai-game/DIRECTION.md). One page; only Matt changes it. Keep it short: build detail goes below. |
| Roadmap | What to build next, and when it is done | [northern-spear-roadmap.md](.ai-game/plans/northern-spear-roadmap.md) |
| Technical documentation | How the systems work | [docs/](docs/) |
| Research | Evidence and references behind choices | [.ai-game/research/](.ai-game/research/README.md) |

Priorities can change in the roadmap without changing the direction. Put a fact in one of these and link to it from the others.

## Task discovery

- [Northern Spear Roadmap II](.ai-game/plans/northern-spear-roadmap.md) is the canonical functional backlog, in order: take work from Now before Next. Select a milestone ID and read its acceptance conditions before implementation. For carrier work (E25), also read [carrier.md](docs/carrier.md).
- Verify the current branch, open PRs and relevant implementation before relying on handover status. Distinguish planned, implemented, tested and user-accepted work. Record newly agreed scope in the roadmap, not only in chat or historical logs.

## Asset delivery (mandatory for asset changes)

Read [asset-pipeline.md](docs/asset-pipeline.md#f113-r2-delivery) before adding, replacing or loading runtime assets. Git is the source of truth; approved assets in the five synced public folders are published automatically to versioned Cloudflare R2 releases. Use the shared `src/assetUrls.ts` loader with local fallback; do not hardcode R2 URLs or upload assets manually. Keep local copies and verify the matching release and browser requests after asset changes. Never expose credentials or delete release snapshots without an agreed retention policy.

## Foundations before polish

* **Ambition check.** Before implementation, state the quality bar as observable comparisons with a reference, and for each foundation (simulation, assets, world, interface, engine) say why its current method can reach that bar. If it cannot, replace it or lower the bar with the user. Do not refine it.
* **Sufficient change.** Choose the smallest change that can meet the bar. This may be replacing a subsystem. Do not choose a smaller change that cannot meet it.
* **Tests are not all requirements.** Label each threshold as sourced, user-agreed or characterisation. Characterisation thresholds only record current behaviour and may be replaced with the foundation they describe. Never reject a sourced correction only because they fail.
* **Reuse before building.** Look for licensed assets, data and libraries first. Record licence and provenance. Require original work only when the user asks for it.
* **The user judges quality.** Builds and agent screenshots prove that something runs, not that it is good. Show a side-by-side with the reference and record the user's verdict.

## Reporting

Report observed evidence and what remains unmet. A build or unit test does not prove visual or handling quality. Put the evidence in the pull request, and rewrite your row in CURRENT.md.

### Flight-test handoff

For any change Matt is asked to fly, finish the handoff in the same thread: push the branch, open a PR titled `[render preview] ...`, wait for its Render preview to deploy, open the actual preview URL, and give Matt that URL with a short flight check. A local commit, localhost link or guessed Render address is not a flight-test handoff. If publishing or deployment fails, report the blocker and leave the work marked unflown. At the start of a new thread, check CURRENT.md and open PRs for local or unflown changes that still need this handoff before choosing another milestone. Do not merge until Matt has flown it and GitHub checks pass.
