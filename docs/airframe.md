# Buccaneer exterior

Press **X** in chase view to see the tail cone split. Tap **F** twice and hold a short roll input to see the ailerons move around their drooped setting. Cycle **C** to profile or front view and press **G** in flight. Press it again halfway through travel to reverse the gear. **T** places the aircraft on the runway with the gear locked down. The roll keys now steer the nosewheel.

## Airbrake comparison

| Project reference | Simulator, open brake |
| --- | --- |
| ![Split tail reference](../.ai-game/references/airbrake-reference.png) | ![Open airbrake and moving links](../.ai-game/evidence/AR1-brake.jpg) |

The simulator view uses a closer inspection camera. The inner panels, simulated recesses and telescoping jack are illustrative. Compare the spread, two rows of holes, and orientation relative to the fin. The heat haze uses a projected mask around the moving panels.

## Rebuilding

Run `python3 scripts/build-buccaneer.py` from the project with NumPy and SciPy installed. This rebuilds `public/models/buccaneer-rigged.glb` from the original `assets/buccaneer-manilov.glb`. The checked-in build needs no Python at runtime. The source indices, cuts, mesh component labels and pivots are specific to this asset. Preserve the node names used by `src/airframe.ts` and the [model credits](../public/models/CREDITS.md).

The converter works in right/up/forward metres with an aligned centreline. The mount restores the placement used for the shadow and exhaust. Each moving group has its own local origin. The default GLB pose is parked. Only the player hierarchy is bound after cloning. Absolute joint angles come from the fixed-step simulation, including trim, interpolated detents and actual gear and brake travel. The wheel distances, compression and nose steering are observations of the existing ground reaction. They do not change forces.

## Sources and limits

- The [S.2 aircrew manual, chapter 8](https://scottbouch.com/rtfm/uk/codified/ap-ad-dap/101/b/12/02/15a/al7/ap101b-1202-15a-p1.pdf#page=94) describes differential ailerons and upward tailplane flap. The [servicing manual, chapter 4A, tables 1 and 2](https://scottbouch.com/rtfm/uk/codified/ap-ad-dap/101/b/12/02/1a/cv2/al114/ap101b-1202-1a-cv2-s3-c4.pdf#page=23) gives the surface ranges and flap rigging. Normal aileron gearing is used. The simulator has no separate low-speed gear selector. Pitch demand is mapped to an asymmetric range relative to the mesh rest pose.
- [Chapter 5, paragraph 20](https://scottbouch.com/rtfm/uk/codified/ap-ad-dap/101/b/12/02/1a/cv2/al114/ap101b-1202-1a-cv2-s3-c5.pdf#page=10) describes main gear shortening. Paragraphs 28 and 46–47 describe the doors. Hinge placement, stroke and door curves are fitted to the mesh. Ground test timings differ from the current flight model. The existing five-second gear cycle, airbrake and flap rates are retained to keep visual motion in step with drag, lift and contact.
- `node --test src/airframe.test.ts` loads the actual GLB using Babylon's NullEngine. Numeric fit and continuity tolerances characterise this mesh. These checks do not validate every interior clearance or the aircraft's handling. Wheel spin tracks rolling contact without tyre slip or spin-down. The terrain shadow retains its fixed plan outline.

## Exterior views and crew

Cycle **C** past the cockpit to profile, plan and front. Hold a short roll and pull, then release. The cameras share the chase view's smoothed orientation, acceleration and load response. The profile view keeps the nose across the frame through a roll. The plan view stays overhead. Pause freezes the suspension and fan phase. A new flight clears the camera offsets.

| Original exterior | Updated exterior |
| --- | --- |
| Bare heads and static blades | Helmets, oxygen equipment and running fans |

![Canopy and intake comparison, original left and updated right](../.ai-game/evidence/EV1-exterior.jpg)

The comparison uses close inspection views in Chrome. The seated figures and static blades come from the same manilov.ap model. The new equipment and fan shading are illustrative. The parked fans keep individual blades in front of the shaded surface. The player moves that surface just ahead of the blades and rotates its soft streaks according to engine spool. The apparent rotation rate is tuned to avoid flicker and does not indicate shaft RPM.
