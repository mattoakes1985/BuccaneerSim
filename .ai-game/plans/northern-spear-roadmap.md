# Northern Spear — Roadmap II: From Aircraft to Theatre
The ordered backlog. [DIRECTION.md](../DIRECTION.md) says what the game is; this file says what comes next. Order agreed 2026-12-30; no implementation implied.

## Order of work

Take work from **Now** before **Next**, and **Next** before **Later**. Bugs Matt reports and the urgent visual regressions below come first. If a request does not fit the order, ask Matt and record the answer here.

### Now

| Milestone | Scope | Acceptance condition |
|---|---|---|
| iPhone stability | Reported by Matt on 2027-01-01. Consolidate the flight renderer and session fixes in [#144](https://github.com/mattoakes1985/BuccaneerSim/pull/144) before resuming Lightning work in #145. | On the affected iPhone 15 Pro Max, launch a Moray flight, fly for 15 minutes, switch apps and resume, go through New Flight and reload. Record the build and result. The page remains open and responsive throughout. |
| E12.7 Soviet forces with their own plans | Matt's top priority (2026-12-30). Soviet ships and aircraft choose their own tasks, routes and timing for their own reasons, carry them out in the saved world whether or not the player is involved, and change their minds in response to what British forces do. | Tests show two worlds with different seeds developing differently, and Soviet tasks starting, changing and finishing with no player involved. The player cannot predict from an earlier flight what will be there, but afterwards can see why it happened. In review: first version with the Bear and cruiser, see [soviet-forces.md](../../docs/soviet-forces.md). |
| E26.1 Buccaneer exercises | Build on the first exercise (E20.6): practice bombing at Tain, Rosehearty and Garvie Island, strikes on hulks and target vessels, red team attacks on friendly ships (simulated only), low-level navigation, carrier landings. Each is generated from the saved world: available ships and aircraft, weather, opposition and stores, and Command's trust once E12.6 has it. Results go into a flying record in the save. | At least three kinds of exercise play differently. The same kind, generated from two different states of the world, differs in more than position. The briefing does not give the surprises away, and each ends in a debrief with a result that is still there next flight. |
| E17.2 Ship incidents | Build on orders (E20.3) and the cruiser (E17.1): real calls about Soviet ships, mid-exercise too, using the ships and aims from E12.7, with ships that react to the player. | A real call interrupts an exercise and cannot be mistaken for part of it. The ship behaves differently when shadowed calmly and when pressed, and can be made to leave without a shot. The exercise can then be resumed. |
| E12.6 Soviet confidence, tension and Command's trust | Three separate values in the saved world, which shape what both sides do. Unanswered incursions raise confidence; aggression raises tension; high tension can tip into a local skirmish; trust sets how much freedom the player gets and helps choose tasks and exercises. Exercises do not change confidence or tension. Rules and amounts go in `docs/`, with the amounts together in one place in the code. | Tests show each value moving without the others, and trust changing which tasks and exercises are offered. After a flight the player is told what changed and why. A skirmish can start, end by breaking off, and leave lasting losses. The three values and their record are built with E12.7. Warnings and the first skirmish, with the cruiser only, are in review (2026-12-30). Using trust to choose real tasks remains. |
| E27.1 Operations room | Turn the start menu into the squadron operations room: flying programme, signals, readiness, exercise results, the flying record, and what happened while the player was away. | The menu looks different after a quiet spell and after an incident, without meters. One tap still starts a flight, and it is readable on a phone. |

### Next

1. **E15.1 Flyable Phantom.** Interceptions become the player's work. Acceptance: take off, find and identify a Bear under fighter control, see her off, and land, in an aircraft that does not feel like the Buccaneer. First part, in review (2026-12-31): take-off, handling, reheat and landing, chosen on the menu. The front cockpit and its optical sight are in review. Radar, missiles, fighter control and the scramble, under its own callsign, are in review. Remaining: British paint for the player airframe. Then its own missions: combat air patrol (merged 2026-12-31), practice interceptions (in review 2026-12-31), escort. Cockpit finish review approved the revised main panel. The coaming, consoles, canopy frame, seat, stick and throttles are in review with a closed footwell and the established gauge, eye and radar positions.
2. **E15.2 A proper use for the Phantom's missiles.** Asked for by Matt, 2026-12-31. The missiles fly and hit (E15.1), but the Bear is the only target and shooting her is an attack without leave. In three parts: live firing at a target drone over a sea range, as an exercise with a result; simulated shots in the practice interceptions, judged on range, lock and position; and real use in a skirmish, once Command gives leave by radio. Acceptance: a drone can be shot down without tension or trust suffering for it, a simulated shot is scored in the debrief and nothing leaves the aircraft, and no real aircraft can be fired on by mistake for an exercise. The second part, simulated shots, is in review (2026-12-31). Matt decides when Command gives leave to fire on an aircraft; do not build the third part before that.
3. **E14.1 Buccaneer navigator's seat.** Acceptance: fly an exercise from the rear seat with radar, stopwatch, chart and moving map while an AI pilot follows instructions. First version merged in PR #128 (2026-12-31): everything but take-off and landing, which stay in the front. The pilot's voice and low flying over land followed after Matt's first flight. The modelled rear cockpit with working instruments is in review. A 250 kt order for talkdown is implemented on `codex/night-ordered-pilot` (2027-01-01), with caption-only new replies and user flight pending. The attack circuit remains open: a baseline run reached 8.5 NM from the target, and tighter-turn attempts lost bombing accuracy; redesign attack geometry rather than tuning the same extension. Remaining: radar and landing with the player in the back. See [navigators-seat.md](../../docs/navigators-seat.md).

### Later, in this order

1. Shackleton and Nimrod operator stations (E15, E20).
2. The other aircraft: Gannet, Lightning, Hunter, Canberra (E15).
3. **E26.2 Qualifications and commendations.** Personal and squadron records, aircraft qualifications and commendations, feeding the trust from E12.6. Acceptance: a qualification changes what the player is asked to do, and no aircraft or weapon is locked behind it.

Roles, stations and bases for these are in [direction-reference.md](direction-reference.md).

### Not in the order

- **Multiplayer (E21)** is a separate decision for Matt. Do not build for it until it is taken. The crew command rule under Design principles is the only preparation.
- **Foundations (F01 to F24)** are done when a milestone above needs one, not for their own sake.
- Any epic below that is not named above is unscheduled.

## Player snag triage (2027-01-01)

Matt's recent flight reports take priority over feature expansion where they block a sortie. These are open until flown and accepted; a local code change or existing feature is not a player verdict. P0 is a broken role, mission or recovery loop; P1 is a visible or operational defect; P2 is planned expansion. Assign implementation to the established epic, without renumbering E26 exercises or E27 operations room.

| Priority | Workstream | Report and next acceptance check |
|---|---|---|
| P0 | E06 radio and E11 sensors | Buccaneer receives unsolicited air plots and Phantom receives unsolicited surface plots. Role filter is local on `codex/night-ordered-pilot`; verify actual tasking, safety calls, requested picture and overheard traffic in both aircraft. Radar contact movement and display lag: compare sensor update, track motion and map/radar display against the same moving target. |
| P0 | E06 radio and E20 maritime | Nimrod says “operations normal” with the cruiser a few miles from Ark Royal. Local suppression covers tracked hostile ships within 12 NM; verify a truthful contact report and timing near the carrier in flight. |
| P0 | E07 / E25 carrier recovery | Wave-off tolerance is too strict. Measure approach envelope and deck safety separately; recover from modest deviations while retaining a genuine unsafe wave-off. |
| P0 | E14 rear-seat pilot | Attack turns take too long and can exceed 2 NM from the target; redesign attack circuit without sacrificing bomb-hit accuracy. Back-seat talkdown speed now includes 250 kt locally; fly the approach and check that the pilot can comply. |
| P0 | E26 / E15 Phantom exercises | Successful CAP and training need a meaningful debrief and saved result, including uneventful patrols. Verify a completed patrol is recognised in the flying record and subsequent briefing. |
| P1 | E10 / E14 / E25 formation | Lancer is an operational Buccaneer wingman sharing the player's task and recovery cycle, rather than decorative traffic. Support two-ship now and plan four- and six-ship packages with coordination and deck capacity. The cited video is a research lead, not a specification. |
| P1 | E15 Phantom formation | Player Phantom gets a wingman and appropriate paired calls and task behaviour, as AI Phantom flights do. |
| P1 | E15 / E02 avionics and stores | Buccaneer missile loadout and period-appropriate RWR for aircraft that carried it; define aircraft variant, stores, indications and gameplay before implementation. |
| P1 | E06 communications | Replace generic message-box presentation with period-appropriate radio treatment. Reduce repetitive navigation headings; give useful altitude, surface/air distinction and distance when known. Add two-way exchanges with aircraft guiding the player. Russian ship speech needs a distinct, credible Russian-accented voice. Review scripts and audio availability before voice work. |
| P1 | E01 / E14 cockpits | Buccaneer front and rear textures, layout and apparent rear-seat eye height need visual review at large screen size. Raise cockpit resolution where the source supports it; capture matched pilot and observer views. Add a head-down gauge view retaining some forward sight, rear-seat head tracking and limited peeking around the front seat. |
| P1 | E16 / E12 traffic | Soviet aircraft close too aggressively. Check intended separation, relative speed and encounter response across intercept and flypast scenarios. |
| P1 | E01 lighting | Bomb stores appeared self-lit. Intrinsic emission removed locally; inspect mounted and falling bombs in sunlight and shadow. |
| P2 | E26 / E15 training | A dedicated training flight path in a suitable period aircraft, with Hunter as a candidate and Jaguar subject to era/scope review. Exercise results feed the same record. |
| P2 | E27 operations room | An opening introduction and menu that establish the setting, with a persistent skip action and fast path into the current flight. |
| P2 | E23 saved world / E27 identity | Sign-in and a durable personal world/flying record across devices; specify guest/local save migration, privacy and recovery before choosing an account service. Existing local theatre saves are a starting point. |
| P2 | F18 release and IP | Review repository visibility, access, asset licences and release boundaries before broader exposure. Matt chose to leave repository visibility unchanged for now; keep private-repo decision on the wider roadmap. |

## Functional epics
- E01 Cockpit completion and instrument fidelity
- E02 HOTAS and configurable controls
- E03 Rendering stability: shoreline and cloud jitter
- E04 Terrain, vegetation, buildings and outer terrain
- E05 Water, weather, canopy spray and ultra-low-level immersion
- E06 Intelligent navigator and radio: position, altitude, context-aware calls
- E07 Approach, glide slope and landing guidance
- E08 Kinloss and period Inverness airfields
- E09 Period maps, moving map, timers, waypoints and dead reckoning
- E10 Independent AI aircraft operations
- E11 Shared radar and intelligence picture, contact uncertainty
- E12 Persistent dynamic theatre, emergent sorties, tension and readiness
- E13 Crash physics, component damage and failures
- E14 Rear-seat navigator and AI pilot
- E15 Additional British aircraft: Gannet AEW, Nimrod, Phantom, Sea Vixen, Hunter, Lightning QRA, Canberra; AI first
- E16 Soviet aircraft: Bear-D, Badger, Il-38, MiG-21, MiG-23 initially; historical validation required
- E17 British and Soviet fleets: Ark Royal, Eagle, escorts, auxiliaries; initial Soviet Sverdlov, Kynda, Kashin, Krivak, intelligence trawler
- E18 Submarines, initially Victor class
- E19 Naval motion, damage, flooding and sinking
- E20 Maritime surveillance and ASW gameplay
- E21 Multiplayer: shared cockpit, separate aircraft, radio, AI takeover, persistent sessions
- E22 Historical era configuration
- E23 Persistent theatre saves and recovery
- E24 Performance and simulation optimisation
- E25 Carrier operations: player deck guidance, servicing and autonomous carrier sorties
- E26 Exercises: the daily work, flown almost blind, with results that last
- E27 Squadron operations room: the start menu as the state of the theatre

## Foundations
- F01 Architecture audit
- F02 Modular aircraft definitions
- F03 Common simulation entities
- F04 Simulation/render separation
- F05 Central simulation clock
- F06 Unified semantic input
- F07 Crew and systems architecture
- F08 Navigation and airfield registry
- F09 Events and messaging
- F10 World state and persistence
- F11 Asset management and streaming
- F12 Physics and collision framework
- F13 Network-ready state ownership
- F14 Performance instrumentation
- F15 Automated regression checks
- F16 Agent documentation and context efficiency
- F17 Configuration-driven content
- F18 Development and release management
- F19 Developer mode and reproducible scenarios
- F20 Asset validation and conversion
- F21 Telemetry and diagnostics
- F22 Credit management
- F23 Coordinate, time and unit conventions
- F24 Versioned state/configuration schemas

## Design principles
[DIRECTION.md](../DIRECTION.md) holds the gameplay principles. For the build: one persistent theatre independent of the player, scalable browser rendering and simulation LOD, and no speculative abstractions without a concrete use.

- **Full working life.** Every operational aircraft, the player's included, is prepared, launched, tasked, recovered, refuelled, rearmed and sent out again. Extend the shared lifecycle in `src/aiSortie.ts` and the deck service rules; do not start a second one. New aircraft types are not finished until they complete the cycle. Applies to work as it is done; it is not a milestone of its own.
- **Crew commands.** Any new crew action is a command that the simulation carries out in the same way whether the player or an AI crew member gives it, as the map, radio menu and keys already share `assign(task)` in `src/crewPanel.ts`. Do not put the action's logic in a button or key handler. This needs no networking, accounts or shared sessions.

## Operational Moray refinements (2026-12-29)
- E10.4a AI configuration and rigging: explicit flight phases, gear/flap commands, model-specific animation bindings. The Nimrod and Shackleton GLBs have a single body mesh, apart from the undercarriage and the Shackleton's propellers (split out 2026-12-29); Phantom has 22 meshes, no animation clips. Inspect and rig offline; no blind mesh hiding.
- E10.4b taxi, departure, approach and recovery; E10.5 squadron activity. Phantom pair (leader and wingman) implemented for review; Nimrod and Shackleton remain. The Phantom source mesh has no landing gear and its meshes are split by paint, so gear was added and flaps are open.
- E06.1 station identities, persistent distinct voices and callsigns; E06.2 responsive hierarchical comms with keyboard/touch/HOTAS navigation; E06.3 event-driven transmissions and radio audio effects.
- E11.3 radar picture and radio integration (sensor-derived tracks for Moray Radar merged 2026-12-29); then E09, E16.1 and E12.1. Preserve parallel flight experience improvements.
- E09.1 map, waypoints and reported contacts (2026-12-29, [navigation.md](../../docs/navigation.md)); E09.2 stopwatch and dead reckoning with fixes (2026-12-29). E09.3 missions chosen on the map, one set of contacts for map, navigator and radar, practice ships kept for training (2026-12-30, in review). Open: user verdict, spoken bearings to fixed places from the estimate, flight-plan timings.
- E07.1 choose the airfield and runway end to land on; guidance, navigator, map, tower and Phantoms follow the choice (2026-12-30, [airfields.md](../../docs/airfields.md#choosing-a-runway)). Open: user verdict, wind in the flight model.
- E07.2 radar talk-down to the chosen runway: headings, heights, centreline, glidepath, clearance and go around (2026-12-30, [airfields.md](../../docs/airfields.md#being-talked-down)). Open: user verdict, period wording.
- E07.3 Ark Royal talks the player down to the wires, and after any landing the player taxis in and parks before the debrief (2026-12-30, [carrier.md](../../docs/carrier.md#being-talked-down-to-the-deck)). Open: user verdict.
- E16.1 first Soviet contact: one Bear-D patrols past Ark Royal, is reported by Moray Radar as unidentified and is identified by eye. Merged 2026-12-29 (PR #56) with an original stand-in model. Open: licensed Bear model, other Soviet types.
- E16.2 Soviet Badger: a Tu-16 that comes for its own reasons as well as the Bear, is reported unidentified, met by the Phantoms or the player, and remembered between flights. In review 2026-12-31. Pass: it comes unscripted in a new and an old saved world, every call names the right type, and one pair can deal with both in turn.
- E12.2/E23.1 saved Moray world: clock, ships, AI aircraft, controller and ship stocks carry on between flights (2026-12-29). Open: losses, time passing while away, more than one save.
- E20.1/E12.3 the cruiser can be attacked, hits on ships are saved, and theatre tension with an alert state answers attacks and eases with time (2026-12-29). E19.1 ships lose way, burn, flood, list and sink according to where and how often they are hit (2026-12-29). E13.1 the player's aircraft can be damaged by its own bombs, overstress and hard landings, and flies accordingly (2026-12-29). E20.2 the cruiser fires back, only if attacked on that flight, with one setting to switch it off (2026-12-29). Hitting the sea or the ground now ends the flight, and being shot at shows, sounds and shakes, with cockpit warnings and navigator calls (2026-12-30). E20.5 flying low hides the player from her gun radar and spoils her aim (2026-12-30). Open: rescue, repairs, visible damage to aircraft, collisions, losing the aircraft for good.
- E20.6 first exercise merged in PR #97 (2026-12-30): a blind anti-ship tasking in the saved world with a hulk to bomb, changes on the way and a debrief. Open: qualifications, more kinds of exercise, fighters that attack the player, recorded calls.
- E12.1 first theatre controller: Moray Radar's unidentified tracks scramble the Phantom pair, limited by readiness, with seeded Bear visits. Merged 2026-12-29 (PR #59). Open: more squadrons and bases, fuel and weapons for AI aircraft, the Bear reacting to being intercepted.
- E20.3/E12.5 orders from the world: Moray Radar asks the player to find the ship the Nimrod has reported, then to shadow her; the outcome changes tension, what radar still holds and when the next order comes (2026-12-30, in review). Next: E17.2, then E12.6. Open: user verdict, orders about other contacts, more than one order.
- E17.1 first Soviet warship: one Sverdlov-class cruiser steams off the Moray Firth, is found by the Nimrod's own surface search, is reported as unidentified with bearing and range, and is named once the player has seen it. Merged 2026-12-29 (PR #60). Open: escorts, reactions to aircraft, other classes.
- Asset acceptance: gear/doors, control surfaces, propellers where applicable, appropriate variants, geometry budgets, verified redistribution rights. Free assets only.

## Role-dependent communications (2026-12-29)
- E06.4a merged 9524915 (CI 52497200503): on-demand truth-based air picture, text only.
- E06.4b: role-specific station capabilities and menus, shared transmission contract, player or AI ownership independent of station identity. Pilot, navigator, ground/tower, radar controller, airborne early warning and maritime mission crew roles. Do not hardcode the player as a Buccaneer recipient.
- E06.5 (in review 2026-12-29): proactive AI transmissions triggered by meaningful simulation events, including routine station activity, contact changes and relevant safety advisories. Use priority, expiry, deduplication, cooldowns and relevance filtering; avoid constant chatter. Preserve request/response and allow player-controlled stations to receive requests and issue reports.
- E06.6 (in review 2026-12-30): radar talks to other aircraft as well as the player (Matt: "all radar calls are for me - they shouldn't be"). Pass condition: on an ordinary flight more of its calls are to others than to the player, they answer, and none asks the player for anything.
- E06.7 (in review 2026-12-31): patrol aircraft report their own contacts (Matt: "ATC seems to be doing all the work"). Watchman reports and hands over aircraft, Mariner ships, from their own radars; Moray Radar covers what is left. A local E06 role filter on `codex/night-ordered-pilot` (2027-01-01) suppresses routine air plots to the Buccaneer and routine surface plots to the Phantom, but lets an expressly pursued contact through and invites a Buccaneer able to cover until the fighters arrive. Full tests, typecheck and build pass. Pass condition for user flight: each crew hears contacts when tasked or relevant to its job, while urgent traffic warnings and calls to other aircraft remain audible. Further work: review visual identification, requested radar picture and broader comms cadence and voice treatment.
- E06.8 (local on `codex/night-ordered-pilot`, 2027-01-01): Mariner's routine "operations normal" check-in is withheld when its radar holds a hostile ship within 12 NM of the patrol or Ark Royal. Targeted near-ship tests, full tests, typecheck and build pass. Review in flight with the Soviet cruiser near the carrier; a call about the actual contact remains a separate comms work item.
- Bomb store lighting (local on `codex/night-ordered-pilot`, 2027-01-01): remove the bomb material's intrinsic emissive illumination so mounted and released stores take scene lighting. Glow exclusion already exists. Full tests and build pass; visual flight review remains open.
- E06.3b: integrate audio playback, distinct licensed voice banks, shared arbitration with existing intercom; captions fallback. E11.3: separate sensor-derived tracks from simulation truth and expose only information available to each station. E14/E15/E20/E21 reuse the same station network for playable crew and multiplayer.

## E25 Carrier operations (2026-12-29)
Status: planned; existing launch/recovery and decorative deck activity are documented in [carrier.md](../../docs/carrier.md). Do not treat scenery aircraft or crew as operational entities.

| Milestone | Scope | Acceptance condition |
|---|---|---|
| E25.1 (implemented, playtest open) | Player deck marshal and contextual carrier controller | From recovery or parking, follow visible signals and concise guidance to the working bow catapult or a parking position; alignment and clearance reflect actual deck state. |
| E25.2 (merged, playtest open) | Player refuel and rearm | At a valid parked servicing position, select fuel and available stores; quantities update without restarting, respect capacity and inventory, and servicing cannot occur in flight. |
| E25.3 (implemented, playtest open) | Autonomous carrier aircraft | At least one AI aircraft completes parking, departure, independent sortie, recovery and turnaround using the shared E10 lifecycle; carrier-relative positions follow ship motion. |
| E25.4 (one AI aircraft and the player, playtest open) | Shared deck occupancy and scheduling | Player and AI reserve parking, taxi and launch/recovery resources; conflicting movements wait or reroute; no overlapping reservations. |
| E25.5 | Carrier readiness and persistence | Track aircraft complement, readiness, fuel/stores, servicing and sortie allocation; save/restore with E12/E23. |

Sequence: E25.1–2 alongside E10.4b; E25.3 after shared lifecycle and suitable aircraft rigging; E25.4–5 incrementally with E17, E12 and E23. Reuse E06 station communications and existing carrier physics; do not create a second aircraft lifecycle. Keep controls accessible and avoid paperwork-heavy gameplay. Historical crew signals and aircraft variants require reference checks; use free licensed assets with provenance.

Verification: targeted deterministic tests for service eligibility, inventory bounds, lifecycle transitions, moving-deck coordinates and resource reservations; run typecheck, tests and build. Browser scenario: recover, clear deck, park, refuel/rearm, follow marshal, launch again without reset; later repeat with autonomous traffic. User judges visual guidance and gameplay quality. Inspect current code before choosing implementation files.

## Urgent player-reported visual regressions (2026-12-29)
Priority: urgent, ahead of new feature expansion; open, not verified fixed.
- E01.1 / E03: cockpit gauges and cockpit surfaces still visibly jitter. Investigate depth conflicts, transform/update ordering and camera-relative precision using reproducible cockpit views; do not assume a cause. Acceptance: stable gauges and surfaces in stationary and manoeuvring flight, without sacrificing instrument readability.
- E01.2: cockpit HUD combiner glass has lost visible thickness (interpretation of user wording “huddle glass”; confirm component if ambiguous). Restore convincing edge thickness while preserving transparency and HUD readability. Compare against prior accepted cockpit views and references. Status: edge restored 2026-12-29, open until the user confirms it.
- E01.3: Buccaneer pilot cockpit weathering and hardware density. First review covers the windscreen retaining strip, port sill seam and port console. Acceptance: the sill hides the scenery below the glazing, console hardware reads from the pilot eye, and the working gauges and controls retain their fit.
- E01.3: engine gauges look cut off by the canopy and the gauges on the dash sit badly (2026-12-30). Acceptance: every dial whole from the resting view, cases seated on the coaming and evenly spaced. Status: rearranged 2026-12-30, open until the user confirms it.
- E03.1 / E05: severe persistent water jitter. Reproduce at low altitude and during turns; isolate water geometry, depth, shader and camera-relative precision as applicable. Acceptance: no distracting water flicker/jitter in representative low-level flight; preserve shoreline and performance.
- E03.3: small stutter in flight while ground tiles build (2026-12-30). Acceptance: no more than two frames over 25 ms in two minutes of low flight on the user's Mac, ground unchanged. Status: measured as met 2026-12-30; a phone is untried; open until the user confirms.
Evidence: capture before/after matched browser views or video, run targeted regression checks, typecheck/test/build, and obtain user visual confirmation. Previous visual fixes do not close these reports. Apply K1 stalled-method rule where applicable.

## F11 Asset delivery, bandwidth and hosting efficiency (2026-12-29)
- F11.1: inventory and R2 smoke test passed (Actions run 52550054711); approximately 144 MB of public assets, excluding development evidence. Bucket northern-spear-assets; Render remains application host.
- F11.2: versioned R2 sync verified in [Actions run 52551218082](https://github.com/mattoakes1985/BuccaneerSim/actions/runs/52551218082). Acceptance: five public asset directories uploaded with exact relative paths and matching key/size inventory; public readiness marker retrieved. No automatic deletion. Credentials restricted to bucket and stored as GitHub Actions secrets.
- F11.3: configurable R2 delivery for cockpit, models, sound and both terrain regions merged into main in PR #46 (d80f13f); CI and pre-merge browser remote/fallback tests passed. Render configuration is user-reported complete; live network verification and bandwidth measurement remain open. The production build enables only the matching public tree SHA after verifying the readiness marker. Development, builds without a verified release and failed remote requests use local assets. See [asset delivery](../../docs/asset-pipeline.md#f113-r2-delivery).
- F11.4 (non-blocking backlog; custom domain deferred): optional production custom domain and CDN caching, measure cold/warm transfer and frame/load performance; investigate compression and selective streaming. Use the existing rate-limited r2.dev endpoint for current development; revisit production CDN before wider release. Monitor storage growth and introduce explicit retention policy before pruning. Current workflow uses complete versioned snapshots, not cross-version deduplication.
- Keep Render serving application and multiplayer; do not remove local assets until remote delivery and rollback are verified. Prefer GitHub Actions and targeted tests to Codex for infrastructure work.
