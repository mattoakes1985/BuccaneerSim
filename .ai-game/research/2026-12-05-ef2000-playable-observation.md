# EF2000 V2.0 playable reference observation

* **Date:** 2026-12-05
* **Reference:** [Retro Online EF2000 V2.0](https://retroonline.net/DOSX/EF2000%20V2.0), launched after the user confirmed ownership of a legal copy.
* **Route actually played:** Main menu → Quick Combat, first mission, live cockpit. The Simulator → Free Flight submenu was visible, but a free-flight session was not entered in this observation.
* **Purpose:** Observe control and feedback principles. This is not a source of Buccaneer flight coefficients or assets.

## Direct observations

* Quick Combat opened a mission-select screen with Rookie/Pro/Topgun difficulty, twelve numbered missions, a short objective and an immediate Accept route. Entering the flight produced a cockpit view quickly.
* The live HUD kept airspeed, G, altitude, a pitch ladder, heading/steering information, targeting symbology and a visible terrain horizon in the same forward view. The first cockpit frame showed about 206 indicated speed, 1.1 G and 1,530 ft; these are screenshots of one evolving mission, not a controlled performance baseline.
* A 0.5-second Up press visibly moved the pitch ladder and horizon. Without a simultaneous controlled baseline this observation cannot yield an exact pitch-response number.
* A 1-second Right press produced a very steep bank in the forward view. The aircraft was destroyed shortly afterward at low altitude. This demonstrates strong control response and clear consequence, but does **not** establish whether EF2000 has hidden flight assistance or how a matched altitude/speed comparison would behave.
* The crash led to a plain Game Over message and an immediate Quick Combat return route. The simulation never left the player wondering whether the attempt had ended.

## Comparison with the current browser build

| Player need | EF2000 observation | Buccaneer Sim current state | Next bounded task |
| --- | --- | --- | --- |
| See pitch and bank while flying | Forward horizon and pitch ladder stay central. | Chase camera rotates with aircraft body; small textual pitch/bank fields are far from the aircraft. | Add a cockpit/forward flight view with a fixed horizon reference and readable pitch/bank/heading cues. |
| Read energy and consequence | Speed, G and altitude share the primary view. | Numbers exist, but no vertical speed, heading or control-demand indication. | Add IAS/AGL/vertical speed/heading and a compact control/throttle indication to a flight HUD. |
| Get into a flight and recover from failure | Short mission setup and explicit Game Over/retry. | R/T reset exists; the mission gate never ends in a success/failure debrief. | Build one small sortie with start, objective, failure and retry. |
| Judge handling | Strong bank response and visible terrain motion in cockpit. | Keyboard shaping and coefficients have deterministic checks, but no human flight card or sourced airframe model. | Run matched pulse/release/energy/takeoff cards in a forward view before further coefficient tuning. |

## Boundary

This is an interface and player-loop comparison, not an instruction to reproduce EF2000's artwork, Eurofighter geometry, mission text, combat systems or measured performance. A single short combat run cannot prove the original game's full control laws or validate the current prototype's handling.
