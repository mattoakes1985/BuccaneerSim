# EF2000 V2.0 playable reference observation

* **Date:** 2026-12-05
* **Reference:** [Retro Online EF2000 V2.0](https://retroonline.net/DOSX/EF2000%20V2.0), launched after the user confirmed ownership of a legal copy.
* **Routes actually played:** Quick Combat mission 1 three times; Simulator → Free Flight → St Petersburg air tour, ground start, taxi, takeoff and manoeuvring until terrain impact.
* **Purpose:** Observe control and feedback principles. This is not a source of Buccaneer flight coefficients or assets.

## Direct observations

* Quick Combat opened a mission-select screen with Rookie/Pro/Topgun difficulty, twelve numbered missions, a short objective and an immediate Accept route. Entering the flight produced a cockpit view quickly.
* The live HUD kept airspeed, G, altitude, a pitch ladder, heading/steering information, targeting symbology and a visible terrain horizon in the same forward view. The first cockpit frame showed about 206 indicated speed, 1.1 G and 1,530 ft; these are screenshots of one evolving mission, not a controlled performance baseline.
* A 0.5-second Up press visibly moved the pitch ladder and horizon. Without a simultaneous controlled baseline this observation cannot yield an exact pitch-response number.
* A 1-second Right press produced a very steep bank in the forward view. The aircraft was destroyed shortly afterward at low altitude. This demonstrates strong control response and clear consequence, but does **not** establish whether EF2000 has hidden flight assistance or how a matched altitude/speed comparison would behave.
* The crash led to a plain Game Over message and an immediate Quick Combat return route. The simulation never left the player wondering whether the attempt had ended.

## Free Flight sortie, 2026-12-05

* The St Petersburg air tour gave a concrete plan before launch: taxi to runway 34, take off with a wingman, then head 270° over the city. The cockpit began at 0 ft and about 250° heading, with runway and airfield buildings visible at a coherent ground scale.
* Period held during taxi steered right. The heading moved through about 270° to 340°; the aircraft ended up on grass beside the runway. That was a piloting error, so this sortie cannot establish runway takeoff or landing behaviour.
* The engine state and wheel brake mattered. With the brake holding the aircraft, speed stayed low despite increasing engine output. Releasing the brake with `W` at full power produced a clear acceleration from near zero through roughly 53, 76 and 127 indicated speed. Numpad `*` engaged afterburner, displayed as `BURN 100` on the HUD. The on-screen engine figure rose toward 100 after the engines were restarted. These are observed display values, not calibrated performance measurements.
* A roughly 1.1-second `Down` press at around 127 indicated speed rotated the nose up and the aircraft became airborne. The next captured HUD showed about 190 indicated speed, a positive 21.5° pitch indication and a right-side `R400` height readout. The forward view exposed the pitch ladder, heading, speed, G and height together throughout the manoeuvre.
* A brief `Right` press at altitude produced a strong bank. After release the view continued into a steep bank and descent; it did not visibly snap level. A countering `Left` press overshot to the opposite bank. The dive accelerated to Mach indications above 1 while the height readout fell; repeated pull-back inputs increased indicated G, but terrain impact ended the sortie. The failure view offered `E - END MISSION`, `C - CANCEL MENU` and `Q - QUIT`.
* This was a real-time, single-attempt keyboard playtest through a browser emulator. Input durations and capture gaps were not controlled; the exact flight laws, rotation speed, climb rate and stall behaviour cannot be inferred from it. The useful comparison is the tight coupling of input, attitude/energy cues and visible consequences.

## Second airborne sortie: visual and camera review

This Quick Combat run was flown at low altitude while switching views. It ended in terrain impact. The observations below describe the browser emulator's visible presentation, not original display resolution or aircraft accuracy.

* **Aircraft exterior:** The player external view (`F4`) kept the whole aircraft large enough to read its pointed nose, foreplanes, delta wing, single fin, canopy and rear engine area. Muted grey panels, canopy glazing, markings and stores gave the simple polygon model a specific aircraft identity. The wingman view (`F5`) showed a head-on silhouette and formation context. A distant rear view (`F9`) showed the twin exhausts and wing span against terrain. This model is visibly low polygon and dark in the chosen grey-weather mission, but its planform remains legible.
* **Camera language:** `F1` showed the pilot's forward cockpit; `F2` removed cockpit framing for a full-screen HUD; `F3` looked aft over the airframe; `F4` showed a view labelled movable external; `F5` showed the wingman externally; `F6` showed a fly-by view; `F8` showed a distant missile-launch view; `F9` a distant browse view; `F10` the clean HUD; `F11` padlocked the wingman. `F7` did not visibly change the fly-by image during this run. In the padlock view, the wing and canopy edge remained visible while the camera tracked another aircraft. These views answer different pilot questions rather than merely changing zoom.
* **Cockpit interior:** The pilot view had a thick canopy arch, a HUD combiner frame suspended over the landscape, and a dark instrument coaming. The HUD kept speed, G, radar height, heading, pitch ladder and target symbology in the forward line of sight. Looking down with numpad `2` exposed dense labelled button banks, two circular engine-style gauges, three lower display areas, and a large coloured moving map with coast/land, route line and red range rings. The panel is pixelated and mostly unlit, yet the instrument hierarchy makes it feel like an aircraft workstation. The central upper screen appeared black in this mission; the lower moving map was active.
* **World and atmosphere:** Low-altitude flight made rounded hills, valleys and a continuous horizon visibly move beneath the aircraft. Broad, repeating rectangular terrain patches and coarse surface texture were obvious at this height. The grey sky was flat and the dark terrain hid details, so this is not a high-fidelity visual target. The terrain did, however, supply speed, height and collision cues in every forward and external view.
* **Live comparison, corrected:** The deployed Buccaneer sky is a flat painted backdrop. My earlier description of it as a richer cloud image confused texture detail with a built, spatial atmosphere. EF2000 also has a simple grey sky, but its terrain, aircraft, cockpit and target views form a coherent fly-through world. Buccaneer's default rear camera shows a small aircraft with a broad, simple silhouette, a flat distant ground plane, one floating orange gate and almost no nearby objects for scale. Its diagnostic text spans the top of the screen, while there is no comparable pilot cockpit, HUD combiner, moving map or purposeful view sequence in the observed controls. In the airborne start the sky fills nearly the entire frame while the readout says about 8 ft AGL; the view gives little visual support for that low altitude. The runway start restores ground contact, but the scene remains sparse. A better sky texture alone would not repair this spatial and gameplay mismatch.

## Third Quick Combat sortie: intercept, weapons and cockpit function

The emulator's audio was muted **before** selecting and launching Quick Combat mission 1. I flew the emergency intercept on Rookie. The selection screen displayed twelve numbered missions and described hostile bombers with escorts, but only mission 1 was flown in this pass. This sortie did not end in a confirmed kill or completed mission.

* **Live combat loop:** Starting around 1,520 ft and 209 indicated speed, the HUD gave a forward flight picture while radio text reported an incursion, wingman contact at about 47 NM, a request to engage, a spike warning and a defensive call. The threat bearing and distance changed during flight. This made the sky feel populated before any aircraft was visually close.
* **Target and weapon feedback:** A target box and target-specific range/flight information appeared on the HUD. `Enter` cycled the selected air-to-air weapon through long-range missile, AMRAAM, cannon and short-range missile indications; reticle and ammunition/count indications changed with it. A short cannon burst reduced the displayed count from `CAN 1760` to `CAN 1680`. Firing one short-range missile reduced `ASR 4` to `ASR 3`; `F8` switched to a missile view with launch and smoke-trail imagery. The shot was taken at about 47 NM, and neither a hit nor valid firing solution was established. Score remained zero. Pressing `t` preceded a target-specific display, but this run alone does not prove that key's exact targeting function.
* **Cockpit while paused:** In-game `p` displayed `PAUSED`. Looking down with numpad `2` exposed an active colour moving map with land/sea separation, route line, red rings and ownship mark, plus the other displays, button banks and engine-style gauges. The map and HUD were part of the same mission state, not decorative cockpit art.

### Manual cross-check: described systems, not all exercised here

The supplied original *EF 2000 Manual EN* describes Quick Combat as an immediate twelve-mission sequence with selectable difficulty (PDF p. 42). Its Simulator mode contains ground-school-style mission categories, briefing and arming flow (pp. 43–44). Campaign mode presents generated mission selection and strategic/tactical maps, with briefings, support assets, debriefs and a progressing war state (pp. 44–47). I did not play those modes in this pass.

The manual assigns distinct pilot jobs to cockpit views: forward HUD and IRST, clean HUD, head-down MFDs, radar, moving map/JTIDS and defensive aids (pp. 49–58). It describes radar threat prioritisation, target symbology, variable missile range bars and a shoot cue (pp. 66–68); `Enter` cycles air-to-air weapons (pp. 67, 72), matching the live selection. `F8` provides weapon views and `F7` target views (p. 57). My single missile launch proves feedback and camera switching, not the targeting or damage model.

### Implications for the Buccaneer build

1. Build the flyable world first: coherent terrain, horizon, objects, aircraft and cameras at consistent scale. Replace the flat sky backdrop as part of that spatial system, with lighting and weather that agree with the terrain.
2. Give one sortie a complete loop: concise briefing, launch, navigable objective, contact call, target identification, weapon constraints, hit/miss feedback, outcome and retry/debrief. A floating gate is insufficient evidence of a combat simulator.
3. Make each cockpit view answer a pilot question. Forward view needs flight and threat cues; the map needs route, ownship and contacts; weapons need selection, valid range, release and result cues. Keep source-of-truth mission and aircraft state shared across views.
4. Validate the prototype with a playable sortie before adding a broad campaign. The manual's larger system provides an architecture reference, while the first target should be one coherent Buccaneer naval-strike mission.

## Visual priorities suggested by this comparison

1. Establish a forward pilot view with a readable horizon, canopy/HUD frame and essential flight instruments; preserve the exterior camera for aircraft appreciation.
2. Make the original Buccaneer silhouette legible at normal gameplay distance and from front, side, top and rear views before spending on surface detail.
3. Add a small set of camera modes with defined uses: pilot, clean HUD, close exterior, and a wider observer view. Keep the aircraft and horizon framed consistently.
4. Give the low-level route distinct, collision-true scale cues: runway furniture, coastline, buildings or ships with believable relative dimensions. Improve terrain materials and lighting only after these forms read clearly.
5. Move developer timing/backend telemetry out of the primary play view; reserve screen space for navigation, energy, mission and failure feedback.

## Comparison with the current browser build

| Player need | EF2000 observation | Buccaneer Sim current state | Next bounded task |
| --- | --- | --- | --- |
| See pitch and bank while flying | Forward horizon and pitch ladder stay central. | Chase camera rotates with aircraft body; small textual pitch/bank fields are far from the aircraft. | Add a cockpit/forward flight view with a fixed horizon reference and readable pitch/bank/heading cues. |
| Read energy and consequence | Speed, G and altitude share the primary view. | Numbers exist, but no vertical speed, heading or control-demand indication. | Add IAS/AGL/vertical speed/heading and a compact control/throttle indication to a flight HUD. |
| Get into a flight and recover from failure | Short mission setup and explicit Game Over/retry. | R/T reset exists; the mission gate never ends in a success/failure debrief. | Build one small sortie with start, objective, failure and retry. |
| Judge handling | Strong bank response and visible terrain motion in cockpit. | Keyboard shaping and coefficients have deterministic checks, but no human flight card or sourced airframe model. | Run matched pulse/release/energy/takeoff cards in a forward view before further coefficient tuning. |
| Recognise the aircraft | Exterior views show a readable and specific planform even with few polygons. | The default rear view makes the aircraft small and its original silhouette hard to judge. | Validate Buccaneer identity in multiple gameplay-distance camera angles. |
| Read the world at low altitude | Hills and terrain patches move continuously below cockpit and fly-by cameras. | The runway and ground are sparse; the airborne view can show mostly sky at a displayed 8 ft AGL. | Add collision-true near-field landmarks and tune camera framing against them. |

## Boundary

This is an interface and player-loop comparison, not an instruction to reproduce EF2000's artwork, Eurofighter geometry, mission text, combat systems or measured performance. These short sorties cannot prove the original game's full control laws or validate the current prototype's handling.
