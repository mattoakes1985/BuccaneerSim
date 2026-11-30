# Module: Flight Simulation

This optional module adds flight-simulation acceptance criteria to the core harness. It does not require real-world aircraft reproduction, a particular physics engine, a clickable cockpit, global scenery, classified systems or a specific level of avionics fidelity.

## Player promise

The player can understand and control an aircraft, make meaningful navigational/tactical decisions, and see coherent consequences from a sortie or flight.

## Primary verbs and decisions

* Control pitch, roll, yaw and power; manage energy and configuration.
* Read attitude, navigation, aircraft state and threats from the chosen cockpit/HUD/UI layer.
* Choose route, altitude, speed, loadout or engagement approach.
* Complete the flight outcome: recovery, landing/debrief or a consciously designed equivalent.

## Truth scenarios

| ID | Repeatable start | Player question | Evidence | Stop condition |
| --- | --- | --- | --- | --- |
| `FS-01-handling` | Aircraft airborne over a simple horizon with debug telemetry. | Does control response, energy behaviour and camera make the aircraft understandable and satisfying? | L2, L3, L5 | Do not add terrain, weapons or detailed art. |
| `FS-02-navigation` | Base → landmark → recovery route in fixed time/weather. | Can the player navigate visually/instrumentally and read altitude, heading and terrain? | L2, L3, L4, L5 | Do not expand the theatre. |
| `FS-03-engagement` | One target, one threat, one weapon/sensor decision. | Can the player explain target detection, attack result and threat response? | L2, L3, L5 | Do not create a generic weapon catalogue. |
| `FS-04-sortie` | Briefing/loadout → flight → result/debrief. | Do choices made before and during flight lead to understandable consequences? | L2, L3, L5 | Do not build a full campaign. |

## Evidence rubric

* **Handling:** fixed-step simulation; telemetry identifies speed, altitude, attitude, G/load, configuration and control response; controls feel correct to a human test pilot for the intended fidelity level.
* **Legibility:** horizon, terrain, targets, threats and aircraft state are distinguishable at the intended gameplay distance/lighting—not merely in close-up editor views.
* **Mission clarity:** briefing states objective and recovery; debrief explains success/failure rather than only reporting a score.
* **Performance:** test a fixed route at combat altitude, not an empty sky or static hangar.

## State invariants

* Simulation state is authoritative; rendering, cockpit UI and debug views observe it.
* Fixed simulation time and variable render time do not create materially different aircraft behaviour.
* Visual LOD must not change collision, weapon or mission truth.
* The campaign/theatre may aggregate distant entities, but must preserve player-visible consequence when entities change simulation level.

## Performance and technical risks

* Terrain/view-distance cost, asset streaming, draw-call growth and cloud/shadow cost.
* Target spotting and navigational readability can fail even if the scene is visually attractive.
* Input/camera defects are often misdiagnosed as flight-model defects; record telemetry and the exact input sequence before retuning physics.

## Suggested phase refinements

1. Flight box: controls, camera, telemetry and recovery on simple terrain.
2. Readable theatre strip: base, landmarks, visibility and performance route.
3. One aircraft visual asset: silhouette/material/LOD validation at gameplay ranges.
4. One tactical problem: target, threat and weapon/sensor decision.
5. One complete sortie: briefing through consequence.

## Explicit non-requirements

* Exact recreation of a real or classified aircraft.
* A whole-earth map, every weather phenomenon, multiplayer, VR, a full dynamic war, or comprehensive cockpit switchology before the core sortie works.
* A “realistic” label unsupported by a declared fidelity contract and playtest evidence.

## Reference notes and source quality

Use primary manuals, official museum/service histories, technical documentation and first-party product guidance where possible. Historic flight-sim manuals are valuable for loops and interface decisions, not for copying text, artwork, geometry or branding. Any simplification should be deliberate, consistent and observable.

