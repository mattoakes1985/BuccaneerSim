# Visual skills walkthrough for Buccaneer Sim

28 December 2026 · Read-only review of the sim at base commit `64a7e54` using current source and saved evidence.

Use [visual direction](../../../ai-game-build-harness/skills/visual-direction/SKILL.md) to write the brief and [visual iteration](../../../ai-game-build-harness/skills/visual-iteration/SKILL.md) to run it. The [techniques reference](../../../ai-game-build-harness/skills/visual-direction/references/visual-techniques.md) explains how to choose and check an effect. The workflows also apply to the briefing and other screens without 3D content.

**Milestone pass condition.** Each of three Buccaneer Sim tasks has one falsifiable hypothesis, a runnable baseline, an observable acceptance check and a decision rule. Use saved evidence to decide whether there is enough reason to implement anything. A future implementation needs a fresh matched baseline and candidate on the same device. No candidate or new performance result was produced in this walkthrough.

## 1. Separate coastline, water horizon and distant terrain at low level

**Request.** Make low coastal flight atmospheric while helping the pilot judge where the water ends and distant land begins.

**Evidence and diagnosis.** The [historical Moray pilot view](../evidence/BL1-baseline-250_pilot_1.png) shows a readable horizon and runway at its captured pose. The [matched PERF3 Glens images](../evidence/PERF3-comparison.jpg) show distant ridges already receding in low mist, with nearby slopes retaining contrast. These are different conditions from the coastal task. Low contrast at another pose could come from atmospheric extinction or from sea and sky converging to similar colours. Poor height judgment could also come from weak near-water motion cues, which a haze adjustment cannot supply.

