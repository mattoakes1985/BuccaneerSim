# Proposed Buccaneer flight, aircraft and world rebuild

* **Date:** 2026-12-05
* **Task:** PL1, planning only. No implementation is claimed by this document.
* **Product target:** A browser-based Buccaneer S.2 naval-strike simulator. EF2000 is a reference for immediacy, readable pilot feedback and mission flow, not an aerodynamic or air-to-air template. DCS/MSFS are quality ambitions, not current parity claims.

## Findings that change the plan

* `src/simulation.ts` is a deterministic 120 Hz six-degree-of-freedom prototype with provisional mass, thrust, lift and moment coefficients. It has pitch/roll/yaw, trim, throttle and basic ground contact, but no gear, flap, boundary-layer-control, airbrake, fuel/loadout or engine-failure states. Its current values have not been validated against Buccaneer flight data.
* `src/main.ts` maps `ArrowUp` to positive pitch (nose up), whereas the observed EF2000 keyboard convention used `Down` to pull up. `W`/`S` also change throttle and `Space` brakes; in EF2000 `W` is wheel brake and `Space` fires the selected weapon. The control contract is therefore inconsistent with the requested reference, even before tuning.
* The live aircraft is assembled from spheres, cylinders and planform prisms. Dimensions were adjusted toward the public length/span ratio, but the fuselage, wing, intakes, canopy and tail are not an authored S.2 shape.
* One 1.6 km terrain mesh with 96 divisions (about 16.7 m between vertices), a 3.6 km water plane and a 4 km painted sky dome cannot sustain a fast, long-range sortie. The current terrain query and mesh agree locally; that truth must survive streaming.
* [BAE Systems' Buccaneer history](https://www.baesystems.com/heritage/page/blackburn-buccaneer) gives the S.2 reference span of 13.41 m and length of 19.33 m, and identifies the area-ruled fuselage, tandem crew, rotating bomb bay, wing-root engines, large elliptical S.2 intakes, boundary-layer control and split tail airbrake. These are shape and system constraints, not sufficient aerodynamic coefficients.
* [Dumfries Aviation Museum](https://www.dumfriesaviationmuseum.com/the-collection/aircraft/blackburn-buccaneer-s2b/) describes the original requirement as low-level strike/attack from carriers and land bases. Strike navigation, target approach, release and egress should therefore lead the game loop; air combat can be a threat or later secondary capability.

## Gameplay priority correction, 2026-12-05

The navigation gate passed during hands-off flight and had no player decision or failure state. G1 replaces it with a short radar strike: the player reads impact guidance, releases one store, sees hit or miss, and retries. This establishes a real interaction, but it is still a training slice on a small map.

The next gameplay gate is a complete sortie with briefing, launch or air start, several navigation legs, a target run, one or more threats, egress, recovery and a debrief. Each phase needs a clear success/failure condition and a way to retry without reloading the page. The larger theatre and credible handling are dependencies for a long mission; do not hide their absence behind more HUD text or visual effects.

## 1. Flight physics and controls

### F0 — Establish a trustworthy handling reference

Create a source/assumption ledger for the chosen **Royal Navy S.2** baseline: dimensions, mass and load states, thrust/engine response, wing and control geometry, gear, flaps, boundary-layer control, airbrake and fuel. Mark every value as documented, inferred or provisional. Record an in-game test card from runway start through takeoff, level acceleration, bank/reversal, low-level turn, descent, approach and touchdown. EF2000 sessions set interface and responsiveness goals, not Buccaneer performance numbers. The current original FDM remains the baseline until a replacement passes the card.

### F1 — Repair the pilot control contract and feedback

Use `Down` = stick aft/nose up, `Up` = stick forward/nose down, left/right = bank, `+/-` = persistent throttle, `W` = wheel brake, and separate rudder and trim keys. Reserve `Space` for weapon release in strike missions. Show all bindings in a short in-game card and make remapping possible later. Provide smooth keyboard command growth/release, plus direct calibrated gamepad/HOTAS axes with deadzones and curves; neutral input centres surfaces, not attitude. If a novice recovery/level mode is added, it must be explicit and shown on the HUD. Add a forward pilot view with stable horizon, airspeed, AGL/barometric altitude, heading, vertical speed, G, trim, engine and configuration indications before judging feel.

### F2 — Model the strike aircraft's energy and configurations

Extend the source-led FDM with speed/altitude/load-dependent lift, drag and moments; asymmetric engine thrust/failure; fuel and external-store mass/drag; deployable gear, flaps, boundary-layer-control state and split-tail airbrake; stall/post-stall and ground handling. Keep the 120 Hz fixed-step state authoritative. Evaluate the existing JSBSim WebAssembly laboratory against the original model with the same manoeuvre card; adopt it only if the original Buccaneer configuration is sourced, performs better and remains deterministic/browser-budgeted. JSBSim's official [flight-control](https://jsbsim-team.github.io/jsbsim-reference-manual/user/concepts/flight-control-and-systems-modeling/) and [forces-and-moments](https://jsbsim-team.github.io/jsbsim-reference-manual/user/concepts/forces-and-moments/) documentation support this data-driven approach, but an engine alone supplies no aircraft fidelity.

**Flight gate:** The same takeoff, level-flight, bank, low-level route, approach and touchdown card is repeatable on keyboard and analogue controls. Inputs and surface deflections have the displayed signs; release does not secretly level the aircraft; airspeed/altitude/G react plausibly; configuration and load changes have visible consequences. A human pilot must fly and record the card before we call handling Buccaneer-like.

## 2. Proper Buccaneer aircraft and cockpit

### A0 — Lock the variant and reference board

Use Royal Navy S.2, wings spread, as the first hero aircraft. Compile orthographic top/side/front references and dated photographs of the same variant; cross-check against BAE's dimensions and museum aircraft. The [US Army three-view hosted on Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Hawker_Siddeley_Buccaneer_3-view_line_drawing.png) is a useful low-resolution proportion check, not sufficient fabrication truth. Check the file's licence and variant before any redistribution. Seek a higher-resolution general-arrangement drawing through the [RAF Museum archives](https://www.rafmuseum.org/documents/Research/Research-Enquiries/Guide-to-aircraft-industry-records-Version-4.pdf) or a licensed drawing source. Record rights for every texture, marking and source image; make the mesh original.

### A1 — Author a real exterior asset

Create a Blender-authored glTF model in actual metres: contoured area-ruled fuselage, correct fixed swept/folding wing planform, deep elliptical intakes, twin exhausts, tandem canopy and crew positions, nose/radome, high tailplane, single fin, rotating bomb-bay seam/door, split-tail airbrake, gear and pylons. Check silhouette overlays in top, side, front and rear views before surface detail. Then add physically based materials, panel/normal detail, original markings and animated control/configuration surfaces. Use high/medium/far LODs so the close model does not dominate flight performance. The aircraft must remain recognisable at normal chase-camera distance and in a fly-by, as EF2000's low-poly aircraft does.

### A2 — Build the pilot/observer workspace

Model a legible pilot cockpit and forward HUD first, then navigation/strike displays with actual mission data (route, ownship, target, release state). Provide pilot, HUD-only, chase, close inspection and weapon/target views with specific uses. The observer station and deeper systems follow after the pilot can fly a full sortie. Instrument layout should be researched from S.2 references rather than copied from EF2000's Eurofighter cockpit.

**Aircraft gate:** Reference-overlay proportions agree in four views; S.2 recognition is immediate from normal gameplay camera positions; gear/airbrake/wing/control animations agree with the flight state; cockpit displays convey real flight and mission state. Record browser screenshots and frame-time/memory costs for each LOD.

## 3. Long-range terrain and graphics

### W0 — Define theatre and coordinate truth

First build a coastal strike theatre with **at least a 300 km playable sortie path** and a **roughly 600 × 600 km streamed theatre**. At 450 kt, 20 minutes covers about 150 nautical miles (278 km), so the current 1.6 km mesh lasts only seconds. Use stable double-precision mission/world coordinates and camera-relative local rendering/floating origin. A shared terrain height source must feed collision, radar altitude, route/target placement and render tiles; LOD may simplify visuals but cannot move the real ground or target.

### W1 — Stream a coherent world

Use a bounded tile cache and hierarchical LOD: fine terrain and objects close to the aircraft, coarser terrain to the horizon, deterministic coastline/sea, asynchronous prefetch along velocity and route, and no visible tile gaps. Select an authored or licensed elevation/land-cover dataset for the theatre; do not assume that a terrain service grants redistributable offline assets. [Cesium's terrain pipeline](https://cesium.com/platform/cesium-ion/3d-tiling-pipeline/terrain/) is evidence for the tiled/LOD approach, not a requirement to switch render engines or buy Cesium data.

### W2 — Replace painted atmosphere and improve scale

Replace the image sky dome with a spatially coherent sky/lighting model, sun and aerial perspective, weather layers and clouds at real scene distances. Add sea shading tied to sky/light, terrain materials with appropriate texture scale, shadow budgets, and carefully chosen roads, airfields, buildings, ships and coastal landmarks. Near-field objects must give speed and altitude cues during a low-level run. Preserve WebGPU/WebGL2 parity with quality tiers. Avoid spending the frame budget on bloom while the world is sparse.

**World gate:** Fly the 300 km route without reaching terrain edges, obvious repeated tiles, precision jitter, missing collision or sky/sea horizon discontinuities. Compare fixed camera shots at runway, 500 ft AGL coast, open sea, target and recovery. Target 60 fps on a declared reference desktop GPU after warm-up, with a playable fallback tier; record median and 1% frame times, GPU memory, tile load delays and worst streaming stutter. The full route, not an empty scene, is the benchmark.

## Integration order and first playable result

| Milestone | Depends on | Reviewable player result |
| --- | --- | --- |
| 1. Pilot-view and control correction | Current FDM | A human can take off and judge pitch/roll/energy with correct keys. |
| 2. S.2 reference board and silhouette blockout | Source ledger | Model recognisable in four orthographic views and chase camera. |
| 3. Streaming world prototype | Shared coordinate/height contract | A fast 300 km flight stays in a coherent theatre. |
| 4. Configuration-aware FDM and detailed model | Milestones 1–3 | Gear, airbrake, fuel/load and control surfaces affect both handling and visuals. |
| 5. One naval-strike sortie | All above | Briefing → launch → low-level navigation → target/release → egress/recovery → debrief/retry. |
| 6. Visual polish and larger mission set | Proven sortie and frame budget | Atmosphere, materials, landmarks and mission variety improve without breaking the core loop. |

Each milestone ends in a browser flight, captured evidence, a measured performance result where relevant, and a Git commit before the next milestone. The first strike sortie uses a coastal or maritime target and air defence as a threat; it does not require a fighter-style dogfight or campaign system to be worthwhile.

## Critical exclusions and uncertainties

This plan does not promise DCS-grade systems or MSFS-scale real-world coverage in one pass. The S.2's actual aerodynamic derivatives and flight-test data may be difficult to obtain; until sourced and validated, label the model as an informed simulation. The three-view found so far is small and its Commons page claims US public-domain status while showing an old usage-restriction note; use it for study and verify rights before bundling it. The first theatre can be fictional but physically and visually coherent; real geography needs dataset, licence and hosting decisions. Do not treat EF2000 key feel as measured Buccaneer performance.
