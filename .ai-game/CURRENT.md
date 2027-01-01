# Current state

The handover between sessions, under 5 kB (GitHub checks it). One row per agent. Rewrite rows; do not append history. Merged work is recorded in its pull request. Older notes are in [the archive](archive/current-2027-01-01.md): search it, do not load it.

Matt paused Claude on 2027-01-01 to save usage. Codex builds, and owns every area until Matt says otherwise.

## In progress

| Agent | Task | Pull request | Version tested | Verdict needed from Matt |
|---|---|---|---|---|
| Claude | Paused | | | |
| Codex | iPhone stability: the lighter renderer from the Lightning preview, terrain canvas cleanup, render suspension and crash reporting | [#144](https://github.com/mattoakes1985/BuccaneerSim/pull/144) | iPhone 15 Pro Max loaded the lighter Lightning inspection in #145. Consolidated flight build awaits a phone test. | Verify launch, a 15-minute Moray flight, app switch and resume, then New Flight and reload on iPhone |

## Next

1. Verify iPhone stability in #144 before resuming feature work on #145 or starting another feature. If Safari reloads, open `?ios-report` in the same tab and capture the last recorded stage.
2. Nothing else starts until Matt has worked through the list below.

## Live and waiting for Matt's verdict

- Full sortie: an exercise, interrupted by a real call, recovered, debriefed, then reloaded.
- Navigator's seat with its cockpit and the pilot who obeys and answers (#132, #135).
- Phantom: practice interceptions and their difficulty (#126, #130), patrol (#123), cockpit (#129, #139).
- Soviet Badger and its radio lines (#127).
- Skirmish and lasting losses (#112, #113), landing and taxiing on Ark Royal (#108), operations room (#114).

Matt marks each keep, fix or remove. Remove a line once Matt has answered.

## Worth knowing

- TypeScript, Vite and Babylon.js, WebGPU with a WebGL2 fallback, a fixed 120 Hz simulation.
- Main deploys to the live game on merge. Live assets come from Cloudflare R2.
- Who fires first and other gameplay choices made by agents, not Matt, are marked in `docs/`.
