# Current state

The handover between sessions, under 5 kB (GitHub checks it). One row per agent. Rewrite rows; do not append history. Merged work is recorded in its pull request. Older notes are in [the archive](archive/current-2027-01-01.md): search it, do not load it.

Matt paused Claude on 2027-01-01 to save usage. Codex builds, and owns every area until Matt says otherwise.
The 2027-01-01 player snag triage in the roadmap assigns every recent report to an existing workstream with P0/P1/P2 priority and an acceptance check.

## In progress

| Agent | Task | Pull request | Version tested | Verdict needed from Matt |
|---|---|---|---|---|
| Claude | Five working rules, and the checks behind them | See open pull requests | | Merge |
| Codex | E14.1 back-seat talkdown speed, E06 comms relevance and bomb lighting on `codex/night-ordered-pilot`; attack circuit remains open | Local branch | Full tests, typecheck and build (2027-01-01) | Fly both aircraft, check radio near Ark Royal and visually review bombs; new 250 kt replies are captions pending voice takes |

## Next

1. The iPhone crash Matt reported on 2027-01-01. #136, #138 and #140 aim at iPhone faults and none is confirmed on a phone. Include a note the game keeps when a session ends unexpectedly.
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
