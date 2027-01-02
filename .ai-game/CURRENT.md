# Current state

The handover between sessions, under 5 kB (GitHub checks it). One row per agent. Rewrite rows; do not append history. Merged work is recorded in its pull request. Older notes are in [the archive](archive/current-2027-01-01.md): search it, do not load it.

Matt paused Claude on 2027-01-01 to save usage. Codex builds, and owns every area until Matt says otherwise.

## In progress

| Agent | Task | Pull request | Version tested | Verdict needed from Matt |
|---|---|---|---|---|
| Claude | Paused | | | |
| Codex | Clear pilot sightline of damage, comms, nav and task captions; keep distant cloud/land defect separate | [#149](https://github.com/mattoakes1985/BuccaneerSim/pull/149) | Layout and restrained transcript treatment built and tested; Render preview at https://buccaneer-sim-pr-149.onrender.com. Buccaneer browser view checked; Phantom follow-up deploying. Matt's iPhone visual verdict pending. PR #146 Ark tolerance is acceptable for now; PR #147 rear-seat speed works, attack turns remain open. | On #149, fly a damaged Ark final with overlapping radio/nav calls, then inspect a Phantom call. Confirm both are readable off the sight and the art suits the game. Distant flat cloud/land band at about 3,600 ft remains open. |

## Next

1. Diagnose E03.4 / E05 distant cloud and land regression from Matt's 2027-01-02 PR #146 screenshot. Reproduce before changing renderer; cause is not yet known.
2. Keep E14.1 Buccaneer AI pilot attack-turn response open; rear-seat speed accepted in Matt's 2027-01-02 flight. Leave the Ark wave-off tolerance at #146's setting pending further user feedback. Continue the iPhone stability/full-sortie gates as appropriate before new features.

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
