# Current development state
Updated 2026-12-31. This is the short handover, not a historical log.

## Product
Northern Spear (working title): evolve the existing browser Buccaneer simulator into a persistent British Cold War aviation theatre. Preserve the playable Buccaneer and browser-first performance. What the game is: [DIRECTION.md](DIRECTION.md). What comes next: the order at the top of [Roadmap II](plans/northern-spear-roadmap.md).

## Current milestone
Buccaneer pilot cockpit detail pass, in visual review on `codex/buccaneer-port-cockpit`. The existing cockpit shape gains a weathered windscreen strip, an opaque port sill joint and more densely fitted port console plates. The quadrant review adds fitted frame feet and starboard sill trim, plus small hardware and wear changes to both consoles. See [asset notes and reference photos](../public/cockpit/README.md#port-console-and-sill-detail).

E16.2 Soviet Badger, in review on `claude/project-thread-cvji0z`: a second Soviet aircraft with plans of its own, `badger` beside `bear` on the Soviet state. `src/badgerPatrol.ts` holds how it flies and `isSovietAircraft`; `AircraftType` in `src/sovietForces.ts` is where another type would go. See [soviet-forces.md](../docs/soviet-forces.md#what-they-do). `?badger=0`, `?inspect=badger`. User flight pending. Next: Il-38, or a pair of Badgers.

E14.1 navigator's seat, first version merged in PR #128: `src/navigatorSeat.ts` is the station, `src/orderedPilot.ts` the pilot who flies its orders, `src/surfaceRadar.ts` the radar. `&seat=back`, or `/` in flight. See [navigators-seat.md](../docs/navigators-seat.md). Matt flew it on 2026-12-31: the pilot ignored orders and said nothing, and the station needs a real cockpit. `orderedPilot.ts` now flies orders up to 1,000 ft above the ground and uses the airbrakes; `src/pilotCalls.ts` is his voice. Codex's observer cabin (PR #134) now has live instruments, `src/navCockpit.ts`: radar on the scope, dials, and the chart on a knee board, with a small strip of orders instead of the dashboard. User flight pending. Next: radar fixes.
E15.1 Phantom cockpit finish, in review on `codex/phantom-main-panel`. Matt approved the revised main panel and called out the see-through footwell. The Blender cabin adds the remaining fittings and a continuous liner. The pilot-specific airframe cut clears the footwell. Matt approved the rest of the cabin and requested a revised windscreen frame and more weathered metal. The revised bow and finish are in visual review. See [front cockpit](../docs/phantom.md#front-cockpit).

E15.1 practice interceptions and the second part of E15.2, in review on `claude/project-thread-o7ubcb`: `src/raidExercise.ts` is the Phantom's exercise, and `simulated` on the fighter (`src/fighter.ts`) makes the trigger a practice one. See [phantom.md](../docs/phantom.md#practice-interceptions). User flight pending. Next: escort.

E15.1 combat air patrol, merged in PR #123: `src/airPatrol.ts` holds the station and its clock, `patrol` on the stores says whom the player covers, and an interception met on the way is the same job as the scramble. See [phantom.md](../docs/phantom.md#the-combat-air-patrol). User flight pending.

E15.1 radar, missiles and the scramble, in review on `claude/project-thread-y69far`, on top of the front cockpit: the Phantom flies as Falcon One (`flyAs` in `src/radioStations.ts`), is scrambled to the Bear before Sabre, and has a radar and missiles. `src/playerIntercept.ts` is the job, `src/fighter.ts` the weapons, `src/radarScope.ts` the screen on Codex's `radarMount`. See [phantom.md](../docs/phantom.md#the-scramble). User flight pending.

E15.1 Phantom cockpit, merged in PR #124: the earlier enclosure failed Matt’s windscreen, sight mount and panel density review. The revised closed station has a profiled three-pane windscreen, mounted sight and denser instrument banks verified against [six photo sectors](research/2026-12-31-phantom-cockpit-sectors.md). The pilot eye and radar mount retain their existing fit. User visual review and physical phone performance are open.

The player's Phantom now wears the computer-flown pair's Royal Navy exterior, with moving surfaces and gear doors, on `claude/project-thread-sz9y5g`. User flight pending.

E15.1 first part, in review on `claude/project-thread-kghlby`: the player can choose a Phantom on the start menu or with `&aircraft=phantom`. `src/aircraftDefinitions/phantom.ts` is how it flies; `src/phantomAirframe.ts` and `src/phantomCockpit.ts` hold everything that depends on the model. No radar, weapons, exercises or orders yet. Sources, estimates and what is left: [phantom.md](../docs/phantom.md). User flight pending. Next: radar, missiles and the scramble to the Bear.

E17.2 fewer interruptions, in review: exercises were interrupted within a minute or so on most flights, because every contact is new on every flight. `patience` in `src/morayTheatre.ts` now leaves an exercise alone for a random time that depends on the alert state (`UNDISTURBED_SECONDS`), and the radio keeps unasked-for contact reports from the crew meanwhile. User flight pending.

E06.7 patrols report their own contacts, in review: the Shackleton has an air search radar (`airSearchSpec`), tracks carry `by`, and `holder` in `src/radioTraffic.ts` picks who speaks. See [navigation.md](../docs/navigation.md#who-reports-what). All lines are recorded. User flight pending.

E12.6 lasting losses, in review: `src/losses.ts` keeps the Nimrod or a Buccaneer lost in a skirmish out of the saved world for several flights; a Shackleton or Ark Royal's Buccaneer covers. See [soviet-forces.md](../docs/soviet-forces.md#losses). `?lost=nimrod,buccaneer`. User flight pending.

E12.6 first skirmish, merged in PR #112: `src/skirmish.ts` takes the cruiser from warning to shots to a short fight, Command releases weapons by radio, and either side can break off. `guns` on the ship carries her captain's orders to `src/shipGuns.ts`; `danger` on the Moray theatre is the job line, ahead of any other. See [soviet-forces.md](../docs/soviet-forces.md#the-skirmish). `&cruiser=close&skirmish` or `&tension=70`. User flight pending. Still open in E12.6: trust choosing real tasks; the Bear and Phantoms in a fight.

E07.3 landing on Ark Royal, in review on `claude/project-thread-aut0fx`: `src/shipTalkdown.ts` turns the moving deck into a still runway for the talk-down controller, who starts by herself when the ship is chosen. `src/parking.ts` decides when a landed aircraft is parked, which now opens the exercise debrief. User flight pending.

One layout for the flying screen (Matt, 2026-12-30: "the screen is now very busy"): `taskText` in `src/taskStatus.ts` makes the single mission line, `src/phoneControls.ts` decides which buttons show, the map opens small (`is-small`, `map-full` in `src/mapPanel.ts`), and voices share one place. Keys, credits and head tracking are on the pause screen. New on-screen text needs a place in this layout, not a new panel. User verdict pending.

E12.7 Soviet forces with their own plans is in review on `claude/project-thread-g86phv`, on top of PR #95. `src/sovietForces.ts` decides what the Bear and cruiser do, `src/measures.ts` holds Soviet confidence, tension and trust with every amount. See [soviet-forces.md](../docs/soviet-forces.md). User verdict pending.

E26.1 second part, in review on `claude/project-thread-fu4jnw`: the three measures choose and shape exercises (`kindOdds`, `termsFor` in `src/exerciseResults.ts`; `terms` on the exercise) and results move trust. Still open in E26.1: low-level navigation, carrier landings. User flight pending.

E26.1 first part, built on E20.6 and not yet flown: bombing on Tain range (`src/rangeExercise.ts`) and a simulated attack on Ark Royal (`src/redExercise.ts`; `simulated` on the stores keeps every bomb aboard). Results are kept in the save (`src/exerciseResults.ts`, `exercises` on the world). `&kind=ship|range|red`. Still open in E26.1: Rosehearty and Garvie Island (outside the present terrain), low-level navigation, carrier qualification.

E20.3/E12.5 orders from the world (merged in PR #95; endings and cut-off calls follow in PR #105): `src/orders.ts` gives one order at a time about the Soviet cruiser (identify, then shadow), kept in the theatre state; an unfinished one is not saved. Relief calms the theatre; refusing or leaving her loses her track for 15 minutes. `?region=moray&start=airborne&objective=free&cruiser=close`. User flight pending. E17.2: a real call interrupts an exercise with "No duff", and `src/callStatus.ts` says how the job stands and hands the exercise back when the controller is done. `src/taskStatus.ts` is the one way exercises and real calls show what is left to do and a clear end, on the mission line in every view and on the map (Matt, 2026-12-30: "hard to know when a mission is completed"). The three measures (Soviet confidence, tension, trust) belong to E12.7; this side will read tension and trust in the calls.

E20.6 first exercise (merged in PR #97): `src/exercise.ts` holds the tasking, surprises, hulk and debrief; `exerciseTask` and `onExercise` are how a real call sets it aside and it is taken up again. User flight pending. Exercises are to be most of the game, with real calls interrupting them (Matt, 2026-12-30). Next: recorded voices, mock fighter attacks.

E27.1 operations room, in review on `claude/project-thread-guspnw`, on top of PR #113: the start menu has three folder tabs (Flying, Signals, Log book) and a state board. `src/opsRoom.ts` reads it all from the save. The hours between flights are now lived as the menu opens (`liveOn` in `src/morayWorld.ts`), so that it can tell of them. `?room=quiet` and `?room=incident` show two made-up worlds. User verdict pending.

Start menu (merged in PR #93): `src/flightMenu.ts` holds what it offers, `src/areaSelect.ts` draws it. An exercise is the default task, with free flight beside it. The menu must not say what an exercise holds.

E09.3 missions on the map (merged in PR #92): the mission button is gone, `src/missionChoices.ts` lists what the player can do, and `assign(task)` on the crew panel carries it out. The `contact` objective steers to a reported contact; `stores.mark` is where the plot has it. Practice ships only in a training flight (`training` on the stores). Default objective is now free flight.

E08 Inverness (Dalcross) (PR #96): the field as it was before its 1974 runway extension, runway 06/24, with landing, tower, talk-down and navigator; the start menu also begins at Kinloss and Inverness. `inverness()` in `scripts/build-airfields.py` holds the traced figures. The talk-down controller works from the airfield being landed at. User flight pending.

E11.4 threat-first radar controller is in review on `claude/project-thread-2tdy4j`: Moray Radar reports only `strangers` (range, height, heading, steer, updates as they move), from Lossiemouth when the player is below cover. Known friendlies are not announced; collision warnings are unchanged. Calls are in `radar()` in `src/radioTraffic.ts`.

E20.1/E12.3 attacking the cruiser and theatre tension: she is a target like the practice ships (`stores.others`), hits are saved for every ship (`damage` in the save), and `src/theatre.ts` keeps `tension` and an alert state that changes the Phantoms' posture and the radio. `?cruiser=close&objective=target&target=cruiser`. Merged in PR #71. E19.1 `src/shipDamage.ts`: ships lose way, burn, flood, list and sink; `&hits=<n>&inspect=cruiser` shows it. Merged in PR #72. E13.1 `src/airframeDamage.ts` (made more forgiving 2026-12-30 after Matt's flight, verdict pending): own bomb blast, overstress and hard landings damage the player's aircraft (`airframe` on the flight state); `&damage=port,fuel` starts with it. Merged in PR #73. E20.2 `src/shipGuns.ts`: the cruiser fires back only if attacked on this flight; `RETURN_FIRE` switches it off. That rule is the agents' choice, not Matt's. `src/crash.ts` ends the flight (`lost` on the flight state) on hitting the sea or ground; `src/gunfire.ts` adds tracer, sound and shake without changing danger. Below about 500 ft her gun radar loses the player sooner and aims worse (`followRange`). `src/cockpitAlerts.ts` decides warnings, tones and navigator calls; `src/cockpitWarnings.ts` draws the pilot's lights and holds their positions. New navigator wording is captions only.
E07.1 runway choice: `src/landing.ts` and `landing` on the stores hold the chosen runway, turned to face the landing direction, and everything else reads it. `?land=kinloss-26`. New tower and pilot phrases are captions only. User flight pending. Next: E07.2 controller talk-down.
E07.1 runway choice: `src/landing.ts` and `landing` on the stores hold the chosen runway, turned to face the landing direction, and everything else reads it. `?land=kinloss-26`. New tower and pilot phrases are captions only. User flight pending.

E07.2 talk-down: `src/talkdown.ts` chooses the most useful call from where the aircraft is now, `src/radioTraffic.ts` sends it on the radio in place of the tower, and `talkdown` on the stores switches it on. `&talkdown` in a link. The whole `talkdown-moray` voice is captions only and has no speaker yet. User flight pending.

E25.1 deck marshal: `src/deckMarshal.ts` walks one marshal ahead of the player from the wires to the service bay and catapult; the guidance line shows in the cockpit on the deck. User flight pending.

E25.3 and first E25.4 (merged in PR #68): Ark Royal's own Buccaneer lands, parks, turns round, launches and flies by itself, and waits for the player. `src/arkBuccaneer.ts` is the plan, `deck` in `src/aiSortie.ts` runs any sortie on a moving base, `src/deckTraffic.ts` holds the sharing rules. `?ark=<seconds>`, `?inspect=ark`. Four new phrases are captions only. Next: user flight, then collisions and the ship's fuel (E25.5).

E09.1 map and waypoints (merged in PR #66): **T** opens a period-style chart with position, waypoints, airfields, Ark Royal and contacts as last reported. See [navigation.md](../docs/navigation.md). E09.2 stopwatch and dead reckoning: the position shown is an estimate that drifts until fixed by ON TOP or Moray Radar (`src/deadReckoning.ts`). Next: user flight; then decide whether spoken bearings should use the estimate too.

E12.2/E23.1 the Moray world carries on between flights (merged in PR #64): clock, ships, AI aircraft, the controller's picture, named contacts and Ark Royal's stocks. `src/morayWorld.ts` saves, checks and restores; `src/worldStore.ts` holds it in the browser under `buccaneer-world`. `flight.simulationTime` is now world time and no longer starts at 0. Links with `bear`, `sortie`, `seed`, `cruiser`, `inspect`, `phantom`, `traffic` or `bench` never read or write it. Change `WORLD_VERSION` when the save's meaning changes; an unusable save starts a new world. Later Bear visits meet Ark Royal where she is by then. Not kept: the player's aircraft. The world stands still while nobody flies.

E17.1 first Soviet warship merged in PR #60: one Sverdlov-class cruiser off the Moray Firth, found by the patrolling Nimrod, reported through Moray Radar and identified by eye within 2 NM. `src/sovietCruiser.ts` holds the track and the Nimrod's search radar; `createRadarSensor` now accepts a moving antenna. `?cruiser=close` starts it about 7 NM off the airborne start. Five new phrases are captions only (`build-radio.py --missing`). Next: escorts and reactions.

E12.1 first theatre controller merged in PR #59: a lasting unidentified radar track scrambles the Phantom pair, which intercepts, identifies, shadows and returns. `src/theatre.ts` decides (plain-data state, radar tracks only), `src/aiIntercept.ts` flies the pair away from its planned track, `src/morayTheatre.ts` joins both to the radar and radio. Bear visits vary by seed (`?seed=<n>` repeats one; `?bear=200` brings it close at once). Four new phrases need recording. Next: more squadrons.

E16.1 first Soviet aircraft merged in PR #56: one Bear-D descends past Ark Royal, Moray Radar reports it as unidentified, and flying within 1 NM identifies it. `src/bearPatrol.ts` holds the route; `strangers` in `src/radioTraffic.ts` handles any aircraft the controller cannot name yet. `?bear=<seconds>` starts partway through (`?bear=400` is close to the ship), `?inspect=bear` follows it. The model is an original stand-in built by `scripts/build-bear.py`; five new phrases need recording (`build-radio.py --missing`). Next: a licensed Bear model.

E10.4b Phantom pair merged in PR #50: `src/aiSortie.ts` is the shared lifecycle for E25.3, `src/lossiemouthSortie.ts` the base plan. `?sortie=<seconds>`, `?inspect=phantom|wingman`. Nimrod and Shackleton still circle. `src/propellers.ts` spins any model with `prop_front_*`/`prop_rear_*` nodes (Shackleton, Bear); parked aircraft stay still. The Phantom is a US-painted stand-in with simple added gear.

E06.5 event radio merged in PRs #52, #53 and #55. `src/radioTraffic.ts` turns events into calls, `src/radioNetwork.ts` shares one channel, `src/morayRadio.ts` lists who talks to whom. Voices: [sound notes](../public/sound/README.md#radio-stations).

E06.6 radar works everyone: `others()` in `src/radioTraffic.ts` gives the Phantoms directions once a minute, passes contacts to the nearest patrol, warns patrols of friendly traffic (the player included) and answers check-ins, all from its own tracks. A Bear the Phantoms are handling is no longer reported to a player who is not going to it. Captions between other people are marked **OVERHEARD**. User flight pending.

E11.3 sensor radar merged in PR #54, its phrases recorded. `src/radarSensor.ts` is a reusable sensor; `morayRadarSpec` in `src/morayRadio.ts` holds Moray Radar's figures. Contact calls and the air picture read tracks only. Collision and occupied-runway warnings keep true positions on purpose.

F11.3 merged in PR #46; CI and pre-merge browser remote/fallback tests passed. Render R2 configuration is user-reported complete; live network verification and bandwidth measurement remain open. Read [R2 delivery and agent checklist](../docs/asset-pipeline.md#f113-r2-delivery) before asset changes. Keep local copies and shared loaders. F11.4 is non-blocking; custom domain deferred.

E25.2 player refuel and rearm merged in PR #51: fuel burn, a bow service bay and finite ship stocks. User playtest open. See [carrier.md](../docs/carrier.md#refuel-and-rearm).

E02 controller detection is ready for review on `codex/controller-detection`. Chrome tests with simulated devices covered startup, opening **K** setup, live axes and saved bindings. Verification on the affected HOTAS is open.

Main includes E06.4a radar picture (9524915) and the follow-on role requirements (92336ca). Radio playback, mobile validation, model rigging and HOTAS menu navigation remain open.

The detailed cockpit includes the VIS10 instrument flicker fix and the VIS11 lower seat and raised resting gaze. The user approved the VIS12 curved front windscreen traced from the exterior model. Matched cockpit views are in the VIS11 and VIS12 evidence.

## Existing baseline
TypeScript/Vite/Babylon.js, WebGPU with WebGL2 fallback; fixed-step 120 Hz flight simulation; modular terrain, carrier, fleet, navigator, input and cockpit code. Existing test command: npm run test; also npm run typecheck and npm run build.
VIS7 and VIS8 are deployed milestones. Typecheck, production build and 221 tests passed on the VIS9 review branch. Rear observer station and shared carrier occupancy remain open.

## Urgent user-reported visual regressions (2026-12-29)
Cockpit jitter (VIS13, E01.1) merged in PR #48; the user reports it "seems to have gone", head tracking unconfirmed. Open water (WT2, E03.1) merged in PR #47 and reported better. Sea flicker past the map edge (E03.2) is fixed on `claude/endless-sea`: `outerGrid` in `src/outerTerrain.ts` leaves open sea without a bed; user verdict pending. Stutter while ground tiles build (E03.3): `src/frameSlices.ts` spreads each tile over frames; user verdict pending. The remaining coastline wobble (WT3) has a fix in review on `claude/shoreline-wobble`, open until the user confirms it. HUD combiner glass edge (E01.2) restored in `src/sightGlass.ts`; user verdict pending. Gauge layout (E01.3): `coamingCase` in `src/shroud.ts` seats the coaming instruments; user verdict pending. Prioritise investigation before new feature expansion. See urgent visual regressions in [Roadmap II](plans/northern-spear-roadmap.md). Previous fixes/tests do not establish closure; require matched visual evidence and user confirmation.

## User-reported priorities
HOTAS mapping; cockpit completion; less repetitive navigator with position/altitude/approach guidance; Kinloss and Inverness; shoreline and cloud jitter; outer terrain, vegetation, buildings, water and canopy spray. Carrier operations (E25): player deck marshalling, refuel/rearm, autonomous carrier sorties, shared deck occupancy and persistent readiness. E25.1–2 alongside E10.4b; reuse existing carrier physics and shared lifecycle. See [Roadmap II](plans/northern-spear-roadmap.md) and [existing carrier baseline](../docs/carrier.md).

## Invariants
Simulation truth independent of rendering; preserve existing behaviour during refactors; licensed assets with provenance; evidence before claiming quality; commit verified milestones. Existing quality bars and K1 stalled-method rule remain in force.

## Handover
Keep this file under 5 kB where practical. Record only current task, verified baseline, open issues and next step. Append milestone evidence to STATE.md and ITERATION_LOG.csv; consult historical sections selectively. Verify branch and current code before relying on historical status.
