# Northern Spear — Roadmap II: From Aircraft to Theatre
Working roadmap, 2026-12-28. Proposed sequencing; no implementation implied.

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
- E15 Additional British aircraft: Gannet AEW, Nimrod, Phantom, Sea Vixen, Hunter, Lightning QRA; AI first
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

## Proposed next sequence
F16.1 context rationalisation; F01.1 execution-path audit; F14/F15 baseline; F06 input; F02 aircraft definitions; F08 navigation; F03 entities; F04 orchestration. Preserve functional development alongside enabling work. Do not build speculative abstractions without a concrete use case.

## Design principles
One persistent theatre independent of players; emergent sorties rather than fixed missions; historical authenticity; interchangeable crew and aircraft; persistent consequences; scalable browser rendering and simulation LOD. Multiplayer readiness now, multiplayer implementation later. Exact historical variants and deployment dates need research.

## Operational Moray refinements (2026-12-29)
- E10.4a AI configuration and rigging: explicit flight phases, gear/flap commands, model-specific animation bindings. The Nimrod and Shackleton GLBs have a single body mesh, apart from the undercarriage and the Shackleton's propellers (split out 2026-12-29); Phantom has 22 meshes, no animation clips. Inspect and rig offline; no blind mesh hiding.
- E10.4b taxi, departure, approach and recovery; E10.5 squadron activity. Phantom pair (leader and wingman) implemented for review; Nimrod and Shackleton remain. The Phantom source mesh has no landing gear and its meshes are split by paint, so gear was added and flaps are open.
- E06.1 station identities, persistent distinct voices and callsigns; E06.2 responsive hierarchical comms with keyboard/touch/HOTAS navigation; E06.3 event-driven transmissions and radio audio effects.
- E11.3 radar picture and radio integration (sensor-derived tracks for Moray Radar merged 2026-12-29); then E09, E16.1 and E12.1. Preserve parallel flight experience improvements.
- E09.1 map, waypoints and reported contacts (2026-12-29, [navigation.md](../../docs/navigation.md)); E09.2 stopwatch and dead reckoning with fixes (2026-12-29). E09.3 missions chosen on the map, one set of contacts for map, navigator and radar, practice ships kept for training (2026-12-30, in review). Open: user verdict, spoken bearings to fixed places from the estimate, flight-plan timings.
- E07.1 choose the airfield and runway end to land on; guidance, navigator, map, tower and Phantoms follow the choice (2026-12-30, [airfields.md](../../docs/airfields.md#choosing-a-runway)). Open: user verdict, wind in the flight model.
- E07.2 radar talk-down to the chosen runway: headings, heights, centreline, glidepath, clearance and go around (2026-12-30, [airfields.md](../../docs/airfields.md#being-talked-down)). Open: user verdict, recorded voice, period wording, a carrier version.
- E16.1 first Soviet contact: one Bear-D patrols past Ark Royal, is reported by Moray Radar as unidentified and is identified by eye. Merged 2026-12-29 (PR #56) with an original stand-in model. Open: licensed Bear model, other Soviet types.
- E12.2/E23.1 saved Moray world: clock, ships, AI aircraft, controller and ship stocks carry on between flights (2026-12-29). Open: losses, time passing while away, more than one save.
- E20.1/E12.3 the cruiser can be attacked, hits on ships are saved, and theatre tension with an alert state answers attacks and eases with time (2026-12-29). E19.1 ships lose way, burn, flood, list and sink according to where and how often they are hit (2026-12-29). E13.1 the player's aircraft can be damaged by its own bombs, overstress and hard landings, and flies accordingly (2026-12-29). E20.2 the cruiser fires back, only if attacked on that flight, with one setting to switch it off (2026-12-29). Hitting the sea or the ground now ends the flight, and being shot at shows, sounds and shakes, with cockpit warnings and navigator calls (2026-12-30). Open: rescue, repairs, visible damage to aircraft, collisions, losing the aircraft for good.
- E12.1 first theatre controller: Moray Radar's unidentified tracks scramble the Phantom pair, limited by readiness, with seeded Bear visits. Merged 2026-12-29 (PR #59). Open: more squadrons and bases, fuel and weapons for AI aircraft, the Bear reacting to being intercepted.
- E20.3/E12.5 orders from the world: Moray Radar asks the player to find the ship the Nimrod has reported, then to shadow her; the outcome changes tension, what radar still holds and when the next order comes (2026-12-30, in review). On hold: tension levels with triggers on both sides and a limited skirmish, while the user weighs mostly training with occasional real events (2026-12-30). Open: user verdict, orders about other contacts, more than one order.
- E17.1 first Soviet warship: one Sverdlov-class cruiser steams off the Moray Firth, is found by the Nimrod's own surface search, is reported as unidentified with bearing and range, and is named once the player has seen it. Merged 2026-12-29 (PR #60). Open: escorts, reactions to aircraft, other classes.
- Asset acceptance: gear/doors, control surfaces, propellers where applicable, appropriate variants, geometry budgets, verified redistribution rights. Free assets only.

## Role-dependent communications (2026-12-29)
- E06.4a merged 9524915 (CI 52497200503): on-demand truth-based air picture, text only.
- E06.4b: role-specific station capabilities and menus, shared transmission contract, player or AI ownership independent of station identity. Pilot, navigator, ground/tower, radar controller, airborne early warning and maritime mission crew roles. Do not hardcode the player as a Buccaneer recipient.
- E06.5 (in review 2026-12-29): proactive AI transmissions triggered by meaningful simulation events, including routine station activity, contact changes and relevant safety advisories. Use priority, expiry, deduplication, cooldowns and relevance filtering; avoid constant chatter. Preserve request/response and allow player-controlled stations to receive requests and issue reports.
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
- E01.3: engine gauges look cut off by the canopy and the gauges on the dash sit badly (2026-12-30). Acceptance: every dial whole from the resting view, cases seated on the coaming and evenly spaced. Status: rearranged 2026-12-30, open until the user confirms it.
- E03.1 / E05: severe persistent water jitter. Reproduce at low altitude and during turns; isolate water geometry, depth, shader and camera-relative precision as applicable. Acceptance: no distracting water flicker/jitter in representative low-level flight; preserve shoreline and performance.
Evidence: capture before/after matched browser views or video, run targeted regression checks, typecheck/test/build, and obtain user visual confirmation. Previous visual fixes do not close these reports. Apply K1 stalled-method rule where applicable.

## F11 Asset delivery, bandwidth and hosting efficiency (2026-12-29)
- F11.1: inventory and R2 smoke test passed (Actions run 52550054711); approximately 144 MB of public assets, excluding development evidence. Bucket northern-spear-assets; Render remains application host.
- F11.2: versioned R2 sync verified in [Actions run 52551218082](https://github.com/mattoakes1985/BuccaneerSim/actions/runs/52551218082). Acceptance: five public asset directories uploaded with exact relative paths and matching key/size inventory; public readiness marker retrieved. No automatic deletion. Credentials restricted to bucket and stored as GitHub Actions secrets.
- F11.3: configurable R2 delivery for cockpit, models, sound and both terrain regions merged into main in PR #46 (d80f13f); CI and pre-merge browser remote/fallback tests passed. Render configuration is user-reported complete; live network verification and bandwidth measurement remain open. The production build enables only the matching public tree SHA after verifying the readiness marker. Development, builds without a verified release and failed remote requests use local assets. See [asset delivery](../../docs/asset-pipeline.md#f113-r2-delivery).
- F11.4 (non-blocking backlog; custom domain deferred): optional production custom domain and CDN caching, measure cold/warm transfer and frame/load performance; investigate compression and selective streaming. Use the existing rate-limited r2.dev endpoint for current development; revisit production CDN before wider release. Monitor storage growth and introduce explicit retention policy before pruning. Current workflow uses complete versioned snapshots, not cross-version deduplication.
- Keep Render serving application and multiplayer; do not remove local assets until remote delivery and rollback are verified. Prefer GitHub Actions and targeted tests to Codex for infrastructure work.