**Brief.** First reproduce a specific loss of separation on a Moray benchmark. Compare Clear and Low mist to localize the cause, holding camera and sea state constant. If mist alone obscures a useful boundary, test a single adjustment to distance-dependent extinction or low mist in the existing [aerial perspective calculation](../../src/atmosphere.ts#L263). Keep the first candidate inside the existing surface pass. The pass already shades the scenery with the terrain and leaves the cockpit and HUD clear. Its shading can alter distant contrast, while changing water surface cues would be a different experiment.

**Baseline.** Run `/?region=moray&bench=250&view=pilot&sea=breeze&weather=clear` and `/?region=moray&bench=250&view=pilot&sea=breeze&weather=mist`. Moray’s benchmark starts at 250 ft above sea level. It is not a command to hold constant terrain clearance. Confirm the water horizon and near shore are actually visible in the captured segment. If necessary, use the benchmark’s existing east, north and heading overrides to find a suitable segment and record the entire URL. Hold an explicit sea state, viewport, pixel ratio, backend, and branch constant for the before/after pair. Capture at nominal simulation times 5, 15 and 28 s plus a moving segment, using `window.__bench.simSeconds` and recording the actual times. Use the corresponding chase view as a secondary check if cockpit framing obscures a cue.

**Acceptance and decision.** In the matched pilot frames, nearby shore remains distinct, distant terrain falls away gradually, and the sea–sky boundary remains traceable where it should be visible in that weather. The moving view should show no new shimmer, abrupt bands or mismatched transitions between sea, terrain and scenery. Compare warmed median and upper-tail frame times and long-frame counts on the same renderer, machine and settings. Keep if the demonstrated failure improves without losing cues or introducing a repeatable cost beyond the project’s agreed budget. Tune if one weather state regresses. Drop the haze candidate if the failure persists in clear air and traces to sea shading or near-field cues.

**Walkthrough result.** Keep the current atmosphere as the reference. The archived shots establish that aerial perspective already contributes useful depth. They leave the proposed Moray failure unverified. The first task is to find and capture a coastal segment where the cue actually fails.

## 2. Distinguish cockpit paint, exposed hardware, rubber and glass

**Request.** Give the cockpit convincing depth and material response from the pilot’s seat while preserving instrument and sight readability.

**Evidence and diagnosis.** In the [historical front view](../evidence/BL1-baseline-250_pilot_1.png), the curved bow already catches a bright edge while large dark areas of the panel read more uniformly. A still cannot separate a moving specular highlight from a feature baked into the colour texture. The [current cockpit implementation](../../src/cockpit.ts#L564) has its own sun, sky fill and shadows. The FlightGear import already uses PBR materials, dulls painted materials during import and includes grime in the printed panel textures. Compare with the [panel panorama](../references/cockpit-ref-panel-panorama.png) and [shroud view](../references/cockpit-ref-shroud-side.png) for shape and relative finish. Treat strong flash highlights in reference photos cautiously.

**Brief.** Record the coaming, a painted panel area, identifiable bare hardware, a seal and the sight glass during a repeatable pilot look sweep. Use the existing mouse look with head tracking left off and return to centre between trials. If a highlight moves correctly but multiple adjacent surfaces respond too similarly, choose one specifically identified material pair for a roughness or reflectance adjustment. If the mark stays locked to a texture under a viewpoint and lighting change, inspect source colour first. If the defect is in the silhouette or the shroud’s shape, inspect the asset in a neutral view. The existing PBR path can address response. Geometry and baked colour have their own causes.

**Baseline.** Use the same pilot benchmark start, weather, exposure and viewport on both builds. Capture centred, left and right pilot frames at comparable simulation poses, plus a short duplicate sweep. An identical drag alone can still produce different poses if frames advance differently. Record actual capture times and confirm the view alignment. Repeat under a second fixed lighting/heading condition if the first does not reveal material response. Keep dial faces and sight symbology in frame.

**Acceptance and decision.** Paint reads as a broader, muted highlight, exposed hardware responds more sharply where visible, rubber remains subdued, and the sight glass still allows the pilot to read symbology against the world. Fine gauges and the instrument markings remain at least as legible in the matched light and shadow. Keep a targeted change if the effect moves plausibly with the view and the pilot can still read the panel. Tune if the highlight blooms into a dial or closure line. Drop the shader treatment if the problem follows baked texture or geometry. Compare the accepted candidate with the actual cockpit reference and request the user’s visual verdict before calling the quality bar met.

**Walkthrough result.** A targeted material audit is justified by the difference between areas in the saved view and the mixed asset construction. The existing screenshot does not establish a need for a global roughness or lighting adjustment. The motion and lighting comparison remains open.

## 3. Make free flight easy to choose in the briefing

**Request.** Help a first-time pilot get airborne in the selected region with Free flight and their chosen weather.

**Evidence and diagnosis.** The [saved Glens briefing](../evidence/SV2-glens-briefing.jpg) demonstrates a wide layout with a prominent launch action, an Airborne selection and clear option groups. It captures a configured strike, so the target and loadout controls are relevant to that state. It does not tell us how the controls reflow or whether a Free flight selection leaves inappropriate visual emphasis. The [briefing implementation](../../src/areaSelect.ts) and [plan handling](../../src/missions.ts) are the normal entry points for checking both questions.

**Brief.** Compare the Airborne → Free flight → Fly path at the ordinary desktop width and at a narrow landscape/mobile viewport. Include one run with keyboard-only input. If the narrow view makes the launch action hard to find after a selection, change only the spacing, grouping or order responsible. If the issue is a stale selection or a wrongly configured flight, correct the state flow as its own task. Reuse the existing region, objective and launch controls.

**Baseline.** Start at `/` with clean or documented saved settings. In both regions, open the brief, choose Airborne and Free flight, set a known weather value and launch. Compare the default and configured brief, a narrow layout with enlarged text, and the transition to the simulation. Capture the selected values before launch, the first usable frame, and any focus loss or unexpected scroll. Run one existing strike configuration as a regression case for objective-specific controls.

**Acceptance and decision.** The current region and selection remain identifiable, focus is visible and traverses the controls in a usable order, long labels reflow without overlap, and the launch action stays discoverable. The sim opens in the selected region, Airborne, in Free flight, with the chosen weather. Keep a layout correction only if it solves a demonstrated issue without weakening the strike brief. Tune the grouping if a real control becomes harder to reach. Keep the existing desktop hierarchy if the comparison continues to show a clear path.

**Walkthrough result.** The wide saved view supports keeping the current desktop emphasis. Evidence for the narrow and keyboard paths is still needed before proposing a layout change.

## First evidence to collect

Start with the Moray pilot route because it exercises the project’s stated low-level readability goal and uses the existing benchmark. Use the cockpit sweep if the reported problem is specifically panel depth. Treat the briefing case as a separate user task with its own evidence. No archived screenshot establishes a new visual regression or a hardware performance change.
