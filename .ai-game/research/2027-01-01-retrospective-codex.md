# Northern Spear retrospective · Codex
30 November 2026–1 January 2027 · `6335e4b` to `88c09e2`

**Keep the fast implementation loop. Spend the next block of credits on the cheapest check that could change what we build.** By the final week, the project was integrating individual components faster than it was validating the sorties they served.

### Phases and lessons

| Phase | What the record shows and what to carry forward |
|---|---|
| 30 Nov–5 Dec · Flight prototype and reset | Browser and fixed-step spikes led to a rigid-body model (`c36fefc`). The original exterior took several silhouette passes before the reset (`d36684e`) and licensed replacement (`76119f8`). Compare the foundation with the intended result before paying to refine it. |
| 6–19 Dec · Cockpit, terrain and controls | The FlightGear cockpit went live (`40b6387`). Glens gained LiDAR and a benchmark (`5cddbb4`). CI arrived in #1. Glens memory, water and terrain fixes (#2–12) and controller changes (#13–15) exposed the need for both repeatable routes and physical input checks. |
| 20–28 Dec · Playable missions and reusable systems | Ark Royal recovery, shared mission starts and landing guidance (`2c20943`, `a4928f5`, `0741f01`) made complete routes possible. #23–34 established shared simulation and asset foundations. Matched weather routes supported decisions, including the frame-pacing change (`cc8f411`, 35 to 9 frames above 40 ms on the sampled Glens run). |
| 29 Dec–1 Jan · Persistent theatre and parallel cockpits | Matt approved exercises with real interruptions as the core loop (ADR-GD1). Radar, persistence, carrier operations and the playable Phantom and navigator followed (#51, #117–128). The late-week work lost the earlier focus on testing a representative route before building on the result. |

### Faults, rework and responsibility

**Recorded live faults.** The weather release (`0f46202`) regressed frame rate. The earlier route omitted the full Moray mission and capped Chrome masked load. The VIS9 release (`5d5f2a1`) drew severe flicker reports despite browser sweeps. Dial layers accounted for one issue and map-coordinate precision for another (#48). The R2 fallback in #46 kept assets available, but #125 records three live Render deployments serving local copies because the upload lost the race (#117, #121, #123). #46 and #125 had green CI. The first missing test was the real release sequence.

**Merged, with player feedback or verification still open.** The Phantom sent Matt 100 NM after a contact he never found (#130). The navigator dashboard and silent or overridden orders prompted #132 and #134–135. #124 and #128 had green CI. Those checks exercised components, while player tasks exposed what the views and state transitions meant together. #136, #138 and #140 addressed reported iPhone failures. The reviewed records leave physical verification open. I cannot establish the deployed SHA for every player report.

**Where we paid twice.** Early same-method cockpit passes bought incremental detail and still missed the bar recorded in STATE. My #120 and #124 established the Phantom eye, instrument and radar interfaces, but I moved ahead without settling the reference silhouette and sight mounting. The enclosure was revised again in #129. Claude could reuse the radar mount in #121. Front and rear Buccaneer asset work overlapped and needed explicit loader reconciliation in #137. Codex’s observer asset and Claude’s live instruments (#134–135) show the complementary split worth keeping. The record supports overlapping changes and integration work, with no basis to infer a personal dispute.

**Rules and accountability.** We usually recorded technical checks and kept reusable asset and simulation interfaces. The authored cockpit and cloud frame-pacing replacement applied the stop-and-reconsider rule. STATE records three same-method cockpit passes despite the two-pass rule, and the handover reached 21 kB against AGENTS.md’s 5 kB target, with stale review entries in my checkout. My mistake was treating representative browser evidence as sufficient to advance some work that still needed an affected device or player route. Matt’s process mistake, in my view, was approving merges with those checks still open, including the cloud pass. That got improvements into play sooner and made live builds carry review risk. I can see the approvals and pending checks, but cannot establish motives.

**Usage evidence.** I cannot see billed credits or Claude usage. Local metadata showed 91 workspace-matching Codex session files, 72 with token totals. Files can include resumed or adjacent work, and token totals do not establish credit cost. Better stand-ins are the cockpit revisions, the #137 integration pass, repeated 636-test suites reported in #136–141, and the stale handover I had to reconcile with Git. The biggest spend risks were repeated geometry work, late integrated verification and repeated broad checks. They bought fit improvements, regression confidence and deployable increments, with incomplete proof of visual quality or device stability.

### Changes in priority order

| Change | Cost and likely usage saving | Rule or practice it replaces |
|---|---|---|
| **1. Gate dependent work on one named sortie.** Exercise → interruption → recovery → debrief → reload. | One short flight per candidate. High saving from finding blockers before extensions. | Feature-by-feature review with separate “user to fly” entries. |
| **2. Give each shared surface one owner.** Codex owns asset fit, camera and rendering. Claude owns mission and crew behaviour. Name one integration owner and ask the other for one targeted review. | A short interface handoff. High saving from avoiding duplicate prototypes and loader reconciliation. | One milestone per agent with no cross-branch ownership. |
| **3. Batch physical-device and deployment checks.** Record build, device, route and result. | One iPhone pass per affected candidate and one deploy smoke check for asset changes. High saving when the fault depends on the device or deploy. | Emulation or local fallback followed by an open-ended live check. |
| **4. Diagnose after the first miss.** Use matched gameplay views or a minimal moving reproduction. Apply the existing two-pass stop. | One bounded experiment. High saving on repeated visual passes. | Another polish pass on the same method. |
| **5. Use one compact handover with a weekly usage reserve.** Keep one active row per owner, the tested SHA and outstanding verdict. Record provider meter change where visible, otherwise sessions and rework. Reserve about a third of available usage initially for integration and fixes. | Minutes per milestone. Moderate saving on rereads, repeated full checks and new threads opened near the limit. | Append-heavy handover and unbudgeted starts. Keep targeted local checks during iteration and full CI at integration. |
