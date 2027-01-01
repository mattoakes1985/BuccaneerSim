# Project State

## Product

* **One-sentence goal:** A browser-first naval strike flight simulator with fast-entry controls, a readable combat theatre, and cinematic high-fidelity rendering.
* **Current phase:** A2.3 original exterior geometry pass reviewed; faithful S.2 art target remains open.

## Active task

* **E12.2/E23.1 saved world (2026-12-29):** pass condition: a restored world matches the one left, continues like an unbroken flight, no damaged save stops a start, scene links leave it alone. Evidence: `src/morayWorld.test.ts` (14 saves through a whole intercept; every saved value spoiled six ways), plus a browser run covering reopen, restart, new world, scene link and damaged save. Provisional: stocks refill at 10,000 kg and 12 stores an hour; up to ten minutes pass if the start is blocked. Over 30 h every ship stays at sea, but coaster-east and trawler-b pass within 20 m at about 12.6 h. Follow-up: later Bear visits meet Ark Royal where she will be (`src/bearPatrol.ts`), at least 8.4 km from the terrain's coast over 12 seeds; the aim point is saved. Mac check in real Chrome passed at 3693bd1; it found radar announcing known contacts as new after carrying on, now fixed by saving what the player has been told.

* **Branch `claude/pwa-resize` (2026-12-06, not merged):** home-screen app landscape stretch fix (unverified on a real iPhone); seven moving ships on circular courses (`src/fleet.ts`, `src/vessels.ts`: coaster, frigate, tanker, two trawlers) with painted wakes, none crossing land (checked against terrain); bomb aiming leads the moving target; cockpit bow rebuilt smooth with a rubber seal (original arch facets removed in `scripts/build-cockpit.py`). Open: ships do not sink when hit; no ship wake effect on the sea shader; carrier, weapons, aircraft animation and missions to plan.

* **Phone controls (2026-12-06, merged at the user's request):** right-thumb flight stick, left throttle lever, gear, flap, airbrake, brake on ground, release, view and a menu; styled after Gremlin Hunter but laid out for flying. Tested only in emulated phone sizes; real-phone performance, feel and iOS behaviour unverified. No rudder on phone.
* **Future idea (user):** live flight and maritime traffic. Needs a server proxy and source terms checked.

* **Merged and live 2026-12-06 (38100d8, dep-dcabh2e8bjmc739i0dog):** ground handling (roll keys steer on the ground, brakes and friction limit), airfield dressing and VASI, pilot head movement, cockpit's own lighting and shadows, moving control column, windscreen pillars, framed sight on the cockpit centreline. User verdict pending. User also reported the cockpit looks 2D in places and blocky; the low-polygon, photo-textured source model limits what can be fixed.

* **Task ID:** FR4 cockpit and follow camera (requested 2026-12-06), merged to `main`.
* **Status:** Merged (5361eb3) and deployed 2026-12-06 (dep-dcaarvdg1s2s73e0a23g, live). Not yet judged.
* **Cockpit (merged to `main` and live 2026-12-06, 40b6387, dep-dcabba6k1f9s739dftdg):** FlightGear S.2B model, GPL-2.0, in `public/cockpit` (see its README), replacing the code-built one. Static: starboard console absent from the source, stick, throttle levers, many small gauges and all switches. Engine needles show spool, not real engine values. User verdict pending.
* **Camera:** `src/chaseCamera.ts` lags rotation and roll; drag to look, double click to centre.
* **Open:** frame rate and WebGPU unchecked on real hardware; no pilot-view check on a narrow window.
* **Earlier:** FR3 merged; user: "much better now". Stutter, frame rate and sea height cue not yet reported.

* **User 2026-12-06:** distant terrain "flickers intensely"; cockpit "needs proper work", too many squares. Flicker fix on `claude/flicker` (near plane 6 m, sea depth offset, 4x multisampling): not reproducible in software rendering, so unverified until the user flies it. Cockpit not passed. Flicker fix since merged and deployed (dep-dcab2sjrjlhs739ci1i0); user result pending. User chose the FlightGear cockpit.

## Visual roadmap Phase 0 (2026-12-07, branch `claude/roadmap-phase0`, unmerged)
* Plan and repo-vs-roadmap review: `.ai-game/plans/2026-12-07-visual-roadmap.md`. Benchmark flight harness `?bench=250|1000&view=pilot` added; baseline evidence `BL1-*`. Frame times are software-render only; user GPU baseline pending. Terrain ambition check: 50 m data cannot reach the 250 ft bar; awaiting user decisions on scope and LiDAR source.

## Glens region (2026-12-07, branch `claude/glens-region`, unmerged)
* `?region=glens`: 40 km block (BNG E 260-300, N 705-745) at 10 m, 2 km chunks, `public/terrain-glens/` (34 MB) built by `scripts/build-glens.py` from OS Terrain 50 (base), Scottish public-sector LiDAR Phase 1/2 DTM (11.3% of the block, replaces base; 300 m fade of the LiDAR-minus-base offset; mean abs difference 1.4 m) and OS OpenMap Local NN (lochs, woods). No buildings, roads or rail. `src/regions.ts` selects manifest, path, detail radius (3.6 km at 10 m), airfield, start and bench start. Benchmark flight: `?region=glens&bench=250`.
* Observed (software render): flight at 250 ft AGL down a glen with 180 m walls reads as a glen. Unmet: ground colour is flat rust-brown, no detail texture; mission HUD still shows the Moray strike target; region edge is open void. Awaiting user verdict. Cairngorms is the next region the user wants, space permitting.
* Hosting: 34 MB per 40 km block is repo-heavy; user wants to discuss object storage/compression.

## Mission-area chooser (2026-12-08, branch `claude/mission-area-select`, unmerged)
* Opening the game with no `region` or `bench` in the URL shows a chooser (Moray, Glens, Cairngorms greyed as planned); choosing reloads with `?region=<id>` and remembers the last pick. Keys 1 and 2 also choose. URLs that name a region, and `?bench=` harness URLs, skip it. Region labels live in `src/regions.ts`; new regions add one entry. Checked in software Chromium at desktop and phone widths; not yet tried by the user.

## Glens ground colour pass 1 (2026-12-08, branch `claude/glens-colour`, unmerged)
* `highlandColour` in `src/worldView.ts` replaces the rust-brown moor band in the glens region: pasture, December bracken, heather, grass and bog patches by wandering altitude bands and noise; crag and scree by slope; snow above about 780 m; mapped lochs and woods. Patches are illustrative noise, not surveyed land cover. Moray colouring unchanged.
* Unmet: no real land cover. Next step for fidelity is a Sentinel-2 summer image (Copernicus licence; not EOX cloudless, which is non-commercial); awaiting the user to fetch it (Codex prompt given). Also no fine detail texture and no streams or roads in this region.

## Quality bar status

Aircraft passed by the user. Flight, world and cockpit are unmet. Repeated passes on the previous methods are closed.

## Latest verified state

* **Date:** 2026-12-05
* **A2.3 exterior review:** `.ai-game/evidence/A2.3-2026-12-05-exterior-review.md` records WebGPU plan, profile, front and chase observations. The wing, canopy, nose and intakes improved; pod-like ducts and oversized rear taper remain. Warmed frame readouts were around 16.6–16.7 ms median and 19.0–20.6 ms 1% low; no browser console errors. Typecheck, 18 tests, build and diff check passed.
* **Supplied model audit:** `.ai-game/research/A2.3a-supplied-glb-reference.md` records a 19.35 × 13.68 unit aligned exterior envelope, three review silhouettes, CC BY 4.0 provenance and the limits of variant/material inspection. No source mesh is shipped.
* **Build/check command and result:** A2.2 passed `npm run typecheck`, `npm run test` (18/18), `npm run build` and `git diff --check` on 2026-12-05. Existing Vite large-chunk warning remains; no FDM force coefficient changed.
* **Visual/behavioural evidence:** `.ai-game/evidence/A2.2-2026-12-05-airframe-cockpit-review.md` — local WebGPU chase, pilot, profile, plan and front inspection; the CSS cockpit was removed and a 3D panel/canopy assembly observed; no console errors. Earlier reference ledger: `.ai-game/research/A0-s2-exterior-reference-board.md`.
* **Reference flight observation:** `.ai-game/research/2026-12-05-ef2000-playable-observation.md` — EF2000 Free Flight was flown from ground start to terrain impact; two later Quick Combat sorties reviewed cameras, cockpit, HUD and an intercept with weapon fire against the deployed Buccaneer scene. The deployed sky is a flat painted backdrop. This is a player/visual reference, not validation of Buccaneer dynamics or EF2000 combat results.
* **Proposed rebuild plan:** `.ai-game/plans/2026-12-05-buccaneer-rebuild-plan.md` — source-led flight/control work, an authored S.2 aircraft/cockpit, and a streamed 600 × 600 km theatre supporting a 300 km strike sortie. Planning only; no implementation or performance proof is claimed.
* **Performance evidence:** A2.2 local warmed WebGPU scene readout: `16.6 MS` median and `21.8 MS` 1% low. No full-route/streaming, LOD or WebGL2 budget result.
* **Known failure or limitation:** The exterior is still a simplified runtime mesh, with crude nacelle/fuselage blending and canopy glazing, no articulated surfaces, gear bays or LODs. The new 3D cockpit has live analogue needles but lacks the real pilot panel's instrument density, controls, labels and materials. The moving terrain is continuous but sparse and repeated; the sky remains a textured dome. The G1 target remains static with no full sortie. The live 11,500 kg FDM cannot represent the manual's 48,000 lb blown departure or 33,000 lb approach cases; it lacks selectable flap/BLC/gear/airbrake and fuel/load state and retains the excessive high-power climb. Human handling and full-route playtests remain undone. The requested MSFS/DCS visual and simulation bar remains unmet.

## Invariants

* Simulation state will be authoritative; rendering and HUD observe it.
* Licensed third-party assets and data are allowed with recorded licence and credit.
* Visual quality must scale from WebGPU to a WebGL2 fallback without changing simulation truth.
* Commit every verified milestone locally before starting the next task.

## Next candidate tasks

Follow the order in `plans/foundation-reset.md`. Earlier candidate tasks are superseded.

## Roadmap additions (2026-12-06)
* Airbrake animation: the Buccaneer's split tail-cone airbrake; reference in `.ai-game/references/airbrake-reference.png`.
* Ship damage when bombed (user, 2026-12-06): a hit ship currently just disappears; needs visible damage states (fire/smoke, list, sinking) before removal.
* Cockpit is the default view and the foreground of every mission: keep raising detail. Reference photos in `.ai-game/references/`. Instruments are being rebuilt as 3D dials (`src/dials.ts`); only the altimeter is done.

## Cockpit status (2026-12-06, paused by user)
* On main: shroud/panel arch, navy-grey grimy panels, posts-only HUD glass, varied casings. Branch `claude/cockpit-compare` (unmerged): tapered HUD pad + bowl, per-casing wear and fittings, gauge ears, per-panel grime.
* Quality bar (match museum photo density and wear) is UNMET after three same-method passes. AGENTS.md stalled-bar rule: next cockpit turn is K1 (keep / replace / descope). Recommended: replace with photo-derived textures/decals + hand-placed clutter, plus contact shadows/AO and a specular light rig.
* Measured (crude, different framing/lighting): edge density 0.13 vs 0.25-0.27 and luma contrast std 36 vs 68 against the photos.
* Next feature: head tracking (Codex is writing the plan). Cockpit assumes one fixed eye point (EYE in cockpit.ts); HUD glass is a fixed quad (SIGHT_GLASS).

## Head tracking (2026-12-06, branch `claude/head-tracking`, unmerged)
* Built from Codex's plan, reviewed against the code. Pure maths `src/headTracking.ts` (calibration by relative rotation, one-euro smoothing, deadzones, clamps, pivot compensation, face-loss hold/ease, fade-in on return) with 12 synthetic tests; camera/MediaPipe service `src/headTrackingService.ts`; panel + keys `src/headTrackingUi.ts` (H on/off, J re-centre, sensitivity slider saved, never auto-starts, hidden on touch devices); integrated in `updateFlightPresentation` as a third contribution beside mouse look and head springs (total clamped; translation added to the spring offsets then scaled once by COCKPIT_SCALE). Double click still resets mouse look only.
* Verified (software Chromium, fake camera): enable path, permission/camera start, WASM loads from our origin, error state, disable stops camera. Extreme synthetic pose renders without near-plane clipping (HT1-extreme-pose-synthetic.png).
* NOT verified: face model load (blocked in sandbox), real axis signs (derived on paper; fix in SIGNS in headTracking.ts), feel/gains, frame cost, Safari. Detection runs on the main thread, throttled and self-backing-off (plan wanted a worker; deferred until model loads on real hardware).
* Needs Matt's Mac + camera: see the list in the branch report.

## Cockpit grime/colour/top-row pass (2026-12-06, branch `claude/cockpit-grime2`, unmerged)
* K1 outcome: user said "implement the cockpit grime", taken as approval of the 'replace' direction. Reference photos are used for measurement and shape only: no pixels from them are shipped (the clearest one is a watermarked, copyrighted JetPhotos image; the museum panorama is too low-res). New `src/weather.ts` (5 tests): every light painted texture and the plate are normalised to one body colour (PAINT_BODY), dirt gathers in creases/screws/print, plus mottling and drip streaks.
* Colour: plate and most surrounds now render within one navy-grey family (sampled 42-72 plate, 64-71 normalised surrounds). Still lighter: the nav/compass surround (~87-102) and a warm-grey left stack (~105); not yet found why (animated/see-through materials get a tint, not a re-bake).
* Top row rebuilt after the museum photo: ASI (+ terrain-warning placard), sight, radar-altimeter block with green LOS dial under one heavy hooded housing with rivets, square crosshair box, PSI pair. Standby compass removed from the top row (no room, not in the photo).
* Dial glass glint is now a sun reflection computed from heading/pitch/roll and each dial's position, capped faint; it is no longer static.
* Unverified: all visuals are software-render only; user verdict pending. Plate is baked 1.75x brighter to offset barrel shadow (empirical).

## GL4 Glens satellite ground colour (2026-12-08, branch claude/glens-imagery, not merged)
- Pass condition: Glens ground shows real land cover (fields, forest blocks, moor, lochs) registered to terrain; typecheck/tests/render pass. User judges look.
- Source: Sentinel-2A L2A scene 30VVH 2021-08-25 (B02/B03/B04, 10 m). "Contains modified Copernicus Sentinel data 2021". Free, full and open licence. Not EOX cloudless (non-commercial).
- Built by scripts/build-glens-imagery.py: reproject to the Glens grid, tone-map, divide by synthetic hillshade (strength 0.8) to remove baked shading. Output public/terrain-glens/i_<cx>_<cz>.jpg (400 files, 200 px, south-up).
- Engine: regions.ts `imagery` flag; worldView.ts loadImagery/imageryCache; the tile replaces the procedural base in paintGround; the chunk waits for imagery before texturing.
- Observed: farm patchwork, forest blocks and lochs visible at 250 and 1000 ft. Unmet: residual bright sunlit slopes, 10 m/px is soft up close, far level (level 2) still procedural, no detail texture.
- 55 tests pass, typecheck clean. Software render only; no GPU frame times.

## GL5 Glens stability and lochs (2026-12-09, merged and live 2026-12-10 c077f3f; user: no freeze on iPhone in one flight)
- User report: Glens froze/stuttered then stopped on iPhone mid-flight; water unrealistic.
- Observed (software Chromium, 200 s flight, `?bench=1000&region=glens&seconds=N`): JS heap rose from ~85 MB to ~600 MB once ground chunks built. Sampling profile: ~80 MB held via `refreshBoundingInfo`. Causes addressed: redundant refreshBoundingInfo removed, typed arrays for mesh data, textured middle ring for Glens cut from 32 km to 14 km (`middleRadius` in regions.ts). After GC heap ~244 MB (was ~334 MB before refreshBoundingInfo removal). Still well above the 85 MB start; the rest is unidentified. Crash NOT confirmed fixed: no phone test, and I cannot reproduce a phone OOM here.
- Water: inland water (height > 0) gets flat reflective water planes (greedy rectangles, shared PBR material with sky reflection, calm waves), bed sunk 2.5 m (`LOCH_DEPTH`) under the plane. Collision still uses surface height. Applies to Moray inland water too.
- Bench additions: `&seconds=`, `&east=&north=&heading=`, resource counters in `window.__bench`.
- Unmet: beyond 14 km the Glens ground falls back to procedural colour (far ring has no imagery); woodland rescan every 350 m may hitch on phones; rivers/streams still painted flat, no moving water; loch waves very subtle.

## HC1 Height cues: aircraft shadow and ground grain (2026-12-10, branch claude/height-cues, not merged)
- User report: hard to judge height; no shadow or reflection; water blocky and still.
- `src/shadow.ts`: Buccaneer outline traced from the shipped model's triangles (`src/shadowShape.ts`, nose +z; first version had a guessed shape pointing backwards, caught by the user) projected along the sun onto the terrain per vertex (drapes over slopes and lies on loch surfaces), fades out by 900 m sun-ray distance. No shadow map, so cheap on phones.
- Ground grain: detail map now 512 px over 128 m with clumps from 16 m to 1 m and dark tufts (was 256 px, 96 m, two octaves); blend 0.6 (was 0.45).
- Observed (software render): with the sun forced straight down the shadow sits under the aircraft in shape and direction (HC1-shadow-overhead-sun-check.png); real-sun plan view at 30 ft correct. With the current sun (about 50 degrees up) the shadow sits nearly under the aircraft, so the chase view rarely shows it; banking or a lower sun would show it more. Unmet: user feel, phone frame time, grain repetition from height.
- Next (planned, second branch): water banks smoothed, flowing rivers and loch ripples, reflections.

## SR1 Winter sun and relief (2026-12-10, branch claude/sun-relief, not merged)
- User: nothing else casts a shadow and the sun is too high; wants more 3D.
- `src/sun.ts`: one sun for world, cockpit dials and shadows: 16 degrees up, azimuth 200 (Scottish December is about 10 degrees). Sun warmer and slightly stronger, sky fill 1.15 to 0.8 so lee slopes read dark.
- Hill shadows: `sunlight()` marches towards the sun over the height field at each chunk build (every other post on the detail level), kept in vertex colour (0.42 in full shadow). Cost is per chunk build, not per frame; phone build time unmeasured.
- Trees and buildings: thin-instanced dark ellipses stretched away from the sun, tilted along the slope.
- Aircraft shadow now fades by height above ground (350 m), not sun-ray distance.
- Observed (software render): Moray tree and building shadows read; Glens north-facing slopes darker. Unmet: user look and phone hitching on chunk builds; lochs in hill shadow are not darkened.
- Next (user asked): water.

## WT1 Water (2026-12-10, branch claude/water, not merged)
- User: water blocky up close, no reflection or movement, hard to judge height.
- Inland water rebuilt (`buildLoch`): one smooth surface over water posts, padded one post into the banks so the terrain cuts a smooth shoreline; river heights blended between neighbours so rivers slope instead of stepping; reads neighbouring chunk posts so seams match.
- Two materials: lochs (wind ripples, stronger than before) and rivers (rougher, paler, running in one fixed direction for all rivers: not true to each channel). Water in hill shadow darker via vertex colour.
- Reflection: a planar mirror (512 px, 256 on touch) of the sky and the aircraft only, plane at the surface under the aircraft. Hills not reflected (would draw the terrain twice). Verified the aircraft renders into the mirror (pixel probe); in chase view the reflection sits at the bottom edge of the screen when very low.
- Observed (software render): rivers wind smoothly at 1,100 ft; clouds reflect in lochs. Unmet: phone cost of the mirror pass; river flow direction; sea unchanged.

## MI1 Moray satellite imagery (2026-12-10, branch `codex/moray-satellite-imagery`)

- Moray uses the Glens ground-colour pipeline and its same photo-base, mapped overlay and airfield paint order. A 10 m EPSG:27700 warp covers the 160 × 160 km terrain grid. The build removes classified clouds and shadows, matches colours in clear overlaps, feathers across scene boundaries, and removes the source sun shading using the terrain. The 10 m land grid is 99.719% clear after cloud buffering. The remaining 0.281% uses nearby clear colour.
- Output is 215 loader-addressable JPEGs at 1024 px per 10 km chunk, quality 82. Imagery adds 29,196,257 bytes (29.20 MB), below the 60 MB target. Moray uses 1024 px near canvases and the existing 512 px middle canvases. It skips procedural fields when a photo is present and evicts decoded imagery beyond the textured ring plus one chunk.
- Earth Search Sentinel-2 L2A granules, grouped by date:
  - 2019-08-26 · `S2A_30VVJ_20190826_1_L2A`, `S2A_30VVK_20190826_1_L2A`, `S2A_30VWJ_20190826_1_L2A`, `S2A_30VUJ_20190826_1_L2A`, `S2A_30VUK_20190826_1_L2A`
  - 2025-08-17 · `S2C_30VUJ_20250817_0_L2A`, `S2C_30VVJ_20250817_0_L2A`, `S2C_30VUK_20250817_0_L2A`, `S2C_30VVK_20250817_0_L2A`
  - 2022-08-10 · `S2A_30VVJ_20220810_0_L2A`, `S2A_30VWJ_20220810_0_L2A`
- Contains modified Copernicus Sentinel data 2019, 2021, 2022 and 2025. Source products and COG URLs are in `scripts/moray-sentinel-scenes.json`. Raw data and warp caches stay outside the repo.
- Glens reproduction from the existing RGB array matched 393 of 400 JPEGs byte for byte. The seven decoded differences have a maximum channel difference of 4/255, and no tracked Glens tiles changed.
- Verification: `npm run typecheck`, `npm test` (59/59), `npm run build` and `git diff --check` passed. All 215 JPEGs opened and matched the terrain manifest. An isolated Vite cache eliminated the competing dev server's stale shader imports. The 1,000 ft feature run loaded 32 imagery tiles. Software WebGL2 screenshots compare the 250 ft and 1,000 ft benchmarks and show the marked runway over satellite ground on approach. See [250 ft comparison](evidence/MI1-moray-250ft-before-after.jpg), [1,000 ft comparison](evidence/MI1-moray-1000ft-before-after.jpg) and [runway approach](evidence/MI1-moray-airfield-250ft.jpg).
- The far ring still uses vertex colours. Real iPhone frame time and the user's visual verdict are pending.

## WE1 world edge (2026-12-10)
- Ground beyond the mapped data: outerTerrain.ts eases edge heights into generated ridged hills over ~5-9 km; sea stays sea. Coarse 1 km static ring mesh reaching 70 km past every edge; flight ground height uses the same function, so you can no longer fly under the map.
- Unmet: colour seam at the join on photo regions is visible but continuous; phone cost of the ring (32k-90k vertices, built once) unmeasured.

## FH1 handling (2026-12-10)
- Sourced: g limits +6.0/-3.1 below 0.88M up to 44,000 lb (Aircrew Manual figures quoted on PPRuNe); pilots: best 300-550 KCAS, poor below 300, pitch authority limited.
- Thrust ~ lever^1.8 (characterisation estimate): 400 kt now needs 61% lever (was 41%).
- Airborne start 420 kt (was 229).
- Power-induced climb reduced: trimmed tailplane holds ~70% of trimmed load as speed changes (unsourced, playability). Full-power step at 420 kt: 900 fpm after 15 s (was 2,980).
- Max G full pull (model): 3.6 @300, 4.6 @420, 5.6 @520 kt — within the sourced limit. OVER-G HUD warning added.
- Unmet/unknown: no sourced roll rate (model ~100 deg/s at 420 kt); user/son verdict pending.
## RD1 Moray roads (2026-12-17, branch `codex/roads-and-exhaust`)

- User reported missing roads after satellite imagery and excessive brightness before it. Pass condition against MI1 at the same positions: follow lanes across pale fields and primary roads through woods with less glare.
- Reused OS OpenMap Local NH/NJ (OGL, existing screen credit and `scripts/build-map.py`). The existing map was still drawn but a 7 m lane was under one 9.77 m texel. Dark verges and muted grey surfaces now use the former 4.88 m resolution on mapped tiles within 2 km, retained to 3 km to avoid repeated uploads. These are visual tuning values. Collision, imagery, controls and the unmapped Glens are unchanged.
- [WebGPU comparison](evidence/RD1-moray-roads.jpg) shows MI1 left, RD1 right. Top: 550 ft, east −3800, north −5770, heading 2.1 rad. Bottom: 1000 ft, east 2200, north −2930, heading 3.73 rad. Frozen benchmark starts. The field lane is visible and the woodland road is greyer. Typecheck, 59 tests, build and diff check passed. Extra near-tile memory and upload cost unmeasured on iPhone. User verdict pending.

## HZ1 Exterior engine heat haze (2026-12-17, branch `codex/roads-and-exhaust`)

- Pass condition against the same exterior view without haze: two patches of moving distortion originate at the exhaust rims, spread and fade aft, respond to engine spool, and leave the pilot view clear. Existing flight state and world clock drive the effect. No changes to controls, physics or the scene assets.
- Nozzle positions measured on the mounted manilov.ap Buccaneer (CC BY 4.0, see public/models/CREDITS.md). A Babylon.js post-process uses native WGSL and GLSL with a seeded noise texture. The trails are visual approximations. The profile view reduces the combined effect where projected trails overlap. Occlusion is estimated from viewing angle, so some of the tail can shimmer in profile.
- [Frozen Moray comparison](evidence/HZ1-exhaust.gif) at the RD1 1000 ft start, WebGPU. Left is RD1, right is HZ1. Aircraft fixed at cruise trim with 24 samples of world time over one second. A pixel comparison 0.125 s apart showed movement behind both engines. In Chrome WebGPU and WebGL2 the camera attached one pass in chase, side and plan views and zero in pilot and front views. Checked idle and full spool on WebGL2. Glens live pause held world time at 5.7193 s until resumed. The existing follow camera can still settle during pause.
- Typecheck, 59 tests, build and diff check passed. Vite large bundle warning persists. iPhone performance and user verdict pending.

## RD2 Woodland road clearance (2026-12-17, branch `codex/roads-and-exhaust`)

- User verdict on RD1/HZ1 was "looks good" with trees in roads as the remaining issue. Pass condition against those views is to clear mapped tarmac while keeping adjacent woodland.
- Tree placement used only 50 m woodland posts. It now checks each scaled crown against nearby OS OpenMap Local road segments before creating a tree or shadow. The renderer and exclusion check share the binary path reader and road widths. A 100 m spatial index is reused while the same tiles cover the tree radius. Adjacent tiles are included at boundaries. No change to road paint, flight or Glens placement.
- [Before and after](evidence/RD2-woodland.jpg) at 370 ft, east −3690, north −6280, heading 1.9 rad. WebGPU, before left. Independent checks of rendered tree matrices against the road polylines at the RD1 starts found 70 and 105 centres on tarmac before, zero after. Including crown overlaps, 120 and 185 trees were excluded, with all others retained. The 370 ft view also had zero overlaps after. Checked Chrome WebGPU and WebGL2, typecheck, 62 tests, build and diff check. These counts characterise sampled locations. Physical iPhone and user review pending.

## Controllers (gamepad branch)
Gamepad API: standard-layout pads (DualSense, Xbox) have a default profile; HOTAS and other devices are bound in the J panel and saved per device in localStorage. Untested on real hardware.

## AF1 Moray airfields (2026-12-20, codex/moray-airfields)

- Pass condition against diagrams and imagery is recognisable runway intersections, ramps and shelter groups, with continuous pavement and level starts at both stations. [Lossiemouth comparison](evidence/AF1-lossiemouth-compare.jpg) and [Kinloss comparison](evidence/AF1-kinloss-compare.jpg) show Sentinel-2 left and the sim right.
- [Sources, reconstruction choices and gaps](../docs/airfields.md). UK MIL AIP data and mapped axes replace single-strip gameplay. The two manifests drive rendering, ground contact, OS overlap removal and parking. No terrain, imagery or GLB changes. Use T on ?base=lossiemouth or ?base=kinloss. R still starts over the Firth.
- Observed WebGPU starts at 0 KIAS, 8 ft AGL with EGQS 045° 0.7 NM and EGQK 072° 0.6 NM. Typecheck, 82 tests, production build and offline regeneration passed. Existing Vite size warning persists.
- Frame characterisation on Chrome 159 WebGPU at 1280 × 720, default ?bench=250, 1–31 s. Main 0ca190d median/p99 16.6/104.0 ms (1462 samples), AF1 16.8/105.4 ms (1454 samples). One run each for the comparison. User visual verdict, phone testing and precise 1980s feature dates remain open.

## AR1 Articulated Buccaneer (2026-12-20, local)

- Pass condition against the S.2 manual and project brake reference is readable differential roll and droop, upward tail flaps, all-moving pitch, rudder, two opening petals and reversible gear with no visibility switch. The parked hierarchy must remain independent. [Side-by-side and source notes](../docs/airframe.md).
- Rebuilt the licensed exterior from the original in assets/. Only the 3,581,900-byte articulated GLB ships. The fixed-step model supplies continuous positions plus per-wheel contact telemetry. No changes to force equations or configuration rates. Heat haze now masks the moving brake petals.
- Verified the conversion reproduces the same bytes locally. Typecheck, all 88 tests and production build passed with the existing Vite size warning. Chrome on WebGPU and WebGL2 loaded the model and reached mid and full travel with G, F and X. Inspected close views with scripted poses and a separate inspection camera. Runway stance, cockpit switch, reset and stationary apron clones checked. User visual verdict and real phone performance pending. Linkages are approximate and clearance checks sample the mesh. The terrain shadow is static.

## EV1 Exterior views and crew (2026-12-20, codex/exterior-views)

- User accepted AR1 after deployment. EV1 compares the former fixed profile, plan and front views with the moving chase camera. Pass condition is visible lag and recovery through a roll and pull, shaded running fans and both crew wearing helmets and oxygen masks under the canopy.
- The existing chase state supplies angular lag, sway, surge and heave. Pause holds the camera springs and simulation time drives the fan streaks. Flight forces, terrain and controls are unchanged. The updated exterior uses the same licensed model, with original equipment and intake detail in the offline build. [Before and after](evidence/EV1-exterior.jpg) with inspection cameras. See [airframe notes](../docs/airframe.md).
- WebGPU and WebGL2 Chrome runs cycled views, applied roll and pitch, paused in each alternative view and reset to the runway. Camera and fan samples held during pause. The 3,631,168-byte GLB rebuilt identically. Typecheck, 95 tests, build and diff check passed with the existing Vite chunk warning. Motion gains, gear details and apparent fan speed are visual approximations. User verdict and phone testing are pending.

## AS1 Apron scale (2026-12-20, codex/apron-scale)

- User reported a toy-sized Nimrod in the Kinloss mobile orbit view. Pass condition against the screenshot is a visibly longer Nimrod at the same positions, with no change to real-scale model geometry or flight views. [Measurements, comparison and reproduction](../docs/airfields.md#parked-aircraft-and-perspective).
- The cloned Nimrod measured 38.60 m long against 19.33 m for the player. Reduced the perspective difference in slow side views near the stands and added shadows from all three visitor models. Flight state, mapped parking and controls are unchanged.
- Chrome, 1280 × 590 emulated touch. Kinloss verified on WebGPU and WebGL2, Lossiemouth on WebGPU. Taxi check returned to the 0.88 radian orbit lens by 35 kt. The extra shadow masks assume fixed lighting and level pavement. Real phone performance and user verdict pending.

## TC1 Phone stick and trim (2026-12-20, codex/iphone-stick)

- User reported the stick jumping onto Trim +. Pass condition is that holding either trim button adjusts trim with no movement of the stick base, including while the other thumb steers. The existing touch overlay and pointer capture support independent contacts. Simulation, control sensitivity, trim rate and rendering are unchanged.
- [Trim + held, before left and after right](evidence/TC1-stick.jpg). In Chrome touch emulation at 844 × 390 with simulated safe areas the original invisible zone took the press and trim stayed at 9%. The same 600 ms press now moved the readout to 16% with the ring stationary. Off-centre touch starts neutral. Drag past the edge for full travel, then lift or cancel to recentre.
- Checked steering with Trim − held and released independently, cancellation, and touches outside the ring. Tested button hit targets and both trim controls in nine further sizes including portrait and short landscape. Typecheck, 99 tests, production build and diff check passed. Existing bundle size warning persists. Physical iPhone and user verification pending. The reported nose-down tendency is a separate handling observation.

## CV1 Ark Royal deck practice (2026-12-20, codex/ark-royal)

- User chose a moving 1970s HMS Ark Royal-style carrier off Moray, enlarged by 20%. The pass condition is a stable deck start, clear bow launch, four working wires, a stopped aircraft carried by the turning ship and a flyable missed approach.
- The 120 Hz flight solver handles wheel motion relative to the shared deck polygon. The ship kit supplies hull and wake, original geometry and paint supply the angled deck and island, and the existing Moray terrain covers the route. The mission chooser and keyboard and phone overlays provide Deck, Final and Launch/Hook. [Controls, sources and assumptions](../docs/carrier.md).
- [Overhead comparison](evidence/CV1-compare.jpg) and [Chrome touch sequence](evidence/CV1-touch.jpg). Chrome WebGPU and WebGL2 launched, caught wire 3 with centred controls and reset to the shuttle. The arrested run ended around 27.16 s into the exercise. Simulated offsets of ±15 m caught wires and +19 m missed. A hook-up test climbed away with power and aft stick. Typecheck, 106 tests and production build passed. The existing bundle size warning remains.
- Training approximations include automatic rotation, fixed cable runout and a level deck. User judgement of appearance and handling, physical iPhone performance and deployment remain open.

## CV2 Ark Royal deck activity (2026-12-20, codex/ark-deck-crew)

- CV1 commit 2c20943 was manually deployed to Render (dep-dck11mom7kps73bo8hjg). Verified the public mission chooser and deck start in Chrome. CV2 is local.
- User asked for parked folded aircraft, a Sea King and an active crew. Pass condition is a busy deck with clear movement lanes and a launch signal visible from the cockpit. The 1970 overhead photo informed the parking clusters. The simulator's clock drives activity, the existing licensed models supply the airframes, the moving ship parents all placements, and Babylon thin instances batch articulated crew. No controls or flight physics changed.
- [1970 US Navy photo beside the simulator](evidence/CV2-compare.jpg) and [crew, Sea King, folded wings and approach](evidence/CV2-deck.jpg). Seven parked jets, one stowed Sea King, 43 animated crew, four tractors and five carts. Original figures and gestures are approximations. The helicopter is a recoloured HAR.3 stand-in. [Sources and build notes](../public/models/CREDITS.md).
- Chrome desktop WebGPU and 844 × 390 touch WebGL2 both showed the launch director raising his hands, walking crew, pause, launch, wire 3 arrest and reset. Tested parked mesh vertices and crew routes against the deck and cleared lanes. Typecheck, 109 tests and production build passed with the existing bundle-size warning. Physical phone performance and user review pending.
- The reported triangle southeast of Lossiemouth matches the former [RAF Milltown](https://www.abct.org.uk/airfields/milltown/) runways in the Moray satellite source tile i_10_9.jpg. Terrain preserved.

## CV3 · 2026-12-20 · parked wing geometry
- User approved CV2 with a follow-up on the fold. Merged ccb3348 and verified the matching model and ready state on Render dep-dck16frl550s73ak9hgg.
- Pass condition is a near-point silhouette with separate tips and a folded span within 5 cm of 6.07 m. The existing offline mesh split, shared GLB and projected shadows suffice without changes to simulation, world placement, controls or renderer.
- [Reference beside preview](../docs/carrier.md#parked-wing-fold). Moved hinges inboard, closed seams, corrected shadows. All seven parked jets clear both lanes. Chrome WebGPU screenshots, 109 tests, typecheck and production build passed with existing bundle warning. User verdict on revised fold pending.

## CV4 · 2026-12-20 · carrier HUD
- Pass condition is the existing strike cockpit flight display on carrier missions, with deck cues replacing weapons. The same flight and carrier states, glass, world-space projection and canvas work for both. Restored narrow desktop exterior readouts.
- Chrome WebGPU and touch WebGL2 both drew on the glass on deck, on final and after raising the hook, clearing on leaving pilot view. Typecheck, 110 tests and production build passed with existing bundle warning. Physical phone and user review pending.

| Earlier deck start | Revised final |
|---|---|
| ![No HUD](evidence/CV4-before.jpg) | ![HUD with range](evidence/CV4-final.jpg) |

## ST1 · 2026-12-20 · strike, navigator and sound
- User selected visible stores, single/ripple and count, spoken and captioned calls with mute, strike, home and carrier help. The browser voice was judged robotic. Replaced it with 42 offline British male calls, original headset processing and a separate procedural aircraft mix. See [controls](../docs/strike.md) and [provenance](../public/sound/README.md).
- Pass condition is a matching store count and visible release, relevant crew corrections without repeated chatter, persistent levels and different sound inside and out. The existing store geometry, fixed step, target, base and approach data support this. Babylon parents mounted stores to the airframe. Web Audio needs a gesture. Flight handling is unchanged.
- Desktop WebGPU and touch WebGL2 exercised four stores, single then ripple, impact, home, mute, captions and rearming. Chrome analyser confirmed quieter cockpit and silent pause at idle. The intercom check played and both sliders saved. 115 tests, typecheck and production build passed with existing bundle warning. User judgement of sound, synthetic voice character and physical iPhone behaviour pending.

| Load | Ripple |
|---|---|
| ![Loaded](evidence/ST1-load.jpg) | ![Released](evidence/ST1-ripple.jpg) |
| ![Approach](evidence/ST1-approach.jpg) | ![Mixer](evidence/ST1-mixer.jpg) |

## CV5 · 2026-12-20 · deck crew movement
- User found the CV2 limbs too static. Pass condition is visible opposing arm and leg movement and give-and-take gestures at cockpit and deck height. The simulation clock, ship frame, articulated meshes and batched transforms allow individual limbs to move without UI or handling changes.
- Eight runners, three walkers and five pairs in conversation among 47 figures. Side-by-side frames below. Chrome WebGPU and WebGL2 measured wrist, boot, knee and elbow movement of 55, 81, 32 and 41 cm relative to a runner's progress between the frames. Characterisation tests cover lane, equipment and runner clearance, pauses and alternating gestures. 117 tests and typecheck passed. Choreographed loops, no audible deck dialogue. User review pending.

| Start | Later |
|---|---|
| ![Runner](evidence/CV5-stride.jpg) | ![Other stride](evidence/CV5-push.jpg) |
| ![Gesture](evidence/CV5-point.jpg) | ![Response](evidence/CV5-answer.jpg) |

## ST2 · 2026-12-20 · intercom and twin-jet recordings
- User found the earlier voice too formal and the outside mix too close to white noise. Pass condition is a conversational Northern English voice and distinct twin turbine spool-up outside with a quieter, filtered cockpit. Replaced the voice bank and the synthesized engine source. Existing engine state, camera and Web Audio mixer provide the controls, no changes to world or flight behaviour.
- 50 offline takes including eight alternates. [Credits and reproduction steps](../public/sound/README.md). The jet source is a CC0 F-22 idle recording, not a Spey. Delivery is synthetic. User judgement and physical iPhone testing pending.
- Chrome captured 16 seconds of stereo playback including launch and final. Both source rates rose independently from about 0.74 to 1.33 at power. Measured quieter cockpit, silent pause, persisted slider values, working check and muted captions. 118 tests, typecheck and production build passed with existing bundle-size warning.

## NAV1 · 2026-12-20 · pilot instructions
- User chose a quick menu only, with vectors, more detailed guidance, status, repeat and silence. Pass condition is a spoken, captioned reply drawn from the same fix, without changing the route or covering the flight controls. Existing flight, airfield, ship and store state supply the answers. The same Northern English voice, Web Audio and touch overlay support the additional phrases and scheduled numbers. No microphone, flight model or rendering changes.
- [Commands](../docs/strike.md#asking-the-navigator). Q or NAV opens the menu. Quiet suppresses all unsolicited calls, mute preserves captions and repeat uses the last report. Guidance mode follows the flight leg. Timing and distance windows are game tuning. The user's verdict and physical iPhone test remain pending.
- Typecheck, 124 tests and production build passed with the existing bundle-size warning. Desktop WebGPU and touch WebGL2 exercised commands. Checked 844 × 390 with simulated safe areas and 667 × 320. Recorded and checked the Lossiemouth heading and distance, gear and hook response and guided final in Chrome.

| Earlier automatic calls | Menu | Bearing reply |
|---|---|---|
| ![Before](evidence/ST1-approach.jpg) | ![Instructions](evidence/NAV1-menu.jpg) | ![Requested position](evidence/NAV1-reply.jpg) |

## IOS1 · 2026-12-20 · flight controls and iPhone audio
- User reported silence on iPhone and asked to retire Air Start and Runway. Pass condition is that the mission tap starts engines and intercom, both return after an interruption, and neither old option is available through the controls. Land flights can retry the selected mission from Pause. Existing start URLs still work. Deck and Final remain on Ark Royal.
- The chooser sets the URL in the same document and unlocks Web Audio before loading the scenario. Direct links and suspended sessions offer Tap for Sound. The mixer requests [playback](https://developer.mozilla.org/en-US/docs/Web/API/AudioSession/type) where supported and handles [audio state changes](https://developer.mozilla.org/en-US/docs/Web/API/BaseAudioContext/state). Same licensed recordings and mixer levels as ST2.
- Typecheck, all 124 tests and production build passed with the existing bundle-size warning. Touch WebKit and Chrome at 844 × 390 exercised the carrier chooser and direct Moray link. The analyser observed output, silence in Pause, isolated voice from Check Intercom, and output after suspend and simulated app switching, with one context and no extra loops. Verified Deck, Final, Back and land restart. Built app checked in WebKit on Ark Royal and Chrome in Glens. Chrome multitouch trim and stick tests passed across nine viewport sizes.
- Physical iPhone speaker output and user verdict pending. Check the first deck call and engine idle with the ringer silenced, then switch apps and resume. Test Pause → Check Intercom and direct launch from a saved link.

| Previous menu | Updated menu |
|---|---|
| ![Old flight controls](evidence/IOS1-before.jpg) | ![Blow and trim](evidence/IOS1-menu.jpg) |

## MOR1 · 2026-12-20 · one Moray area
- User asked to separate starts from objectives and carry weapons, carrier physics and a navigator across Moray. The briefing pairs five starts with four objectives. Change the current leg using the objective button or N, ask for fixes via NAV or Q, and choose a fresh position from Pause → New Flight. Camera, aircraft and stores persist on a leg change. Carrier practice links remain valid.
- Terrain overview and existing map coordinates supply the briefing chart. The existing approach trim solver also seeds runway 05 final. The navigator uses the current objective and actual position for calls. Landing and strike are advisory and manually flown. Single target, no automatic rearm. The existing store fit is visual and has no mass or drag effect.
- Typecheck, 128 tests and production build passed with the existing bundle-size warning. Tests exercised all 20 choices, checked a hands-off touchdown on the shipped Lossiemouth terrain and checked that stores and hook work independently. Chrome touch went through all five starts. WebKit touch launched from Ark Royal, dropped one store, changed to Lossiemouth, obtained an Ark fix, then restarted on carrier final and caught wire 3. Physical phone and user verdict pending.

| Earlier deck controls | Choose a start and objective | Choose next leg | Carrier final |
|---|---|---|---|
| ![Old](evidence/IOS1-menu.jpg) | ![Briefing](evidence/MOR1-briefing.jpg) | ![Objective](evidence/MOR1-objectives.jpg) | ![Final](evidence/MOR1-final.jpg) |

## RAF1 · 2026-12-20 · Lossiemouth visitors
- From the user's Aircraft at Lossiemouth discussion, added one parked Hercules C.3 on the end stand and two Jaguar GR.1As. Two Buccaneers, one Shackleton and a rescue Sea King share the apron. The new visitors use existing distance-based loading and baked shadows. The simulation, world positions and interface need no per-aircraft changes. [Source, terms and adaptations](../public/models/CREDITS.md).
- Chrome inspection from above and at wheel level found all three new aircraft on the apron with visible space between wings. Static scenery with the original paint and duplicated Jaguar serial. No training-unit repaint. In a WebKit touch test of the production build, Lossiemouth final loaded both new models, deck aircraft and both audio files. The navigator reported Ark Royal from free flight, then ripple used all four stores after a change to Strike. Desktop and WebKit caught wire 3 on the preceding flight checks. Typecheck, 129 tests and build passed with the existing bundle-size warning. User and phone hardware review pending.

| Previous stands | New allocation | At wheel level |
|---|---|---|
| ![Before](evidence/RAF1-before.jpg) | ![After](evidence/RAF1-row.jpg) | ![Jaguar and Hercules](evidence/RAF1-close.jpg) |

### NAV2 · 2026-12-21 · codex/offshore-patrol

| Before | After | Evidence |
| --- | --- | --- |
| Short “two”, directional calls without numbers, one-shot requests | Longer “two”, spoken bearings and alternate clock positions, live follow-up questions | [Old then new intercom](evidence/NAV2-bearings.mp3) · [voice credit](../public/sound/README.md) |

132 tests, typecheck and build passed. WebKit touch at 844×390 returned a changing fix, course, ETA, relative clock and Ark fix. Pending pilot listening verdict and physical iPhone.

## SEA1 · 2026-12-21 · offshore patrols

The previous single target disappeared on impact. Three named ships now share a persistent damage model with the chart, navigator and renderer. Reused the existing procedural vessels and terrain. Original batched fire and smoke use the simulation clock. Speed reduction to 35%, two hits to disable, patrols and visual timing are game choices. Flight dynamics and the existing 55 m game hit radius are unchanged.

| Undamaged | First hit | Second hit |
| --- | --- | --- |
| ![Coaster](evidence/SEA1-clean.jpg) | ![Fire and reduced wake](evidence/SEA1-hit.jpg) | ![Listed and stopped](evidence/SEA1-out.jpg) |

[Briefing](evidence/SEA1-chart.jpg) · [Target conversation](evidence/SEA1-nav.jpg) · [Old and new 233° then new calls](evidence/NAV2-bearings.mp3)

Typecheck, 137 tests and build passed with the existing chunk warning. Sampled the three circuits against detail terrain. A close camera and controlled impacts in local browser testing showed Alpha taking damage while Charlie was selected. Restart cleared effects and replenished stores. WebKit touch on the production build at 844×390 confirmed ship selection, damage query, cycling, single release, audio scheduling and a live clock reply. Physical iPhone, pilot listening and visual verdict pending.

## LDG1 · 2026-12-21 · Lossiemouth runway guidance

The landing objective now guides a join onto runway 05, then calls corrections, range, threshold, flare, touchdown and rollout. Select NAV → Talk me down for extra calls. The existing runway geometry and neutral practice flight provide the reference. The 130 kt cue rounds the observed 131–132 kt practice speed. Join points, thresholds and call timing are game tuning. Flight physics, carrier guidance and scenery are unchanged. Rebuilt the licensed [Piper intercom](../public/sound/README.md) with the new dialogue. [Sample calls with gaps shortened](evidence/LDG1-calls.mp3)

| Previous final | Practice final | Cockpit warning |
| --- | --- | --- |
| ![Previous readout](evidence/LDG1-before.jpg) | ![Course, speed and path](evidence/LDG1-final.jpg) | ![Gear reminder](evidence/LDG1-gear.jpg) |

Neutral approach over the shipped terrain touched down on the runway after 48.5 simulation seconds. Tests cover both joins, left and right turns, high and low, speed, configuration and missed approach. Tested touch controls in WebKit at 844×390 including the cockpit gear warning and audio scheduling. Typecheck, 141 tests and build passed with the existing bundle size warning. Pilot verdict and physical iPhone review pending.

## LOAD1 · 2026-12-21 · selectable Moray loads

Local branch `codex/buccaneer-loadouts`. [Historical references and game choices](../docs/strike.md#choosing-a-load). Four bay positions plus zero, two or four visible wing stores reuse the existing models and release simulation. Eight is the default for the three-ship scenario. NAV prioritises undamaged ships then finds damaged ones until all are stopped or the stores run out. Regenerated [intercom](../public/sound/README.md) includes counts through eight. No new assets from the historical sources. Bay door animation, load-dependent handling and carrier limits are outside this simulation.

| Previously fixed at four | Selectable four, six or eight |
| --- | --- |
| ![Old briefing](evidence/LOAD1-before.jpg) | ![Load choices](evidence/LOAD1-briefing.jpg) |
| ![Four internal](evidence/LOAD1-bay.jpg) | ![Four internal and four wing](evidence/LOAD1-heavy.jpg) |

Typecheck, 149 tests and production build passed with the existing bundle-size warning. A simulated six-hit sequence left two stores and stopped all three ships. Inspected the WebKit briefing at 568×320 and 844×390. Touch test selected six, released to five, restarted with six, switched to four and eight, and emptied eight in ripple mode. Confirmed NAV captions, audio scheduling and visible wing stores. Physical iPhone and pilot review pending.

## BAY1 · 2026-12-21 · rotating store carrier

On `codex/buccaneer-loadouts`. The [S Mk.2B manual, introduction ¶2](https://scottbouch.com/rtfm/codified/ap/101/b/12/02/15a/al7/ap101b-1202-15a-p0.pdf#page=7) specifies that the door carries the stores through a half-turn. The closed reference is the previous uncut [manilov.ap model](../public/models/CREDITS.md), viewed with the same new camera and HUD. The new joint carries the original painted skin and four reverse-side mounts. No changes to parked aircraft poses or flight dynamics. The fittings, 1.5 s travel, automatic opening within 5 km and short hold after release are game choices. [Controls and limitations](../docs/strike.md#rotating-bomb-bay).

| Original skin | Closed | Turning | Open |
| --- | --- | --- | --- |
| ![Prior mesh](evidence/BAY1-before.jpg) | ![Shut](evidence/BAY1-closed.jpg) | ![Turning](evidence/BAY1-turn.jpg) | ![Open](evidence/BAY1-open.jpg) |

Typecheck, all 156 tests and production build passed with the existing bundle-size warning. Rig checks compare full travel, reset and all four exposed centres with their simulated release positions. Tested closed-door ripples with 4, 6 and 8 and cancellation on touchdown. Chrome preserved a pending single and all four stores on pause, then released one on resume. [WebKit touch at 844×390](evidence/BAY1-touch.jpg) exercised view selection, opening, single then ripple and automatic closure. Pilot assessment and a physical iPhone check remain open.

## ATM1 · 2026-12-26 · Low-level lighting trials

On `codex/low-level-lighting`. The [reel](https://www.instagram.com/reel/DhYORTdzDAp/) suggested techniques. The visual reference for this trial is the same flight on `69e45d7`. Look for clearer separation of distant ridges, ground detail that follows slopes, readable shaded paint and canopy highlights, and a visible carrier on final. Expect brief traces at both tips in a loaded turn and clear air at 1 g. User approved the visual trial for merge on 2026-12-26.

[Matched frames, original on the left and trial on the right](evidence/ATM1-comparison.jpg) show the low sun, a 2.64 g pull-up at 1.93 s and Ark Royal final. In the trial I could distinguish more ridges through the haze, see more paint detail on the shaded airframe and pick out the ship against the Firth. The shafts through cloud gaps are subtle. Reduced glare and water reflections after inspection.

Babylon materials use procedural grass, scrub and rock detail over the existing satellite imagery. A moving 2.1 km cloud layer drives shadows and sampled light shafts. A static sky cube lights the [manilov.ap Buccaneer](../public/models/CREDITS.md) (CC BY 4.0) and water. It omits local reflections. Cloud density provides a visual moisture estimate for the fixed-step exterior vapour ribbons. Both that estimate and the scattering coefficients are artistic approximations. Existing OS, Sentinel and aircraft assets retain their credits. No new third-party assets. Flight dynamics, controls and terrain geometry are unchanged. Deferred clipmaps until profiling identifies a terrain bottleneck.

Typecheck, all 160 tests and production build passed with the existing bundle-size warning. Inspected Chrome WebGPU at 1280×720 and production WebGL2 with simulated touch at 844×390 in the Glens and on carrier approach, including cockpit switching. In one sequential 250 ft benchmark over seconds 1 to 16, median / p95 / p99 frame times were 16.7 / 76.9 / 120.3 ms for the original (624 frames) and 16.6 / 79.7 / 124.6 ms for the trial (620 frames). This characterises one run. Both had occasional long frames. Physical iPhone review is still open.

## OC1 · 2026-12-26 · Moray sea states

On `codex/moray-sea-states`, based on `2b6ccb1`. Visual target from the [opening sea pass](https://www.instagram.com/reel/DhYcCN-NBst/) was moving relief and broken whitecaps at low level, with the ship and wake still legible on final. [Matched views](evidence/OC1-comparison.jpg) have main on the left and the trial on the right. Top row is rough water at 55 ft, then the low sun and Ark Royal final in the breezy default. I could see individual crests, less clipped sun glitter and the carrier wake. The briefing also has a calm preset. The user approved the look on 2026-12-26.

A single graded offshore mesh uses eight directional Gerstner waves. Wakes and the airborne shadow share this field. Detail fades with distance. Foam uses the existing procedural texture and the ship smoke renderer now shares its particle code with bow spray. Reused Babylon.js, existing credited aircraft and terrain, no new third-party assets or reel pixels. All three presets are illustrative. The water surface has no effect on the flight solver, ship dynamics or collision height. [Controls and limits](../docs/strike.md#sea-state).

Typecheck, 164 tests and build passed with the existing large bundle warning. Chrome WebGPU at 1280×720, `?region=moray&bench=55&east=-7000&north=16000&heading=0.26&seconds=16`, seconds 1–16. Median / p95 / p99 in ms were 17.0 / 67.7 / 115.3 on main (675 frames) and 16.8 / 67.7 / 115.9 in the trial (679 frames). Single runs for characterisation only. Both had occasional long frames. Recorded the same 55 ft pass past Alpha in each preset with the sim clock advanced in 1/30 s increments. Positions matched after four seconds. Checked WebGL2 sea, carrier and Glens. Production touch emulation confirmed rough approach, cockpit switching, calm restart and cancellation. Briefing checked at 568×320, 844×390, 390×844 and 1280×800. Physical iPhone still untested.

## CL1 · 2026-12-26 · Scottish cloud and mist trial

Local branch `codex/scottish-clouds` builds on the sea trial at `6e02d8e`. The reference is the [breakout above cloud](https://www.instagram.com/reel/DhYcCN-NBst/) around 9–11 seconds. The target was to lose the distance view in cloud, then see bright tops and sea through gaps. At low level the loch, nearby slopes and carrier approach should stay readable. [Matched views](evidence/CL1-comparison.jpg) show the sea trial on the left and this trial on the right. Rows show low mist in the Glens, then broken cloud at 3,900 ft and 6,800 ft over the firth. The user approved the trial for merge on 2026-12-26 and noted that most Buccaneer sorties stay below the cloud tops. Prioritise the view from low level in future comparisons.

Reused the sim clock, winter sun, existing noise tile, credited aircraft and terrain, Babylon.js 3D textures, material plugins and flight briefing. No new external assets or reel frames. A 192 × 192 × 32 volume stores density and sun transmission for both banks. Visible surfaces clip the rays. This keeps the cockpit clear and hides distant airfields and ships with the surrounding ground and water. Cloud shape repeats over 12.288 km and drifts without evolving. The reflection probe updates per preset. Some grain remains near cloud edges. [Weather choices](../docs/strike.md#sky-and-visibility) are visual and leave the flight model unchanged.

Typecheck, 167 tests and production build passed with the existing bundle-size warning. Matched Chrome WebGPU 1280 × 720 sea run at `?region=moray&bench=55&east=-7000&north=16000&heading=0.26&seconds=16`, seconds 1–16. Median / p95 / p99 in ms were 16.8 / 64.2 / 119.7 for the sea trial (681 frames) and 16.9 / 68.7 / 128.0 for Broken (674 frames). Single runs for characterisation. Long frames remain. The production Glens briefing launched into mist and restarted under clear skies. Production WebGL2 touch emulation covered mist on carrier final, switching to pilot view, clear restart and cancellation. Briefing checked at 568×320, 844×390, 390×844 and 1280×800. Physical iPhone untested.

The separate 10 s WebGPU review clip uses a scripted initial climb at 235 m/s from 3,740 ft and an orbiting inspection camera. The existing solver advanced in 1/30 s increments to 2,017 m above sea level. The capture setup is outside the shipped sim.

## PERF1 · 2026-12-26 · Low-level cloud rendering

On `codex/low-level-performance` from live `0f46202`. The user reported a frame-rate regression after the weather release. The earlier 55 ft benchmark excluded the full Moray mission, and capped Chrome runs masked the extra load. Goal for this trial is higher sustained throughput and shorter stalls while keeping the horizon, water, aircraft and cockpit legible. [Matched views](evidence/PERF1-comparison.jpg) put the live build on the left and the trial on the right. Rows show 400 ft over the firth, the Glens in mist, carrier final in the cockpit and cloud tops at 6,800 ft. The user approved the merge on 2026-12-26.

The existing Babylon.js dome now renders into a bilinearly filtered background each frame at five eighths of each screen dimension, bounded by 1080 × 640. Only the distant sky can look softer. Lighting, shadows, waves and cloud visibility on scenery remain in the original passes. The existing 3D volume, scene clock, assets, flight solver, mission logic, controls and HUD are unchanged. No new third-party assets.

Local production builds, Chrome WebGPU with the frame limit and GPU vsync disabled, 1920 × 1080 viewport at 2×, default Moray airborne mission in chase, broken cloud and breezy sea. Measured requestAnimationFrame intervals after the startup cover lifted at about ten seconds. Single 18 s runs for characterisation, without the in-game bench flag. Results are uncapped browser throughput on this Mac, not displayed frames or a phone prediction.

| Build | Frames | Mean FPS | Median ms | p95 ms | p99 ms | Worst ms | Over 40 ms | Over 100 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Live | 1955 | 109.1 | 4.5 | 17.6 | 224.2 | 289.4 | 51 | 28 |
| Trial | 2767 | 154.1 | 4.9 | 9.9 | 59.9 | 84.3 | 61 | 0 |

Severe stalls fell, though the median tick was slightly longer and there were more frames over 40 ms in absolute terms. Before clamping texture edges, two 12 s trials in reverse order also showed higher mean throughput (153.5 and 155.2 FPS versus 108.6 and 78.9). Both builds reached the 60 FPS cap in a separate 5K check. All 168 tests, typecheck and production build passed with the existing bundle warning. Compared Chrome WebGPU and emulated touch WebGL2 including cockpit switch and portrait to landscape resize. Physical iPhone and the user's actual slow route remain unverified.

## PERF2 · 2026-12-26 · Glens flight in cloud

On `codex/glens-cloud-performance` from `033f444`. The user still found flight in cloud slow, especially low in the Glens. The pass condition was improved throughput and fewer severe stalls against the merged build on the same Low mist route while preserving the distinction between nearby slopes and obscured ridges. [Matched views](evidence/PERF2-comparison.jpg) show the merged version on the left and this branch on the right. From the top, the Glens start, inside the layer and crossing a ridge.

The previous change bounded sky cost. Terrain, water and scenery could still each integrate up to 48 samples per fragment in WebGPU and 30 in WebGL2. With the camera in cloud many of those fragments cover similar paths. A separate Babylon.js render target now stores accumulated light and transmission for 24 distances from cloud entry. Each surface samples two adjacent distances using its own depth. The grid updates with camera motion, scales down on smaller displays and stops refreshing in Clear. The angular detail of cloud in front of scenery can soften. The sky, shadow model, mist density, terrain, cockpit, flight simulation and HUD are unchanged. No new assets or dependencies.

Local Chrome WebGPU production builds, 1920 × 1080 at 2×, frame limit and GPU vsync disabled. These are characterisation measurements of browser animation callbacks on this Mac. The Glens free flight ran in chase for 16 seconds after startup with `?region=glens&weather=mist`. For sustained flight inside cloud, `&bench=1600` starts without the normal warm-up and streams terrain. Compare the final six seconds of each 16-second run there.

| Flight | Build | Frames | Mean FPS | Median ms | p95 ms | p99 ms | Worst ms | Over 40 ms | Over 100 ms |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Low mist | Merged | 1669 | 104.5 | 4.7 | 16.6 | 199.7 | 332.0 | 42 | 29 |
| Low mist | Trial | 2295 | 143.4 | 5.1 | 10.2 | 74.3 | 206.1 | 48 | 9 |
| In cloud | Merged | 537 | 89.4 | 4.3 | 9.1 | 266.3 | 324.6 | 17 | 14 |
| In cloud | Trial | 966 | 161.0 | 4.9 | 8.6 | 58.6 | 87.5 | 12 | 0 |

The median frame took slightly longer in both cases. The free flight still had hitches, with more frames above 40 ms in absolute terms and fewer above 100 ms. The full in-cloud runs including startup averaged 52.3 and 74.7 FPS respectively, with a worst frame above 600 ms in both. No change to terrain streaming here.

There is a cost below the layer where few surface rays needed the original integration. With Broken cloud, two 12-second Glens checks in opposite order gave 153.7 and 152.6 FPS on the merged build, 146.7 during development and 147.0 on the final trial. The final pair had p95 of 10.2 and 10.3 ms respectively. Clear skips recurring grid updates.

All 170 tests, typecheck and production build passed with the existing bundle warning. Checked the final production build in headless Chrome on WebGPU and emulated touch WebGL2, including the cockpit and orientation changes. No browser or shader errors reported on those checks. The comparison shots hold the simulation at the same positions. The user requested the merge. Physical phone performance and the user's flight verdict remain open.

## K1 / PERF3 · 2026-12-26 · Frame pacing in cloud

The user asked for better performance and a merge, with Render kept read-only. The public game was still on PERF1 (`033f444`). PERF2 was already on GitHub main at `69e2243`. Used PERF2 as the local reference. Pass condition for this trial was fewer long frames in the Glens, including sustained flight in cloud, while preserving visibility of terrain and legibility of the cockpit. [Matched views](evidence/PERF3-comparison.jpg) show PERF2 on the left and this change on the right.

**Decision.** Keep the current atmosphere and real terrain. In a separate 16 s instrumented Low mist profile, 40 of the 51 frames over 40 ms had no terrain rebuild. Terrain still contributed large stalls, up to 131 ms inside one world update. Replacing the mesh system alone would miss the majority of slow frames. Replace the policy of rendering the whole 3D view at full desktop pixel density regardless of weather. A prototype that lowered resolution during flight had a 471 ms stall shortly after the first change, so the shipped policy fixes the budget before flying and recalculates on a window resize or new flight.

Use Babylon's existing scaling support. Low mist has a 2880 × 1620 pixel budget and Broken has 3200 × 1800, with the original aspect ratio. Phones use at most 1.25 pixels per CSS pixel in cloud, down from 1.5. Clear keeps previous settings. Fine 3D details can look softer above the cap. No effect on an ordinary 1920 × 1080 desktop at 1×. The HTML HUD, sight and controls remain at browser resolution, and the fixed-step solver, terrain data, aircraft, weather and assets are unchanged. No new dependencies.

Characterisation on this Mac, local production builds in uncapped Chrome WebGPU with a 1920 × 1080 viewport at 2×. One 16 s run per build on Glens Low mist after startup. For sustained flight inside cloud, the last six seconds of a 16 s Glens Low mist run with bench=1600, which bypasses startup warm-up. A local test run overlapped part of the new free flight.

| Flight | Build | Mean FPS | Median ms | p95 ms | p99 ms | Worst ms | Over 40 ms | Over 100 ms |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| Low mist | PERF2 | 142.7 | 5.2 | 10.7 | 67.1 | 189.7 | 35 | 11 |
| Low mist | PERF3 | 159.9 | 5.6 | 9.2 | 17.7 | 68.6 | 9 | 0 |
| In cloud | PERF2 | 159.6 | 4.9 | 7.3 | 56.1 | 68.7 | 23 | 0 |
| In cloud | PERF3 | 183.1 | 5.3 | 6.2 | 6.8 | 59.2 | 2 | 0 |

Median time rose slightly. The full in-cloud runs including terrain loading still had roughly 645 ms worst frames on both builds. This work does not fix initial streaming. Physical phone measurements and the user's flight verdict remain open.

Typecheck, all 173 tests and the production build passed with the existing bundle-size warning. Checked the same Glens positions in WebGPU chase and pilot views and emulated touch WebGL2 including carrier final and portrait rotation. No browser errors in these checks.

## FH2 · 2026-12-27 · Low-level pitch control and ground effect

On `codex/low-level-pitch-trim` from `cc8f411`. The pilot reported having to fight the nose after power changes and wanted trim beside the iPhone stick. The pass condition was a usable small push or pull after both power changes, trim independent of the stick, and a near-surface effect that preserves the departure and recovery checks. [Glens touch comparison](evidence/FH2-touch.jpg) shows main on the left and this trial on the right. Reused the current touch overlay, flight solver, aircraft model, and collision surfaces. No new assets or dependencies.

Moving the stick past 5% travel or operating trim used to drop the existing speed correction and reset the reference, even for a very small input. The reference now stays with the air start or liftoff. Increased the estimated speed compensation from 0.70 to 0.94. The pilot still commands tailplane movement and retains manual trim. No attitude or height target. Starting clean at 216 m/s and 300 m, moving the lever to each stop for 15 seconds gave these results at 120 Hz. The final two columns measure the load after another half-second with a 6% correction.

| Power | Previous vertical speed | Trial vertical speed | Previous load | Trial load |
|---|---:|---:|---:|---:|
| Idle, pull | −2.86 m/s | −0.56 m/s | 0.99 g | 1.09 g |
| Full, push | +3.91 m/s | +0.56 m/s | 1.03 g | 0.87 g |

Ground effect uses local height at the aircraft as a proxy for wing clearance, including sea, terrain and Ark Royal when over the deck. [FAA Airplane Flying Handbook chapter 6](https://www.faa.gov/sites/faa.gov/files/regulations_policies/handbooks_manuals/aviation/airplane_handbook/07_afh_ch6.pdf#page=10) gives generic induced-drag reductions at 0.1 and 0.25 span. The approximation fades by one span, about [44 ft for the S.2B](https://www.rafmuseum.org.uk/documents/LargePrintGuides/The%20RAF%20in%20an%20Age%20of%20Uncertainty.pdf#page=26). It reduces induced drag and changes effective incidence. This is an estimate with a single surface sample, no bank or slope correction, and no descent arrest. Modelled hands-off rise over flat water at 216 m/s after three seconds was 4.7 ft starting at 10 ft, 2.1 ft at 20 ft, and zero at 44 ft.

Full incidence correction made D1 and D2 lift off too early. Calibrated the incidence gain to 0.45 and revised the 15-10-10 lift increment from 0.22 to 0.17. The existing [F0.2 reference card](research/F0.2-s2-flight-reference-card.md) provided the AP.4744B-AN cases. The original Part III URL returned 404 during this pass. Flight card D1, D2, A1 and A2 returned 142.9, 161.6, 130.1 and 145.3 KIAS. These are regression checks, not independent flight-test validation.

Trim is directly beside the stick in landscape and above it in portrait. Tap for a small increment or hold for the ordinary trim rate. The control queues at least 60 ms for a tap and cancels on interruption. Chrome WebGPU multi-touch and WebKit WebGL2 touch emulation checked the readout, seven screen sizes, rotation and button hit targets. Chrome checked steering during trim and touch cancellation. All 178 tests, typecheck, flight card and production build passed with the previous bundle-size warning. Physical iPhone and pilot verdict pending.

## SV1 · Fleet and store visuals · 2026-12-27

The comparison is against main at 588f3f8. The visual test is to distinguish the coaster, frigate, tanker and trawler by their profiles and deck equipment in a low pass, with railings following the hull and consistent painted stores on the wings and bay door. See [before and after](evidence/SV1-comparison.jpg). User verdict pending.

Existing patrol and store transforms supply placement. The project's hull stations, Babylon.js mesh tools and generated textures supply the models. The existing sea, lighting, weather and cameras supply the scene and viewing angles. Vertex colours allow the deck fittings to share a single draw. The hull sides share a second, with a separate wake. Ark Royal retains its own structure, materials and wake. Each bomb uses a clone of one mesh with a shared material. Flight, targeting, release timing and damage behaviour are unchanged.

The project asset library contained aircraft and scenery. Hulls and deck equipment extend the project's procedural fleet, and the store profile adapts the earlier bay model. The new hull paint and stencils are generated locally. Names, pennants and lot codes are illustrative and repeated by class. No new external models, images or licences. The aircraft credit remains in public/models/CREDITS.md.

Typecheck, production build and 178 tests passed. Chrome WebGPU comparison frames used matching fixed cameras, clear weather, hidden overlays and frozen simulation time. Ship and underwing views were inspection cameras. In separate running flights, Chrome WebGPU and WebKit WebGL2 verified the initial four hidden internal stores, opening the door, releasing four wing stores and one bay store and matching each detached mesh to its simulation position. No physical iPhone test.

Frame times are local characterisation measurements. Two 12-second uncapped Chrome WebGPU runs per build in the default Moray flight at 3200 × 1800 gave main 194.0 and 179.9 FPS and SV1 199.2 and 198.9 FPS. The 99th percentile frame times worsened from 8.6 and 9.0 ms to 25.1 and 17.7 ms. These runs reversed build order and used the normal chase start, away from the close-up inspection cameras. One SV1 frame exceeded 40 ms. The fleet and store changes reduce mesh counts but add triangles, so do not infer improved pacing from the average.

With browser frame limiting restored, the same 12-second desktop comparison at 60 Hz averaged 60 FPS in both builds, with 99th percentile frame times of 18.5 ms on main and 18.2 ms on SV1. Neither had a frame exceeding 40 ms. Performance on a physical phone remains unmeasured.

Glens free flight uses the same loaded store model and rotating bay as Moray. The BAY camera keeps the near plane at 1 m for clearance, while other Glens views retain 6 m for terrain depth precision. The BAY touch button leaves room for trim in both orientations. Moray's fleet is created only on its coastal map. Chrome verified both regions, including mounted and falling store positions in Moray. WebKit touch emulation verified the Glens bay and trim hit targets in portrait and landscape and opened the bay with the touch button. See [Glens bay in flight](evidence/SV1-glens-bay.jpg).

## SV2 · Shared mission options · 2026-12-27

Moray and Glens now use the same briefing, stores, carrier, flight starts, objectives, navigator, weather and sea settings. Glens joins the mapped Highlands to a fictional training coast. The two existing airfield layouts and fleet routes sit on that coast and retain their game names. Airborne strikes start offshore. Airborne free flight in Glens starts over the original Highland terrain. The Glens benchmark still accepts source-grid coordinates.

See the [Glens briefing](evidence/SV2-glens-briefing.jpg). Chrome checked that both regions expose identical selections. Both launched the selected offshore mission, loaded and released wing and bay stores, and switched to the carrier deck and final. Glens also loaded the runway and runway final and restarted over the Highlands. The terrain regression test samples the full fleet patrols for water and checks both runway elevations. Typecheck, production build and 179 tests passed.

WebKit touch emulation also checked the Glens briefing, releases and carrier starts. A 10-second desktop Chrome WebGPU check at 2880 × 1620 in Glens low mist averaged 58.9 FPS on main and 58.3 FPS on the shared mission build, with six frames above 40 ms in each. This sample measured Highland free flight. Physical iPhone performance remains unverified.


## Visual upgrade prompts · 2026-12-28

[Copy-ready rendering prompts](VISUAL_UPGRADE_PROMPTS.md) translate the two reels into implementation tasks for Buccaneer Sim. The combined North Sea prompt covers lighting, sea, atmosphere and cockpit materials. Use the earlier skills walkthrough as optional verification guidance.

## Visual skills walkthrough · 2026-12-28

[Three applied visual briefs](plans/visual-skills-buccaneer.md) cover low-level coastal readability, cockpit material response and the path to Free flight. Reviewed the current source and saved BL1, PERF3 and SV2 captures. Use the current atmosphere, cockpit and briefing as the comparison baselines. The walkthrough found no established reason to change their rendering or layout from the saved views alone. Fresh matched capture and user verdict remain open.

## VIS1 · Sea glitter under cloud shadow · 2026-12-28

[Visual upgrade priorities](plans/visual-upgrade-priorities.md) order the work from the reel prompts. VIS1 uses the existing cloud transmission sample to attenuate direct offshore PBR highlights before the sky reflection is composed. [Matched Moray captures](evidence/VIS1-sea-glint.jpg) show more subdued glitter in Broken cloud, a smaller effect in Low mist and a matching Clear control. Typecheck, 179 tests and production build passed. Local Chrome rendered the change on WebGPU and WebGL2. Performance and the user’s visual verdict remain open.

## CV6 · Ark Royal deck crew appearance · 2026-12-28

[Matched deck close-up](evidence/CV6-crew-comparison.jpg) compares the original crew with the more detailed faces, headgear, clothing, jerseys and softer deck shadows. The crew remains batched into 11 meshes. The inspection view counted 268,370 instanced crew triangles after the change, up from 112,236. This count describes submitted geometry in the inspection setup. It does not establish its cost on a phone. Chrome WebGPU rendered the director, launch team, normal cockpit and chase views without renderer errors. The CC0 MakeHuman lower-face source and exact rebuild command are in [model credits](../public/models/CREDITS.md#ark-royal-deck-crew).

## VIS2 · Cockpit material response · 2026-12-28

[Matched Ark Royal pilot views](evidence/VIS2-cockpit-materials.jpg) compare the previous and candidate materials at the same deck start, facing forward and glancing right. Relative to the [cockpit reference](references/cockpit-ref-panel-panorama.png), the pass targets less glare on painted and rubber trim while retaining highlights on exposed hardware. The existing geometry, textures, directional light and shared sky probe can deliver this finish. The painted bow and pillars now use a lower specular response, the seal is more matte, and the existing weather-aware sky probe is shared with selected bare switches, knobs and bolts. An early image made the sight mounts too bright, so the final candidate limits the added reflection to those hardware materials. The projected sight and markings remain readable in the captured views.

Typecheck, all 179 tests and production build passed. Chrome WebGPU and WebGL2 rendered both cockpit views without renderer errors. The frozen capture is evidence of appearance. User visual verdict, physical phone checks and an ordinary flight performance sample are open.

## CV7 · Ark Royal crew mesh replacement · 2026-12-28

The previous crew still read as cartoon figures. CV7 replaces the segmented bodies at all 47 stations with a continuous skinned workwear mesh. The pass condition is believable adult proportions, cloth contours that bend through the joints, role colours and a readable director silhouette at deck height and from the cockpit. The world, carrier and interface already support that comparison. The earlier figure construction could not reach the silhouette bar, so the new mesh supplies the body while the existing station routes, gestures and ship-local motion drive it.

[Before and after](evidence/CV7-crew-comparison.jpg) uses matched Moray deck inspection cameras. The CC0 source model was reduced to 6,006 triangles per body, stripped of the modern cap, tool and source motions, and adapted with role-coloured tops and flight-deck helmets. A shared pose texture keeps the continuous bodies batched. The old figures provide a fallback during loading or if the asset is unavailable. The clothing and helmet are period-informed approximations.

Typecheck, 179 tests and the production build passed. Chrome WebGPU rendered the director, team, cockpit and chase views without renderer errors. Chrome WebGL2 showed 47 instances and different sampled pose matrices as the director moved. Physical-phone performance and the user’s visual verdict remain open. [Asset provenance](../public/models/CREDITS.md#ark-deck-crewglb)

## VIS3 · Ark Royal deck contact shadows · 2026-12-28

[Matched deck views](evidence/VIS3-deck-contact-comparison.jpg) compare the change against `038b205`. The visual goal is a tight dark contact at the wheel, a softer shape away from the tyre, and readable deck markings. The existing carrier layout, deck geometry, credited parked aircraft assets and Canvas/Babylon masks already support that goal without new art, simulation behavior or a render pass. [Deck layout reference](evidence/CV2-compare.jpg) shows the historical deck and the sim’s corresponding layout.

The baked contact mask now follows the tyre centres measured from the reflected parked Buccaneer and Sea King meshes, with paired Sea King wheels handled separately. Tractor and cart wheels share their geometry offsets with the contact mask. A smaller chassis shade replaces each equipment blob, with a feathered cast shadow in the existing sun-aligned mask. The wheel contact is clearest in the Sea King and cart close-up. The final approach comparison checks that the layout and markings remain readable from a distance where individual contacts are difficult to resolve.

Typecheck, all 179 tests and production build passed. Matched Chrome WebGPU captures cover deck inspection, cockpit and the initial final approach. Chrome’s WebGL2 fallback rendered the deck and cockpit without renderer errors. The capture fixture held simulation time and was used to compare appearance. Physical-phone performance and the user's visual verdict remain open.

## VIS4 · Cockpit instrument assemblies · 2026-12-28

The reported instrument-surround flicker had a concrete source in the upper cockpit: a closed case and a separate hood traced the same wall over 8.5 mm, while the dial centres and rotations were independently placed. Replaced the overlapping geometry with one shell, rim and recessed fascia per housing. Each upper dial now mounts to its case with physical depth separation. The instrument contact halos and coaming shade are baked into the existing panel texture, removing the transparent surfaces previously laid just above it. Existing gauge behavior and front cockpit asset lineage are retained. This targets the reported defect and the upper cluster’s cohesion. The rest of the interior still needs a reference-led asset review.

[Matched views](evidence/VIS4-cockpit-instrument-comparison.jpg) and a [WebGL2 head sweep](evidence/VIS4-instrument-head-sweep.mp4) show the mounted edges and dial faces from the same deck start. The head sweep is sampled Chromium footage at fixed simulation time. The old overlapping surfaces are absent, and the new surrounds stayed readable in the captured views. User verification on the affected device remains open. Typecheck, production build, 179 tests, and Chrome WebGPU and WebGL2 cockpit checks passed.

[Two-seat and carrier milestones](plans/cooperative-buccaneer.md) record the existing fixed-step flight state, observer and AI work, and the arrested-to-taxi-to-catapult sequence requested for shared carrier operations.

## COOP1 · Solo AI pilot for free flight · 2026-12-28

In an eligible airborne Free flight, pause and choose **Engage AI pilot**. The controller captures heading, altitude and airspeed and supplies bounded control demands to the same 120 Hz integrator as the pilot. The existing navigator menu works during the hold. A substantial pilot input, configuration selection, loss of the cruise envelope or **AI pilot · Take control** returns control to the player. This is cruise hold for solo observer testing. The rear camera and instruments, waypoint following and network play remain future milestones.

In a flat-world simulated disturbance, it recovered from a 25 m altitude error, a 10 m/s speed error and a heading error across north. After 60 simulation seconds the errors were under 3 m, 1 kt and 0.002 radians. These are characterisation thresholds for the current game model. Identical 30 and 60 Hz render cadences produced the same authoritative state. Chrome WebGPU exercised pause, engagement, the Lossiemouth fix and button and stick takeover in the normal Free flight route. [Browser evidence](evidence/COOP1-ai-pilot.jpg). Typecheck, production build and all 181 tests passed.

## COOP2 · Wire release, deck taxi and catapult attachment · 2026-12-28

After stopping on a wire, release with **O** or **Release wire**. The aircraft retains its pose and deck-relative velocity. The wire stows, the hook retracts and normal wheel steering, power and brakes take over. Guidance reports the aircraft's position relative to the painted landing lane and the direction to the catapult. **Space** attaches when the aircraft is close, nearly stopped and aligned with the shuttle. The next press launches. Alignment tolerances and the six-metre landing-area margin are game characterisation values. The clearance cue covers the local aircraft.

At 120 Hz the default final catches wire three. One tested taxi route clears the painted landing area and stops. A separate port loop reaches the catapult, attaches and launches, with rejected attachment cases for speed, heading, lateral offset, lowered hook and airborne state. Chrome WebGPU verified the wire catch, the cockpit release control and the disabled catapult control while away from the shuttle. [Browser evidence](evidence/COOP2-wire-released.jpg). Typecheck, 183 tests and production build passed. Multiple-aircraft occupancy remains open.

## COOP3 · Player wing fold on Ark Royal · 2026-12-28

The live Buccaneer now has two outer panels hinged along the same line used for the previously verified parked jets. The split carries the textured wing skin, ailerons and outer flap sections. The normal aileron and flap pivots are retained within each wing. The same fixed-step deck state drives the gear and fold positions. The existing carrier scene, chase camera and crew controls expose the change without a second asset at the endpoint.

Use **Z** or **Fold wings** while stopped on deck with the power at idle. Select **Extend wings** before attaching or launching. The four-second travel, idle and brake command during transit and folded taxi power limit are game tuning. Catapult attachment and launch stay unavailable until fully extended. The wing fold is visual and procedural; the aerodynamics continue to use the existing flight model.

[Chase comparison](evidence/COOP3-wing-fold.jpg) shows the flyable aircraft beside the folded parked jets. The loaded-model test verifies that each aileron rises and inboards with its wing, the outer flap stays attached and extension restores the original pose. The fixed-step test exercises selection, travel, catapult interlocks and the moving-deck restriction. Chrome WebGPU exercised the button, keyboard extension and launch. Typecheck, production build and all 185 tests passed. User visual review and shared-session testing remain open.

## VIS5 · Lower cockpit instruments · 2026-12-28

The lower panel still drew the original FlightGear attitude, compass and engine instrument geometry under the simulated replacements. Some layers were within 1 mm of the authored panel, and paired transparent discs and overlapping needles increased depth and shadow artefacts. Removed the duplicate faces, pointers and corresponding lower plates. Retained the working airspeed strip and physical controls. The replacement instruments use one cover with separated faces, needles and bezels. The instrument meshes receive shadows from the larger cockpit structure.

[Downward WebGL2 sweep](evidence/VIS5-lower-instruments.jpg) shows three oblique views. Chrome WebGPU and WebGL2 both showed 19 live dial faces with the duplicate needles and sheen discs removed. The production build and all 185 tests passed. Rechecking on the user's affected device remains open.

## COOP4 · Navigator access from the pilot seat · 2026-12-28

The navigator menu and its text replies are now available both during flight and from pause. The NAV touch button is in the main crew row in both orientations. Weapon and sortie controls still require live flight state. Chrome exercised a Lossiemouth fix from the pilot view and a Kinloss fix with the aircraft paused, using desktop keyboard and simulated phone touch in landscape and portrait. [Paused cockpit evidence](evidence/COOP4-nav-access.jpg). Production build and 185 tests passed. The dedicated rear observer station remains a separate milestone.

## COOP5 · Wing rack and store attachment · 2026-12-28

The outer pylons were attached to the fuselage, so folding the skinned outer panels left both pylons and their stores hanging in the extended positions. Each pylon now attaches to its own wing hinge while retaining its original extended pose. Carried stores are children of their pylons, and an already released store continues to render from its own position. The bay and store simulation use the existing game data.

[Extended, moving and folded](evidence/COOP5-wing-stores.jpg) shows the eight-store configuration. Chrome checked the four, six and eight store options, including the two inner pylons on the six-store setup, restoration of the extended positions, and an airborne release from the eight-store setup. Typecheck, production build and all 185 tests passed.

## VIS6 · Pilot cockpit geometry study · 2026-12-28

The study uses the [oblique cockpit photograph](references/cockpit-reference-3.png) for panel depth and console rake, and the [front-panel panorama](references/cockpit-ref-panel-panorama.png) to check instrument grouping. Neutral surfaces make the shapes visible. The main panel has stepped, bevel-edged instrument castings, and the starboard console slopes into the panel. The port console and its raised edge sit beneath the existing throttle assembly. The cockpit reuses the FlightGear conversion for the canopy, stick, throttles and other original controls. The dimensions of the new surfaces are inferred game geometry.

[Matched oblique views](evidence/VIS6-cockpit-layout.jpg) compare the study with the existing cockpit. [Forward sightline comparison](evidence/VIS6-cockpit-eye-height.jpg) compares the existing eye height with an exploratory 35 mm rise in cockpit model space. The runway centreline and the sight are visible in both. The higher eye puts the lower instruments nearer the bottom of the forward view. The captures use the same stationary Lossiemouth runway start and fixed look angles. Chrome WebGPU and WebGL2 rendered the study with 19 instrument faces. Typecheck, production build and 185 tests passed.

To enter the study on this branch, use `?region=moray&start=runway&objective=free&cockpit=layout` and press **C**. Append `&eye=raised` for the higher seat. The preferred eye height and the geometry shape are ready for review before the labels and materials pass.

## VIS7 · Panel detail and the pilot's sight assembly · 2026-12-28

User review of VIS6 identified the missing panel divisions, barely visible sight body and sparse dashboard. The detailed preview restores the painted dash with independent instrument plates, engraved labels, fasteners and warning lenses. The starboard console has separate switch banks, rotary controls and guarded switches, with repeated geometry batched by material. The sight now shows its projector housing, adjustment face, brackets and glass. Its original sight plane and driven gauges still use the existing simulator. The oblique photograph and front-panel panorama guided the grouping. The new switch functions and panel legends are illustrative.

The comparison uses the same Lossiemouth runway start and look angles as VIS6. [Oblique comparison](evidence/VIS7-cockpit-panelling.jpg) and [forward view](evidence/VIS7-sight-ahead.jpg) show the revised assembly and the runway through the glass. The preview is still selected with `?cockpit=layout`. Typecheck, build and all 185 tests passed. User visual review remains open.

The user accepted VIS7. The detailed cockpit is the default pilot view at the existing eye height. `?cockpit=classic` selects the previous cockpit and `?eye=raised` still selects the higher eye in the detailed cockpit.

## VIS8 · Instrument fit and pilot eye height · 2026-12-28

The lower instrument faces now sit closer to their mounting plates, with shallower bevels and more room beside the original switches. The upper instrument housings sit farther toward the windshield on a common depth line. The aligned housings leave visible gaps beside the airspeed placard, between the radar and timer, and between the timer and pressure cluster. Mesh bounds gave those gaps as approximately 2.5, 5.9 and 8.2 mm in model space.

The detailed cockpit's default eye position is 20 mm lower in cockpit model space. The [matched Lossiemouth views](evidence/VIS8-cockpit-panel-fit.jpg) show the new sightline and the panel fit from ahead and at an oblique angle. The sight and runway centreline remain clear. Chrome rendered all 19 instrument faces in WebGPU and WebGL2. Typecheck, production build and all 185 tests passed. This follow-up is ready for user visual review.

## VIS9 · Reference-built sight and instrument panels · 2026-12-29

The review branch starts at Northern Spear main `92336ca`. The [oblique photo](references/cockpit-reference-3.png) and [top instrument close-up](references/cockpit-ref-top-gauges-museum.png) guide the padded brow, tapered projector cover, optics well and narrow hinges. The [panel panorama](references/cockpit-ref-panel-panorama.png) guides the painted lower plates, fasteners and engine adjusters. The original Blender asset has 7,152 triangles in 13 material batches and three small normal maps. Its dimensions are fitted to the game model. The existing dial drives supply the live faces, and the HUD symbology is clipped to the combiner's six-sided outline.

[Forward](evidence/VIS9-cockpit-ahead.jpg) and [oblique](evidence/VIS9-cockpit-oblique.jpg) captures use the same Lossiemouth runway start and the accepted 20 mm lower eye position. WebGPU and WebGL2 show all 19 instrument faces. Chrome also opened Northern Spear's Comms menu from the pilot seat. Typecheck, production build and 221 tests passed. The user reviewed and accepted the rebuild for main.

The [recorded head-tracking sweep](evidence/VIS9-head-tracking-sweep.mp4) feeds a repeated moving face into Chrome's webcam input so MediaPipe, calibration and camera motion run through the normal path. No face losses or visible panel-edge flicker appeared in the captured sweep. In matched 12-second WebGPU runway samples, the old hardware fallback and rebuild both had 16.7 ms p95 with tracking off and about 33.3 ms with it active. The WebGL2 run also tracked throughout and measured 16.8 ms p95 and 33.4 ms p99 with tracking active. These measurements characterise this browser run. Physical-camera and affected-device validation remain open.

## E02 · Already-connected controller detection · 2026-12-29

The controller adapter now scans the browser's device list when it starts, when K opens Controller Setup, and when it reads flight input. A connected device keeps control when another device appears. If it disconnects, open setup refreshes and can select an available device. Saved profiles, throttle pickup and the current semantic input commands still drive the bindings.

Chrome with simulated devices verified an already-connected HOTAS in a non-zero slot, immediate discovery on K, discovery after setup opens, live axes, new and saved bindings, and fallback on disconnect. The production simulator showed live axes and accepted a pause command after setup closed. Typecheck, 221 tests and production build passed. The affected physical HOTAS remains to be checked.

## VIS10 · Stable instrument rendering · 2026-12-29

The user reported severe flicker after the VIS9 release. Each dial now has an opaque face recessed within a solid rim. Removed all 19 intersecting transparent cover discs, increased the depth separation of moving markings, and resized the adjacent altimeter and vertical-speed rims. Their rendered bounds went from 3.42 mm of overlap to a 1.18 mm gap in model space. Gauge faces have fixed print lighting. The instrument layers bypass the cockpit shadow map and glow while the surrounding cockpit remains lit by its existing lights. Browser inspection found no surrounding mesh crossing the sampled inner face areas.

[Matched downward views](evidence/VIS10-gauge-comparison.jpg) show the instrument faces from the same lower seat in WebGL2. All 19 instruments rendered in WebGPU and WebGL2. The [12-second webcam sweep](evidence/VIS10-gauge-head-sweep.mp4) used the same moving test feed on both backends. The tracker held the face through both runs and the recorded dial edges stayed readable. Typecheck, production build and 221 tests passed. The user approved the fix for main. Validation on the user's setup is open.

## VIS11 · Neutral pilot sightline · 2026-12-29

The user reported a high seating impression, visible forward dash and the level-flight horizon near or above the top of the HUD. In the matched Moray start at 413 KIAS, pitch was 3.23° nose-down with zero vertical speed. The sightline adjustment lowers the eye another 38 mm in cockpit model space and raises neutral gaze 2.86° relative to the airframe. No flight or optics model parameters are involved in the adjustment.

The [level-flight comparison](evidence/VIS11-level-flight-sightline.jpg) shows the level line moving from 82% to 59% of the glass height measured up from the bottom. A controlled 55 mm upward lean puts it at 114% with the old seat and 92% with the lower seat. These measurements characterise this setup. The runway centreline and carrier were visible in the tested start and final views, and all 19 dials rendered in WebGPU and WebGL2. A separate webcam replay tracked continuously in the lower-seat view. Typecheck, production build, the flight card and 221 tests ran successfully. The user approved merging the change.

## VIS12 · Curved front windscreen · 2026-12-29

The user identified the two straight front frame bars. The centre pane perimeter now follows the licensed exterior Buccaneer mesh. The trace is registered to the interior bow and scuttle, with a slim rounded rim and three glass surfaces that share the curve. The existing rear bow meets the front panes at the crown and sides. The detailed view removes the 32 legacy front-glass triangles to avoid duplicate glazing.

[Matched canopy views](evidence/VIS12-front-windscreen.jpg) show the join at the crown and the oblique view from the lower seat. Chrome rendered the preview in WebGPU and WebGL2 with the horizon and instruments visible. Typecheck, production build and 221 tests passed. The user approved the curved windscreen for main. The source model and regeneration command are recorded in the [cockpit credits](../public/cockpit/README.md).

## F11.3 · Versioned R2 asset delivery · 2026-12-29

The five asset folders are published at a release keyed by `git rev-parse HEAD:public`. The optional production asset URL is included only after the public readiness marker matches that SHA and the local tracked object count and byte total. The build always ships its local assets and can complete before sync finishes. The shared runtime loader covers model and cockpit meshes, cockpit animation data, apron masks, audio, and both regions' terrain. See [configuration and rollback](../docs/asset-pipeline.md#f113-r2-delivery).

The [initial sync](https://github.com/mattoakes1985/BuccaneerSim/actions/runs/52551218082) published `3542d35f8b784ebf14b29632cc033db84b67ea19` with 1,560 objects and 144,003,291 bytes. Chrome confirmed HTTP 200 responses directly from that release for aircraft, cockpit, audio and Moray terrain. A Glens run used remote detail tiles and recovered the aircraft and overview from local copies after forced remote failures. Local, verified-R2 and unpublished-release builds passed. Typecheck and all 226 tests passed. F11.3 is for PR review.

## WT2 · Water stability at low level · 2026-12-29

E03.1 on `claude/water-jitter`. Pass condition: with the clock, aircraft and camera frozen, sliding only the sea grid must leave the picture nearly unchanged, with the wave look preserved. Main failed this on an M2 Pro in Chrome on both backends. Repeat frames were identical, so the change came from the water alone.

Two causes. Babylon derives the ripple frame from screen-space differences of world position and UV; 16 km from the origin those are mostly rounding error close to the eye, giving grain that reseeds every frame. Wave normals and heights were also held at vertices of a grid that slides with the aircraft and is too coarse for the shorter waves. The frame is now stated directly, sea UVs start under the camera, inland UVs are reduced by whole wave tiles, wave slope is evaluated per pixel, and each wave is displaced only where the grid has six vertices per wavelength. Short waves further out are therefore shaded but flat.

Mean luma change of the water for a 0.6 m grid slide, main then fix, at 1920x1080: 55 ft chase 0.855 to 0.102 (WebGL2 0.806 to 0.097); 43 degree turn at 147 ft 0.258 to 0.037; rough sea 1.307 to 0.251; pilot view 0.289 to 0.051. These are characterisation figures. Uncapped 55 ft benchmark, two alternating runs each, median 3.1 ms on main and 2.9 ms with the fix; p95 4.6-5.0 and 4.6-4.8 ms. [Matched views](evidence/WT2-water-stability.jpg), main on the left: 55 ft, the turn, a Glens loch. Motion: [low level](evidence/WT2-low-level.mp4), [turn](evidence/WT2-turn.mp4). Carrier approach and shoreline were inspected. Typecheck, build and 230 tests passed. Phones were not tested. User verdict pending.

## VIS13 · Cockpit stability · 2026-12-29

E01.1 on `claude/cockpit-jitter`, after the user approved merging WT2 in PR #47 (no visual verdict recorded). Pass condition: with attitude, eye and clock frozen, the panel must look the same wherever the aircraft is on the map. Main failed this 16 km out but passed at the scene origin, which isolates single-precision position rounding of the whole cockpit rather than another instrument layer conflict.

The cockpit now stays at the scene origin and is drawn by its own eye, swapped in for rendering group 1 only. World rendering is unchanged. Its shadows, reflections and glass sorting follow the same small coordinates, and the sight outline projects through the cockpit eye.

Mean luma change of the panel for aircraft moves of 0.14, 0.41 and 1.97 m at 1920x1080, main then fix: level 0.322/0.149/0.221 to 0/0/0; about 40 degrees of bank 0.154/0.224/0.148 to 0/0/0. WebGPU and WebGL2 agree. The outside view changed as expected in the same frames. For a 0.09 degree turn, main moved print and edges on every gauge; with the fix only the sun's shadow edges move. [Stills and change maps](evidence/VIS13-cockpit-stability.jpg) and [gauge motion](evidence/VIS13-gauges.mp4), main on the left. Uncapped pilot benchmark, two alternating runs each: median 7.0-7.3 ms on main and 5.7-6.4 ms with the fix, characterisation only. Carrier deck pilot and profile views were inspected. Typecheck, build and 230 tests passed; no automated test covers this rendering path. Live head tracking and phones were not tested. User verdict pending.

## WT3 · Steady waterline · 2026-12-29

E03.1 on `claude/shoreline-wobble`, after the user reported "a little wobble at the edges" where water meets land. Pass condition: with the camera fixed near a beach and only wave time advancing, the water's edge must hold still, with open sea unchanged.

Cause: the open-sea swell displaced the sea mesh by up to about a metre right up to the land, so on a shallow beach its crossing with the ground swept in and out. Sliding the sea grid by 0.6 m or moving the camera by 2 mm barely moved the edge. The swell's displacement now falls to zero in every terrain cell that touches land and returns to full height by 250 m offshore. A 32 by 32 map of the terrain posts around the aircraft carries this to the sea, wakes and aircraft shadow. Per-pixel wave shading is unchanged.

Mean movement of the water's edge over 2 s, in pixels at 1600x900 from 17 m up, main then fix: beach at 100 m 16.80 to 0.16, at 200 m 5.45 to 0.15, at 350 m 0.70 to 0.11; steeper coast 4.91 to 0.06, 1.90 to 0.05, 0.16 to 0.04. WebGL2 agrees. Part of the remainder is glint confusing the land and sea mask. Settled open-sea and Glens loch frames match main. Uncapped 55 ft open-sea benchmark, two alternating runs each: median 2.0-2.5 ms on main, 2.0-2.6 ms with the fix. [Matched views](evidence/WT3-shoreline.jpg): each row is one camera at two moments a second apart; rows 1 and 3 are main, 2 and 4 the fix. Typecheck, build and 233 tests passed. Phones and ship wakes close inshore were not tested. User verdict pending.

## E10.4b · Phantom pair sorties · 2026-12-29

On `claude/project-thread-rwybpo`. Pass condition: a leader and wingman complete parking, taxi, take-off, join-up, formation patrol, approach, landing and turnaround at least twice, on mapped pavement, without jumps or near misses, and without depending on rendering.

Aircraft follow precomputed smooth tracks with height and speed profiles. The wingman flies the leader's track at an echelon offset, and has its own later break for landing. The pair holds short, stops or goes around when the player blocks the way. The source Phantom had no landing gear, was about 17.5% oversize and carried bombs; `scripts/build-phantom-patrol.py` corrects scale, removes the bombs and adds simple retractable legs.

Simulated cycle about 17 minutes, about four in formation, closest approach 21 m between centres. Tests cover two full cycles, pavement, terrain clearance, gear, hold short, go-around and taxiway blocking. [Stages in the running game](evidence/E10.4b-phantom-pair.jpg), WebGL2 software rendering only. WebGPU, frame rate and motion on real hardware were not checked. Speeds, circuit, patrol line, spacing, stands, callsigns and Lossiemouth basing are provisional. User verdict pending.

## E25.2 · Player refuel and rearm · 2026-12-29

Pass condition: stopped in a valid deck position, the player selects fuel and stores; quantities change in the same flight, respect aircraft capacity and ship inventory, and servicing is impossible in flight. The simulator had no fuel system, so thrust now burns fuel and the weight falls with it. Hands-off approach trim uses the mid-descent weight, which keeps wires 1 to 4 for the same height offsets as main.

A deterministic run recovers on wire 3, taxis to the bay, fills to full fuel and 8 bombs, taxis to the shuttle, launches and climbs away in one session. Other tests cover eligibility, short stocks, partial loads and navigator hit reports after a reload. In Chrome with software WebGL2 the menu loaded fuel and bombs on desktop and phone layouts, with the aircraft placed in the bay by a test hook. The whole circuit was not driven by hand in a browser. [Service bay and menu](evidence/E25.2-service.jpg). User verdict pending.

## E06.5 · Event-driven radio · 2026-12-29

Pass condition: stations transmit when something happens in the simulation, one at a time, without constant chatter; request and response calls still work.

The Phantom pair, Lossiemouth Ground and Tower, Moray Radar, the Nimrod and the Shackleton now call from state transitions. Urgent calls (converging traffic, occupied runway on final) interrupt routine ones. Calls expire, replace stale calls on the same topic, and respect cooldowns, radio line of sight and a service range per controller. Quiet keeps urgent calls only. The listener is a station id, and stations worked by a player are not spoken for.

A 17-minute sortie produces fewer than 24 transmissions from the ground. Tests cover order, overlap, range, quiet, urgent calls and conflicts. Callsigns, wording, ranges and cooldowns are provisional. Radar uses simulation truth until E11.3. User verdict pending.

## E11.3 · Sensor-derived radar tracks · 2026-12-29

Pass condition: Moray Radar reports only what it could detect. An aircraft is picked up at height, lost at low level or behind hills, and its track shows error, goes stale and drops. Safety warnings stay dependable.

`radarSensor.ts` turns true positions into one station's tracks, once per sweep. Detection needs range, height above the lowest beam angle and a clear line over terrain, using the overview heights so loaded scenery cannot change the answer. Three hits confirm a track, three misses make it stale, ten drop it. Aircraft in close formation merge. The air picture and contact calls read tracks only, and contacts are given only to a caller the radar can see.

Lowest height seen over the sea: 270 ft at 5 NM, 450 at 10, 920 at 20. 20 NM south of Lossiemouth it is 2,070 ft because of hills.

Sourced: 70 NM, 40,000 ft and 15 rpm for the [Plessey (Decca) AR-1](https://woottonbridgeiow.org.uk/decca-legacy/chapter6.php), supplied to RAF and Navy airfields. Assumed: that Lossiemouth used one. Provisional: lowest beam angle, beam width, errors, and controllers knowing height and identity. Not modelled: weather, sea state, target size, the gap overhead.

Collision and occupied-runway warnings still use true positions, so a missed sweep cannot silence them. The AI contacts overlay also shows truth, as a player aid. User verdict pending.

## E16.1 · First Soviet contact · 2026-12-29

Pass condition: a Bear patrols towards the Moray area, Moray Radar reports it as unidentified with bearing and range from its own tracks, the player can find it, and seeing it up close changes what the radio and air picture call it. No combat.

The Bear starts about 53 NM out at 18,000 ft, descends to pass Ark Royal at 1,500 ft about eight minutes later, climbs away to the north-east beyond radar range and returns after about half an hour. It banks into turns. Radar reports it at any range, then again only while the player closes on it. Within 1 NM for five seconds the crew report it and it is named. If its track is lost for two minutes with the player over 5 NM away, the next one is a new unknown. The AI contacts overlay hides it until it is identified.

Sourced: a Bear intercept near USS Forrestal descended slowly from about 20 miles, overflew at 1,500 ft and [climbed away north](https://www.smithsonianmag.com/air-space-magazine/eye-eye-bear-bomber-180953363/); 710 km/h cruise is the [published Tu-95 figure](https://en.wikipedia.org/wiki/Tupolev_Tu-95). Weaker, from [forum recollections](https://www.pprune.org/spectators-balcony-spotters-corner/printthread-204323-cold-war-question.html): cruise levels of 280 to 300 between Iceland and the UK, and Bear-Ds rarely coming south of the gaps. A visit to the Moray Firth is therefore a game choice. Provisional: track, low-level speed, identification range and wording. Identification ignores cloud and where the player looks.

Tests cover the route, smooth motion, closing updates, identification and a second visit. The browser run used software WebGL2 with the flight started near the Bear; the full intercept from Lossiemouth was not flown by hand. [Views](evidence/E16.1-bear.jpg). User verdict pending.

## E10.4a · Turning propellers · 2026-12-29

Pass condition: airborne Shackleton and Bear propellers visibly turn, with each engine's two rows going opposite ways; parked aircraft are unchanged.

The Shackleton's 24 blades were already loose pieces inside its body mesh, so `scripts/split-propellers.py` regrouped them into eight nodes without remodelling. `src/propellers.ts` turns them and the Bear's. Turn direction follows the blade pitch in both models. The rate (750 rpm) is provisional, and the turn per frame is capped at 20 degrees so blades never look frozen or backwards; at 60 frames per second that shows as 200 rpm. Tests cover both models and typecheck, build and 270 tests passed. A two-frame software-rendered check of the model showed the blades attached and turning; the full game was not flown. User verdict pending.

## E10.4a · Wheels up on patrol · 2026-12-29

Pass condition: the patrolling Shackleton and Nimrod show no wheels or gear doors, and parked ones keep theirs.

`scripts/split-aircraft.py` (formerly `split-propellers.py`) also moves each leg, with its wheels and doors, into `gear_left`, `gear_right` and `gear_nose`. Both patrols now fly with gear 0, which hides them. Renders from below showed closed skin behind the wheels. User decision 2026-12-29: just remove the wheels once an aircraft has taken off; no folding animation is wanted. Open: the Nimrod model's bomb bay doors hang open in flight. User verdict on the look pending.

## E12.1 · First theatre controller · 2026-12-29

Pass condition: without the player, a lasting unidentified radar track makes Moray Radar scramble the Phantom pair, which intercepts, identifies, shadows the Bear out and lands; it cannot be sent twice at once; visits vary but repeat from a seed; decisions use radar tracks only.

The controller thinks once a second. It acts on a track held for 12 seconds that is within 35 NM or closing within 65 NM. The pair flies on its vectors until within 3 km, then by eye, names the contact after five seconds within 1 NM, and breaks off once it is 45 NM out and leaving, lost for 90 seconds, or after 50 minutes. Turning round takes eight minutes. If nothing happens for seven minutes a ready pair flies its old patrol, and can be diverted from it. The pair takes the side of the Bear the player is not on. Radar lists a stranger before its escorts, so they do not hide it.

A Bear waypoint inside its own turning circle made it circle for ever on some varied routes; banking aircraft now move on. Tests run the whole area for up to 108 simulated minutes and cover order of calls, separation, smooth motion, readiness, repeatability, saved state, diversion and the player arriving first. A first review on the Mac found the pair meeting the Bear head-on, passing within 100 m of it in many simulated runs and taking minutes to settle. It now stays 300 m above while it passes to one side, rolls out behind, slides up on the side the player is not on, then descends, and climbs or dives away from a converging player. Over 60 scripted runs with and without a player it stayed at least 285 m from the Bear and 398 m from the player, and settled within about four minutes of first coming within 5 km.

All ranges, times and speeds are provisional. The Bear does not react. The player's radar still hears of the contact at the same time. User verdict pending.

Follow-up: when a fast player flew through the Bear while the pair was still far off, the mixed-up tracks could make it turn in too soon and fly on for ever in front of the Bear. It now comes round again.

## E01.2 · Sight glass edge · 2026-12-29

Pass condition: from the pilot's seat the combining glass shows a continuous cut edge like the [museum photograph](references/cockpit-reference-3.png), with the faces as clear as before and the symbology readable.

The edge was lost in 5d5f2a1 (new sight and panels). The detailed cockpit dropped the separate bright edge strip, cut the glass from 14 to 4.8 mm and used one 6.5% tint for faces and edge, with normals shared round the rim. `src/sightGlass.ts` now builds a 10 mm slab with its own edge faces, a denser green edge and a small far-side bevel that keeps the cut corners from breaking into dots. It is still one mesh in the cockpit frame, so nothing new needs sorting or placing relative to the world. Classic and fallback cockpits are unchanged.

Thickness, bevel and tint are fitted by eye. [Matched view](evidence/E01.2-sight-glass.jpg), before on the left, WebGL2 software rendering at 1280x720. 284 tests, typecheck and build passed. Head tracking, WebGPU and motion were not checked. User verdict pending.

## E17.1 · First Soviet warship · 2026-12-29

Pass condition: a recognisable Soviet warship steams offshore, the Nimrod finds it only when its radar could, the player gets an unidentified contact with bearing and range, and seeing the ship up close changes what the radio and radar picture call it. No combat.

The Nimrod's search reuses `radarSensor.ts` with a moving antenna, so height sets the horizon and land hides ships. It reports to Moray Radar, which gives the position from the player while it can see the player. Unknown contacts now wait 12 s after another contact call instead of 45, so friendly traffic does not delay them; this applies to the Bear too. The ship is a session entity stepped by the simulation, outside the strike targets.

Sourced: dimensions, gun numbers and 18-knot cruise for the [Sverdlov class](https://en.wikipedia.org/wiki/Sverdlov-class_cruiser); [27 Soviet warships within 50 miles of the UK in 1977](https://api.parliament.uk/historic-hansard/written-answers/1978/jun/22/ussr-naval-activity); [40 NM for the ASV 13 radar against a destroyer](https://en.wikipedia.org/wiki/ASV_radar). Provisional: this ship's visit and track, the same range for a later radar, superstructure layout by eye, 2 NM identification range, wording. Not modelled: sea state, other ships on the Nimrod's radar, cloud when identifying.

Tests cover the track against land and other ships, horizon, range and hills, the reports, both starts through to identification, and restart. The game loaded in software WebGL2 and the model was viewed on its own; the flight to the ship has not been flown by hand. User verdict pending.

Follow-up from a check of the ship in the running game on the Mac: the forward mast floated about 4 m above the casing and the boats hung off their supports; both are seated now. The identification call could wait behind other traffic until the ship had gone by. Identification calls are now `prompt`: they wait for the exchange in progress, then go ahead of routine calls. In six simulated 430 kt passes at different points in the traffic, the call came at least 0.7 NM before the ship; one of the six was 0.3 NM past it before.

## E25.3, E25.4 · Ark Royal's own Buccaneer · 2026-12-29

Pass condition: one AI aircraft completes parking, taxi, catapult launch, a short sortie, an arrested landing and turn-round on the moving ship with the shared lifecycle, and never uses the catapult, landing area or parking space at the same time as the player.

A sortie plan can now have a moving `deck`. The step runs in the ship's frame and is then placed in the world, so the ship's turn and speed need no special cases. Player claims come from position and movement rather than bookings: whoever reaches the catapult first has it. One parked Buccaneer became the working one, and four crew stations and a tractor moved out of its turn. Tests cover a whole cycle for jumps and deck edges, clearance from everything parked, waiting for the player in each place, going round, real-session launches at eight points of the cycle, and carrier starts. The model was seen parked and on final in software WebGL2; launch and landing were not watched at full speed. Not modelled: collisions, fuel from the ship's stock, more than one aircraft. Wording is captions only. User verdict pending.

## E09.1 · Map and waypoints · 2026-12-29

Pass condition: in flight, on a desktop or phone-sized screen, the player can open a map of the Moray coast, see the aircraft, airfields and Ark Royal, place waypoints, get bearing, distance and time to the selected one, and see contacts only where they were last reported.

The chart is drawn from the terrain overview. Radio calls carry the figures they speak, and those are what gets plotted. Checked in headless Chromium (WebGL2, software rendering) at 1280x720, 844x390 and 390x844, with keys, taps and a simulated standard controller, and that a route survives a reload. Not checked on a real phone, a real HOTAS or for frame rate on real hardware. User verdict pending. Details in docs/navigation.md.

## E25.1 · Deck marshals · 2026-12-29

Pass condition: from the wires, visible signals and one line of guidance lead to the service bay and then the working catapult, using the aircraft's real position and the real state of the deck.

A simulated pilot that obeys only the signals lands, services and attaches to the shuttle. The first route swung too wide and hit the island volume, so the turn moved to port. Signals use hysteresis so they do not flicker. The marshals hold the player for the ship's own aircraft unless it has already stopped for them. Not checked: the figures at full speed on real hardware, or 1970s Royal Navy signals. User verdict pending.

## E09.2 · Stopwatch and dead reckoning · 2026-12-29

Pass condition: the position on the map is an estimate that drifts noticeably but nearly always stays inside the navigator's stated allowance; a fix over a charted place or from Moray Radar corrects it; a one-button stopwatch counts simulation time.

Thirty seeded 15-minute flights at 200 m/s stayed inside the allowance more than 95% of the time and never beyond one and a half times it. All error sizes are provisional. User verdict pending.

## E20.1, E12.3 · Attacking the cruiser and theatre tension · 2026-12-29

Pass condition: the player can aim at and bomb the Soviet cruiser; hits on any ship last between flights and older saves still open; shadowing leaves tension alone, an attack raises it sharply with radio and Phantom reactions, and it eases with time.

The cruiser joins the targets the bombs are resolved against, with the same slow, burn and stop stages. A long hull is hit along its length. Tension is one number fed only by near misses and hits, with three alert states that step down later than they step up. Tests cover hull hits, aiming, saving, old and damaged saves, repairs, easing and an early Phantom patrol after an attack. All figures are provisional. User verdict pending.

## E19.1 · Ships flood, list and sink · 2026-12-29

Pass condition: a ship's speed, fire, list, trim and depth follow from how many bombs hit her and where; more hits than her pumps can handle sink her; a sunk ship leaves the radar picture and stays gone in later flights until replaced.

Damage is plain state stepped with the ship, so it saves and does not depend on drawing. Tests cover each stage, the report, and saving a sunk ship. Loss of way, fire and settling were seen once in software WebGL2; the final plunge was not watched. All figures are provisional. User verdict pending.

## E13.1 · Damage to the player's aircraft · 2026-12-29

Pass condition: damage has causes the player can understand and avoid, changes how the aircraft flies, never makes it impossible to hold level, and leaves an undamaged aircraft's flight exactly as it was.

The flight model reads five numbers: wing, drag, engine, controls and leak. Tests cover each effect, the worst case held level, bombs dropped from 200 and 1,000 ft in a real session, overstress and hard landings. Feel in the hand is unchecked. All figures are provisional. User verdict pending.

## E25.1 second pass · 2026-12-29

A check on real hardware found the fixed marshals hard to see from the cockpit and the guidance line hidden there. One marshal now walks ahead of the nose, within the canopy's view for about nine tenths of simulated taxis and through the sight glass for about two thirds. By the same measure, the fixed marshal in charge was in view for about a quarter. The line shows in the cockpit on the deck. Steering signals follow a smooth route with a wider dead band. Ark Royal's Buccaneer leaves its approach up to 3.2 km out when the player closes from behind; a player closing much faster than a normal approach can still pass within 100 m. Launch-side crew stand at least 2.2 m outside the wingtips. User verdict pending.

## E20.2 · The cruiser shoots back · 2026-12-29

Pass condition: she never fires unless bombs hit or land near her on this flight; once attacked she is a risk that turning reduces; one setting switches her off.

Guns live with the flight, not the save, so an old attack never makes shadowing dangerous. Bursts are aimed at where a steady course would take the player. In 60 simulated 40-second passes at 1,500 m, most steady ones were damaged and far fewer weaving ones. Sources cover the armament only; the rest is provisional. User verdict pending.

## E25.1 third pass · 2026-12-30

A second check on real hardware found the marshal let a gently steered aircraft go off the bow, and gave a call at the shuttle that could not be followed. The marshal now looks along the aircraft's path and calls stop while a full turn at a crawl still fits. In sixty simulated taxis with steering from a quarter to full and delays up to 0.8 s, none left the deck; all thirty that did as told reached the catapult. A parked aircraft used to creep about 3 cm a second in the wind and turn as the ship did; it now holds still. User verdict pending.

## E13.2, E20.3 · Crashes end the flight, and gunfire is noticeable · 2026-12-30

Pass condition: hitting the sea or ground the wrong way ends the flight with a clear choice to restart, and being shot at is plain in chase and cockpit views without changing how dangerous she is.

A check on real hardware found the aircraft sliding inverted on the sea, and shell bursts in view only 6 to 10% of the time under fire. Tracer (cosmetic, never hits) now passes the aircraft, real bursts are heard and shake the view. In simulated steady passes something is in view ahead about 76% of the time on a full pass and over 90% flying away; the gap is while she is abeam. Gun range, rate and accuracy are unchanged. The crash, tracer and flames were seen in software WebGL2; the sound has not been heard. All limits are provisional. User verdict pending.

## E11.4 · Threat-first radar controller · 2026-12-30

User report: "the radar folk aren't helpful. they only announce friendlies!"

Cause, measured over 30 simulated ten-minute flights in six new and saved worlds: every flight at 1,000 ft had unidentified calls (156 in all, against 34 friendly ones), but every one was silent, because its phrases had never been recorded. All the friendly calls were voiced. At 200 ft only one flight in 30 had an unidentified call, since the radar could not see the player and gave up. The number of Soviet visits was not the problem and is unchanged.

Moray Radar now reports only aircraft and ships that are not friendly: bearing, range, height in thousands of feet ("angels"), heading and an intercept steer. Updates follow movement, at most one a minute, less often for ships and named contacts. A listener below cover gets positions from Lossiemouth. Contacts from an earlier flight are given again as updates. Friendly announcements are gone; collision warnings stay. Patrol check-ins are every 15 minutes instead of 7. Repeat of the measurement: threats in 30 of 30 flights at both 200 and 1,000 ft, first after about 20 seconds, no friendlies. All 29 unrecorded phrases now have takes. Spoken digits take 0.6 to 0.9 seconds each, so updates leave out an unchanged height or heading and a steer close to the bearing goes unsaid. A full first report still lasts up to about 18 seconds. User verdict pending.

## E20.4 · Cockpit warnings under fire · 2026-12-30

The user reported that being shot at did not register except in outside views, with no cockpit alarms.

Pass condition: from the cockpit alone the player knows they are being tracked, shot at or hit, from where, and what was damaged; watching her stays silent.

The radar warner (ARI 18228, rear cockpit, sourced) buzzes before the first shell; lights, captions, tones and wording are provisional because no Buccaneer source was found. Lights and captions were seen lit in software WebGL2; the sounds have not been heard. User verdict pending.

## E03.2 · Sea flicker past the map edge · 2026-12-30

The user reported awful flickering when flying out to sea towards the edge of the map, and expects the sea to go on more or less for ever.

Pass condition: no dark patches, visible edge or flicker over open sea past the mapped area, low or high, in both regions, with the coast and frame rate unchanged.

Past the mapped area the outer ground carried a seabed 0 to 4 m under the sea, too close for the depth buffer. It broke through in dark bands that moved with the eye. Open sea now has no bed there, as was already the rule inside the map. On an M2 Pro in Chrome, pixels that jump between two near-identical views at 1,000 m, 10 km past the edge, fell from 2.0% to 0.12%, against 0.10% near the coast. Views stay clean to 1,400 km in WebGPU, and to 125 km in WebGL2 at up to 11,000 m. Flights across the north and east edges held 60 fps. Beyond about 800 km the airframe itself starts to look slightly rough from rounding. The generated land past the edge still meets the mapped land in blocky steps. User verdict pending.
## E06 · Navigator voice and wording · 2026-12-30

Pass condition: the navigator speaks whole natural phrases in a voice no radio station has, repeats itself less, and says the being-shot-at and damage calls aloud.

301 lines recorded with the Piper VCTK voice (speaker p287). `src/navSpeech.ts` turns heading, range and time tokens into recorded phrases and rotates alternatives. Headings are spoken exactly, ranges rounded, captions exact. Speech is decoded at 22.05 kHz, so the longer bank takes about the same memory as before. Light headset sound only, no radio effect. Tests cover every heading and range and that every line has a take. User verdict pending.

## E06 · Navigator through an oxygen mask · 2026-12-30

Matt asked for the navigator to sound like an intercom through a flying mask, more like a radio but different from the other voices. `createIntercomBus` and `scheduleIntercom` in `src/radioAudio.ts` do this at playback: narrower band, hollow mask resonance, light overdrive, and a breath after each call. No static or squelch, which stay with the radio stations. Words start at once, so warnings are not delayed. Recordings are unchanged. User verdict pending.

## E01.3 · Cockpit gauge layout · 2026-12-30

The user reported that the engine gauges look cut off by the canopy and the gauges on the dash do not sit well.

Pass condition: from the resting eye at 16:9 and 16:10 every dial is whole, the coaming cases sit on the coaming with clear gaps, and the engine cluster is evenly spaced.

Cause: the pressure-gauge case was set by the coaming's surface height, not by the edge the pilot sees, so its base sank behind the coaming and its right end ran towards the canopy bow. The clock was overlapped by the sight's foot and leftovers of the source model's gauges showed around the dials. `coamingCase` in `src/shroud.ts` now seats each case on the visible edge; the dials stay upright. `src/cockpitGauges.test.ts` checks clearances (characterisation, not sourced). Positions were fitted by eye, not to a Buccaneer drawing. [Before and after](evidence/E01.3-gauge-layout.jpg), checked in software WebGL2 only. User verdict pending.
## E07.1 Choose a runway (2026-12-30)

The user asked to choose runways at airfields when landing.

Pass condition: in flight, with keyboard, mouse, touch or a controller, the player picks any runway end at either airfield, and the guidance, navigator, map and tower follow it, while the Phantoms stay clear.

Tests fly finals to all four Lossiemouth ends from every 20 seconds of a Phantom sortie. They found an inbound pair passing 23 m from a player on 28, so the pair now passes 300 m higher. Menu, number keys, the 9 key and the tower menu were tried in headless Chrome, and the touch list was seen on a phone-sized screen. No controller was tried. User verdict pending.

## E07.2 Radar talk-down (2026-12-30)

Pass condition: a pilot who sees nothing and only follows the controller arrives at decision height on the centreline and glidepath, for every runway, from anywhere in range.

A simulated pilot who reacts two seconds late, holds headings half a degree off and descends 12% too fast or too slow was flown from seven starting points to all six runway ends. Every one of the 42 reached decision height within 25 m of the centreline and 12 m of the glidepath, and never came within 150 m of the ground before final. From 240 random starts all got down, two of them at the second attempt. The simulated pilot has simple turning and no wind, so a person in the full flight model will do worse. Wording and tolerances are provisional and no period source was checked. No voice yet. User verdict pending.

One talk-down flown at normal speed on real hardware ended accurately at the second attempt (5 m off line, 2 m above the path). The first was sent around: no speed was asked for, the descent and clearance came while still turning, and one turn took four headings. All of that was changed, and the changes have not been flown on real hardware.

## E01.3 · Gauges inside the windscreen · 2026-12-30

After flying the first layout the user reported that the engine gauges still conflict with the canopy, "looks like half sit outside the glass", and asked for real cockpits as a guide.

Pass condition: every corner of every coaming case is inside the windscreen surface, and every dial is still whole from the resting eye.

Measured: the pressure-gauge case ran about 6 cm through the starboard side pane, roughly half its width. The first pass had only checked the view against the canopy frame, not the glass. The museum photographs in `references/` show the pressure gauges low on the starboard curve of the coaming, close to the pilot and just inside the glass, so the case now stands about 5 cm further aft, is shallower and carries slightly smaller dials; the timer and radar altimeter closed up to make room. `src/cockpitGauges.test.ts` rebuilds the glass surface from the same points as the game and checks all case corners. Checked in software WebGL2 only. User verdict pending.

## E07.2 follow-up (2026-12-30)

After the merge of PR #83 the navigator speaks the chosen runway with its recorded takes, and the talk-down lets a slow turn finish before giving another heading. A second talk-down on real hardware had shown a new heading part way round a turn and one said twice. An approach not lined up by about 3.8 NM is now broken off, because the descent would start too late. In 240 random simulated starts all got down, three at the second attempt.

## UI · Phone captions and the AI contacts panel · 2026-12-30

The user reported that radar call text takes over the screen on a phone, and asked for the AI contacts readout to go now that there is a map.

Pass condition: on a phone in flight, radio and navigator text is at most two short lines, touches no control, and loses no words; the AI contacts panel, button and marker are gone and MAP is still offered.

`src/captionPages.ts` splits a call into pages shown in turn while it is spoken. The large "Request air picture" panel is being replaced separately. `airContactOverlay.ts` and `?contacts` are removed. Checked in headless Chrome at 844x390, 667x375, 640x360, 390x844 and 360x740 for size and overlap. Not checked on a real phone; user verdict pending. The panel showed every aircraft's true position; the map shows only what has been reported.

## E11 · Two-way radio and comms menu · 2026-12-30

Matt asked for a comms menu that is easy to navigate and triggers two-way calls, with replies at the top and routine acknowledgements spoken automatically.

- `radioTraffic.request` puts the player's calls on the shared channel: air picture, landing clearance, position of Sabre, Mariner and Watchman, and answers to calls.
- `src/radioReplies.ts` decides which calls need a decision (contact report, traffic, cease attack, go around) and which the pilot acknowledges alone.
- Replies are words only. "Investigating" stops repeat questions about that contact; nothing else changes.
- Stations with nothing to ask of them are left out of the menu: both ground stations, Ark Royal, Sabre Two and Lance One.
- All 157 missing lines are recorded, including the runway and talk-down calls from E07.
- The menu was tried in emulated phone sizes, upright and on its side. Not tried on a real phone.

## UI · Phone layout on the deck · 2026-12-30

The user reported from an iPhone that the marshal could not be read and "the whole screen is in conflict". Their screenshot showed the guidance box stretched down the screen, because a desktop rule set its top and a phone rule its bottom, and buttons drawn over its text.

Pass condition: at iPhone and small Android sizes, with the notch and Safari's bars, both ways up, no text or button overlaps another, and the marshal's line is clear of the sight.

`src/touch.css` now gives each item one place: instruments, pause and VIEW on top, crew buttons below, then guidance or warning, radio and navigator in one column between the side controls. On the deck, SINGLE and an unusable ATTACH CAT are hidden. Checked at eleven sizes in headless Chrome with simulated safe areas and the longest texts. An open menu still covers what is under it. Not checked on a real iPhone; user verdict pending.

## E12 · Who deals with an unknown contact · 2026-12-30

Matt asked why a Buccaneer was told to intercept while the Phantoms were scrambled, and proposed: radar scrambles the fighters first, then asks the player to investigate and wait for Sabre.

- Aircraft: the theatre scrambles as before. The first call says "Stand by". Once Sabre is sent, the player is asked once to investigate, only if they can be there at least 30 s sooner. Otherwise they are told to keep clear.
- "Investigating" brings steers and updates. After the player's sighting report, radar tells them to stay and passes the identity to Sabre. Sabre calls when alongside and releases the player.
- "Unable" ends it: "Leave it to Sabre", with fewer updates and no steers.
- Ships stay the player's job: "Investigate", with a steer.
- The player's replies never change whether the Phantoms go. Scramble time and speeds used in the comparison are estimates.

## UI · Only the phone controls needed now · 2026-12-30

The user reported that the on-screen controls get in the way on a phone, that there are "too many" buttons along the top, and showed a radio caption across the aircraft.

Pass condition: fast and clean, a phone shows only COMMS, MAP, WEAPONS and AIRBRAKE besides stick, throttle and trim; every other control is at most two taps away; nothing overlaps; outside views keep text off the aircraft.

`src/phoneControls.ts` decides when gear and flaps (slow, or out) and the hook (near or returning to the ship, or down) show. WEAPONS opens SINGLE/RIPPLE, BAY and RELEASE; choosing a strike opens it. ALL CONTROLS behind ••• shows everything. Fixed buttons keep their places. Speeds and distances are provisional. Checked at ten phone sizes in headless Chrome. Desktop unchanged. User verdict pending.

## E09.3 · Missions on the map · 2026-12-30

Matt reported that missions and the map duplicate each other, that the navigator's targets do not match the contacts to intercept, and that the old training contacts are obsolete except as training.

Pass condition: missions are chosen in one place; a contact reported by Moray Radar can be made the navigator's target, and map, mission line and voice agree on its reported position; practice ships appear only in a training flight.

The mission button and its menu are removed. `src/missionChoices.ts` lists tasks from the navigator's plot. Ships are offered to investigate, aircraft only to steer to, after Matt pointed out that intercepting aircraft is the Phantoms' work. The cruiser is steered for by her last report until within 2 NM. On a phone held sideways the map tools stand beside the chart, which is about 147 px high instead of 103 with the mission row. Checked in headless Chrome at 844x345 with touch and 1280x720 by reading the page, without captures. Not checked on a real phone; user verdict pending. Practice ships still sail as ordinary shipping in normal flights.

## E20.3/E12.5 · Orders from the world · 2026-12-30

Matt asked for more roadmap steps; this is the first of the coordinator's list.

Pass condition: with no mission chosen, the running theatre gives the player a task about a contact it has found; the player can accept, refuse or ignore it; the outcome changes the theatre and when the next order comes; an unfinished order survives a save.

`src/orders.ts` is a pure step called by `stepTheatre`. The first report of the ship serves as the order to find her, so it is not said twice. Orders use true distance to the ship, standing in for the Nimrod's view. Tested in the running theatre with the Nimrod's own radar finding the cruiser. Refusing or leaving costs the ship's track, not tension, because the other side cannot know the player refused. All figures and the consequences are the agents' choices. Orders to attack are not included. The direction Matt approved the same day puts them in E12.6. User verdict pending.

## E17.2 (first part) · Real calls during an exercise · 2026-12-30

Pass condition: during an exercise, a real call says that it is real before asking for anything; accepting sets the exercise aside and it comes back once, by itself, when the call is over; declining leaves it running; nothing is asked on the way home.

`exercising` in `src/morayTheatre.ts` lets orders through and `hail` in `src/radioTraffic.ts` adds the words. `followCall` in `src/orders.ts` decides when a call is over; it waits out the ten seconds between naming the ship and the order to shadow her. An unfinished order is no longer saved. Unit tests run whole interruptions in the running theatre. User verdict pending.

## UI · Clear stages and endings · 2026-12-30

Matt, after flying: "it's hard to know when a mission is completed exactly when making contact with a bear or a ccruiser", and "seeing it on the map".

Pass condition: for the Bear and the cruiser, the player is told what is still wanted, the moment it counts, and an end that says the job is done and what comes next; the same in the cockpit, outside, on a phone and on the map.

The likely cause: the mission line was hidden in the desktop cockpit, and nothing ever said a job was over. `src/callStatus.ts` works the stages out and `src/taskStatus.ts` shows them. Steering for a stranger without being asked is a job too.. User verdict pending.

## E20.6 · First exercise · 2026-12-30

Matt wants most flying to be exercises treated as if real, "almost blind", with real calls interrupting them; exercises do not move tension.

Pass condition: one exercise runs from tasking to debrief in the saved world; the tasking does not give away the position or the surprises; the target can be bombed and is unmistakable before release; it can be set aside for another task and resumed at no cost; tension is untouched.

`src/exercise.ts` is plain data and pure functions. The hulk is in `stores.others` but never registered as a ship, so the theatre, radar and guns do not know her. Being set aside is read from the chosen task, so a real call only has to assign its own task and give back `exerciseTask` afterwards. Unit tests fly whole exercises by placing the aircraft; headless Chrome checked the tasking, setting aside, resuming, a loss, the debrief and the next exercise. A complete flight with bombs and a landing has not been flown by hand. User verdict pending.

## UI · Start menu · 2026-12-30

Matt asked for another look at the game menu, and for it to be "visually appealing and in keeping with a 1972 Cold War feel".

Pass condition: one tap returns to the lasting world with the last start, load and weather; nothing chosen on the in-flight map is repeated; on an iPhone held sideways everything fits without scrolling.

`src/flightMenu.ts` holds the choices: an exercise (the default) or free flight, three starts in the one lasting world, and the remembered last flight. Matt ruled out a separate practice page: exercises are the daily work, with real calls as interruptions. Practice ships and the Glens stay reachable by link. Matt rejected the first, flat look: it should be "like a realistic 70s Manila briefing doc and a set of real paper charts", with "grime and vignette". It is now a rendered manila folder on a desk, with folded charts printed from the game's own map data and a typed sheet; see `docs/asset-pipeline.md`. Special Elite (Apache 2.0) and Oswald (OFL) are bundled from `@fontsource`. Checked in headless Chrome at eight sizes from 1280x720 to 390x664; at 568x320 the choices scroll. Not checked on a real phone; user verdict pending.

## E12.7 · Soviet forces with their own plans · 2026-12-30

Matt: "More bothered about the independence and unpredictability of the Soviet forces."

Pass condition: with no player, Soviet tasks start, change and finish; different seeds develop differently and the same seed repeats; the cruiser and Bear respond to how they are met; afterwards the menu says what happened and why.

The Bear chooses among four aims and the cruiser among four. The cruiser left her fixed circle for a steered course, tested for land and other ships. Two to six hours of their activity pass between flights without moving the world clock. Matt agreed three measures the same day, and that response time feeds confidence but never lowers trust. Encounters get one verdict each. The amounts, odds and times are the agents' guesses. In simulation, 40 worlds over six gaps gave confidence from 0.49 to 0.73 with no player. Not done: warnings, first fire and the skirmish (E12.6), a radio call when shadowing makes her leave. User verdict pending.

## E03.3 · Even frame rate while the ground builds · 2026-12-30

A small stutter was traced to whole ground tiles being built in one frame as the aircraft flies.

Pass condition: over two minutes at 600 m and 210 m/s on an M2 Pro, no more than two frames over 25 ms, with the finished ground unchanged and no slower to appear at the start of a flight.

`rebuildChunk` in `src/worldView.ts` is now a job that `src/frameSlices.ts` runs for about 2 ms a frame. The old tile stays in view until the new one is swapped in whole. A job is dropped if the aircraft no longer wants it. While ground first loads, whole tiles are still built. More than five tiles waiting raises the time allowed; twelve or more builds whole tiles again, because at a quarter of the processor speed a fixed 2 ms left more than 200 tiles waiting and coarse ground under the aircraft.

Frames over 25 ms in 120 s, headless Chrome on the Mac: Moray 24 to 28 before (worst 61 to 101 ms), 1 after (28 ms). Glens 190 before (worst 91 ms), 1 after (25 ms). At a quarter speed over the Glens the backlog peaked at 14 and cleared. Finished tile geometry is identical in both regions. A real phone has not been tried.

Satellite pictures were drawn from the tile's corner although terrain posts start half a cell in, so on Moray they sat about 25 m north-east of the buildings. `paintGround` now moves them back; the last half cell on the far edges is stretched. The offset was found and measured by the Kinloss and Inverness work (about 25 m to within 5 m on three tiles). User verdict pending.

## E08 · Inverness, and taking off from Kinloss · 2026-12-30

Matt asked for more roadmap steps; the project coordinator picked Kinloss and Inverness as usable fields. Kinloss could already be landed at.

Pass condition: Inverness as it was in 1972 can be chosen, landed on and taken off from like the other fields; both can be a start.

Runway 06/24 is 1,673 m, before the 1974 extension, placed from the published 05 threshold. Pavement is traced from the satellite tile after finding that the tiles are drawn 25 m north and east of the grid; mapped buildings on five tiles and the published runway ends agree on that offset. In the flight model a loaded take-off leaves about 830 m and a hands-off landing stops with about 400 m left. The talk-down lost contact west of Inverness because its aerial was at Lossiemouth, so it now sits at the field in use. Sources and inferences: docs/airfields.md. User verdict pending.

## E20.5 · Harder to hit, especially low · 2026-12-30

The user found it very easy to get shot and asked for it to be harder, at least at low level.

Pass condition: getting away low is far safer than high at every height down to the sea, high flight stays a real risk, and climbing back lets her find you again.

Cause found: bursts aimed below the sea were lifted to 5 m, so they gathered where a low aircraft flies. Straight escapes at 200 m/s for 50 s after an attack were hit in 84% of 200 runs at 15 m, against 44% at 300 m. Those shells now splash harmlessly. Sea clutter shortens her tracking range and widens her spread below 150 m, and her basic spread is a little wider. The same runs now give 2% at 15 m, 4% at 60 m and 28% at 300 m. Her radar horizon is well beyond gun range, so clutter does the work. All figures are provisional. User verdict pending.

## E26.1 · Three kinds of exercise, with results · 2026-12-30

Pass condition: at least three kinds of exercise play differently, the briefing does not give the surprises away, and each ends in a debrief with a result still there next flight.

Tain range and an attack on Ark Royal as the enemy join the search for a hulk. Unit tests place the aircraft through each kind, its surprises, setting aside and saving. Headless Chrome checked the first call of both new kinds, a loss on the range, the debrief and the saved result. One picture confirmed the range marks. No one has flown a complete range or attack sortie, so difficulty is a guess. New wording is captions only.

## E26.1 (second part) · The state of the world shapes exercises · 2026-12-30

Pass condition: the same kind of exercise generated from two different states of the world differs in more than position; no kind is ever ruled out; the crew are told why in words; a finished exercise moves trust once and never tension or confidence.

`termsFor` turns tension and trust into a standard and a distance, and `kindOdds` turns all three measures into odds. Reports, search time, aims and surprises follow the standard. A numbered link always uses the usual terms, so it repeats exactly. All 504 tests, typecheck and production build passed. Every threshold is a guess; nobody has flown it.

## E06.6 · Radar talks to other aircraft · 2026-12-30

Pass condition: on an ordinary flight more of radar's calls are to others than to the player, they answer, and none asks the player for anything.

Six simulated half-hour flights (three seeds, at 100 m and 900 m): 72 to 80% of radar's calls went to the player before, 11 to 31% after. The radio is in use 20 to 29% of the time, up from 14 to 17%. The cooldowns are guesses to be judged by ear. Not flown by anyone.

## E07.3 · Landing on Ark Royal and taxiing in · 2026-12-30

Pass condition: from anywhere within 30 NM, doing only what the ship says brings the aircraft to the wires; after any landing the player can taxi in and park before the debrief.

Sixty simulated approaches from random places, headings and speeds: none waved off, all within 8 m of the line and 7 m of the slope at 250 m. The trimmed approach start flown by the real flight model is talked to a wire with no wave-off. These used a simple simulated pilot, not a person. Tolerances and wording are guesses.

## One layout for the flying screen · 2026-12-30

Pass condition: one line for the job, one place for voices, a small map by default, and no two items overlapping on phone or desktop.

Headless Chrome measured every on-screen item for overlap in the chase and cockpit views, airborne and on the deck, with two people talking at once, at 844x372, 740x325, 390x700, 1280x720 and 1000x620. Left over: on the shortest phone held sideways, the job line can touch the corner of the small map; the TAP FOR SOUND button, gone after the first touch, can cross a caption. Not tried on a real iPhone or flown by anyone. Which items are hidden, and when, is the agent's choice.

## E13.1/E19.1/E20.2 · Harder to damage the Buccaneer, easier to damage a ship · 2026-12-30

Matt, after flying: "it seems very easy to damage the aircraft - bombing a ship hurts me more than the ship, and turning hard rips the wings off!"

Pass condition: a full-stick turn never bends her, including with take-off trim left on; a sustained overload does, after a visible warning; a level drop at 200 ft is free of her own blast; a bomb hit on the cruiser gives time to get clear.

Causes found: (1) own blast reached 150 m while the ship exercise orders the player below 500 ft, and every bomb of a stick added up; (2) damage began at 6.5 G, but full stick with take-off trim left on reaches 8 G at about 560 kt, costing over a third of a wing in one turn, and nothing healed or warned. Now: blast 45 m, nearest bomb only; strain above 7.5 G must build up to 2 G-seconds, with OVER-G on the existing warning line; shells do 40% less; the cruiser is silenced for 20 s by each hit, stops at three and sinks from four. All figures are provisional game values. Not flown by anyone.

## E12.6 · First skirmish with the cruiser · 2026-12-30

Pass condition: a fight can start from either side, always after a warning when the player's flying is the cause; weapons are released by radio; either side can break off; losses and tension outlast the flight; an attack with leave is not punished and a provoked one is.

Checked by unit tests, by the running theatre in tests, and in headless Chrome, where a Soviet-started fight interrupted an exercise: the line changed from EXERCISE to REAL, the call opened with "no duff", and answering Engaging changed the target to the cruiser. In 1,000 simulated runs of a player staying 500 m away and never leaving, she fired after a median of 93 s on a calm day and 33 s at tension 70; fights lasted a median of 85 s. All amounts are the agents' guesses. Limits: cruiser only, the Nimrod is never hit, and the Soviet voice is an American speaker. User verdict pending.

## E12.6 Lasting losses · 2026-12-30

Pass condition: what either side loses in a skirmish is missing from the saved world for several flights; the menu, the radio and what Command asks for all show it; the player always has an aircraft; old saves still open.

Checked by unit tests, including 14 saved flights in a row where the menu and the flight had to agree each time. In 300 simulated fights with nobody helping, she shot the Nimrod down in roughly a third; with a player within 5 NM, never. All amounts are the agents' guesses. Limits: only the Nimrod and the player's Buccaneer can be lost, and no shells are drawn around the Nimrod. User verdict pending.

## E27.1 Operations room · 2026-12-30

Pass condition: the menu looks different after a quiet spell and after an incident, without meters; one tap still starts a flight; readable on a phone.

Checked by unit tests and in headless Chrome at 1440x900, 390x763, 844x390 and 320x568, on two made-up worlds and one saved world, whose hours between flights were lived once and not again on reload. At 320x568 the starting places need scrolling, though the button to fly does not. Not seen on a real phone. All 551 tests pass. User verdict pending.

## E06.7 Patrols report their own contacts · 2026-12-31

Pass condition: on an ordinary flight the patrols give at least 70% of contact reports to the player, and the radio is no busier than before.

Checked by unit tests and by four simulated 30-minute flights. Calls from Moray Radar, Watchman and Mariner went from about 51, 10 and 14 to about 26, 27 and 22. Airtime stayed about the same with the recorded lines: 33 to 35% before and after. Limits: Watchman's radar range is a guess and ignores sea clutter. User verdict pending.

## E15.1 Flyable Phantom, first part · 2026-12-31

Pass condition: chosen from the menu, the Phantom takes off, handles, lights reheat and lands; it does not fly like the Buccaneer; the Buccaneer's flight does not change.

Checked by unit tests, by a fixed Buccaneer flight whose state hashes the same before and after, and in headless Chrome on the runway, in flight, on final approach and in the cockpit. The simulated Phantom leaves the ground in 563 m with reheat and 1,158 m without, reaches Mach 1.91 at 40,000 ft (published: 1.9) and approaches at 140 kt. Thrust lapse, drag, inertias and control figures are estimates tuned towards the published speeds, so agreeing with them is not independent evidence. Limits: no radar, weapons, exercises, orders or carrier work; US paint; flaps, ailerons, rudder and airbrakes do not move. User verdict pending.

## E15.1 · Phantom front cockpit · 2026-12-31

The player Phantom has a front station model with a raised radar surround, a nested round recess, two side consoles, a framed windscreen and canopy, seat and animated flight controls. Matt's front-view photographs and the XV591 walkaround guided the shape. The working instruments and warnings use their existing data and dial code; the eye is still the point set by the player exterior. The Phantom sight draws a ring and dot instead of the Buccaneer strike format. The empty radar mount has a documented 164 mm opening and 95 mm usable depth.

[Desktop and touch-layout views](evidence/E15.1-phantom-front-cockpit.jpg) show the sightline in Chrome at 1280 × 800, 844 × 390 and 390 × 844. The station geometry uses 9,340 triangles in 21 batches and no texture downloads. Typecheck, production build and 573 tests passed, including the radar-volume check. Physical phone frame rate and the user's visual verdict are open.

## E15.1 · Phantom radar, missiles and scramble · 2026-12-31

Pass condition: called by Moray Radar as Falcon One, the player takes off, finds and identifies the Bear on their own radar, sees it off and is released; the Buccaneer's calls and missions do not change.

Checked by unit tests, by simulated interceptions run through the theatre, and in headless Chrome: the scope in the front cockpit, a lock on the Bear, the navigator's warning, a Sparrow launch, the hit and the controller's rebuke. The browser fight used a temporary start beside the Bear, not a whole flight from the runway. All ranges, times and odds are the agents' estimates. Limits: nothing may properly be shot at yet; only the Bear is intercepted. User verdict pending.

## E15.1 · Royal Navy exterior on the player's Phantom · 2026-12-31

The player's Phantom loads the same XT869 model as the computer-flown pair. The stick, pedals, flaps, airbrakes and gear move its surfaces and doors through `phantomPose`. Wheel positions, shadow, nozzles, wing tips and outside eye point follow the new model. Tanks, pylons and missiles are separate nodes. Unused textures are gone and the missiles' 4096-pixel sheet is reduced, so the file went from 7.8 MB to 4.2 MB. The computer-flown pair's tailplane moved the wrong way in a climb and now follows the pitch. The cockpit's screws and rails no longer glare.

Checked by unit tests and by views of the model in six poses, in headless Chrome. Not flown by the user, and not run on a physical phone. The first version of the model had its legs 1.1 m too close together; the main legs moved 0.75 m aft and the nose leg 0.3 m forward, which shortened the airbrakes.

On a sideways phone the Phantom's guidance line sits beside the instruments and voices sit on the bottom edge, so neither covers the horizon or compass. Phones under 780 pixels wide move only the voices.

2026-12-31, E15.1 combat air patrol: `src/airPatrol.ts`. A station 8 NM north-east of Ark Royal or of the Nimrod's patrol, 15 minutes, with interceptions offered to the player there. In simulated flights a call came within 15 minutes on 12 of 12 first flights in a new world and 20 of 40 later ones. Checked by unit tests, simulated patrols and one headless Chrome run of the link, the map choices and giving the patrol up. Not flown by the user.

2026-12-31, F11.4 deploy order: Render built before the R2 upload finished, so deploys that changed assets fell back to local copies. A Render build now waits up to 8 minutes for its release marker (`scripts/asset-release.ts`), and the sync runs on any `public/` change. Build checked with a stubbed marker (arrives late, never arrives); not yet observed on Render.

## E15.1 Practice interceptions, with E15.2 part two · 2026-12-31

Pass condition: in the Phantom, an exercise sends friendly aircraft to be intercepted, a simulated shot is scored on range, lock and position in the debrief, nothing leaves the aircraft, and no real aircraft can be fired on by mistake for it.

Checked with a simplified pilot flying whole raids through the real radar, trigger and exercise: Sparrows stopped three of three in about six minutes, Sidewinders three of three in about eight, and two of three when the raiders turned away. Limits: that pilot is a point that turns well, not the flight model, so how hard it feels is unknown. A head-on Sparrow is the easy way whenever it is allowed. User verdict pending.

## E15.1 · Closed Phantom front station · 2026-12-31

Matt found the first front station's layout acceptable and its construction unconvincing. The revised station follows the FG.1 references and the player's current canopy and forward skin. The old exterior cockpit fittings are cut from the pilot copy. The new inner windshield frame, sill seals, angled liners, latches, aft bulkhead and stepped instrument carriers make a continuous enclosure. Claude's active radar is still mounted to the original 164 mm by 95 mm recess, and both eye transforms keep their prior values.

[Research and sources](research/2026-12-31-phantom-cockpit-enclosure.md) record the areas fitted against the licensed model and the XV591 photographs. [Comparison](evidence/E15.1-phantom-enclosure.jpg) includes pilot-eye, side and touch views with the live scope. Typecheck, production build and 586 tests passed. The enclosure test checks forward, side, aft and radar rays. Physical phone frame rate and Matt's visual review are open.

## E15.1 · Phantom windscreen, reflector and panel · 2026-12-31

Matt's second review found the windscreen silhouette, the unsupported reflector and the sparse panel still missed the photos. Replaced the fixed windscreen with a gasketed bow and three fitted panes, built a cradle for the shorter reflector, and regrouped the flight, engine and switch faces against both photographs. [Six-sector audit](research/2026-12-31-phantom-cockpit-sectors.md) and [matched game views](evidence/E15.1-phantom-windscreen-and-panel.jpg). The production build and all 593 tests passed on the current main baseline, including physical reflector support, clear forward view and the radar mount's keep-out volume. User visual review and phone hardware performance are open.

## E16.2 · Soviet Badger · 2026-12-31

A Tu-16 now visits as well as the Bear, with its own crew, aims and rests in `src/sovietForces.ts`. Radar reports it as unidentified, and the calls, job line, signals, log book and save all know which type it is. Tracing whole simulated flights showed a Badger reaching 22 NM from Lossiemouth while the only Phantom pair flew home from the Bear, so a pair can now be sent on to a second contact once it is clear of the first. The [model](../public/models/CREDITS.md) is CC0, checked against the author's listing, with the undercarriage removed.

Tests cover its route, its timing over 30 simulated hours, sea clearance, naming, the second mission, old and new saves, and being shot down. The model loaded in the full game with software WebGL2. Heights, speeds and timing are game values. User flight pending.

2026-12-31, E14.1 navigator's seat, first version: a pilot who flies ordered course, height and speed (settles within 1.5°, 12 m and 12 kt in simulated flights, and clears a 700 m hill when told to stay at 300 ft), attack passes that hit a moving ship, and a radar with a true horizon. Checked by unit tests and headless Chrome at 1280 by 760, 844 by 340, 667 by 320 and 390 by 760. Not flown by the user, and not tried on a real phone.

2026-12-31, E14.1 the back seat's pilot obeys and answers. Matt's first flight found that he ignored height and speed orders and said nothing. Cause: a hidden safety height kept him 150 m above the highest ground in a wide fan ahead, so 300 ft over land became roughly 700 to 2,200 ft, and the status line still said he was steady. Orders up to 1,000 ft are now above the ground below. Over nine headings of the real Moray terrain at 300 ft his lowest clearance was 259 ft and his average per heading 296 to 455 ft. Slowing from 420 to 300 kt takes 12 seconds instead of 52. He answers each order aloud (81 lines). Nobody has yet listened to the recordings. Not flown by the user.

## E14.1 · Buccaneer observer cockpit review · 2027-01-01

The observer camera now renders the shared Buccaneer canopy and inter-seat shield from the rear eye. The Blender GLB adds staggered port and starboard consoles, an opaque footwell and sill liners, a circular scope hood, harness, and seat padding. It uses one baked texture. The chart, working radar and pilot orders remain in their established controls. [Matched camera sweep](evidence/E14.1-buccaneer-observer-review.jpg) and [source notes](../public/cockpit/README.md#observer-station). Exact 1972 fit, physical iPhone timing, and a live image inside the 3D scope remain open.

The observer-bow revision replaces the faceted inter-seat frame with a thin rolled Blender section, separate retaining flange and seal, flush fasteners and bolted feet. It follows the shared glazing profile. [Matched bow views](evidence/E14.1-buccaneer-observer-bow.jpg).

The smaller inter-seat blast-shield bow now has its own rolled metal frame, rubbed flange, pane seal and mounting shoes. The transparent shield uses its existing contour. [Matched rear-eye views](evidence/E14.1-buccaneer-shield-bow.jpg).

2027-01-01, E14.1 working instruments in the observer's cabin. Built on Codex's cabin (PR #134). The live radar is on its scope, two authored plates of dials, counters and lamps cover its plain switch boxes, and the chart is on a knee board that can be picked up. The dashboard is replaced by a strip of orders. Checked in headless Chrome at 1080 by 660, 844 by 340, 667 by 320 and 390 by 760, including tapping an echo on the scope to make a waypoint. Dial arrangement is our own. Not flown by the user, and not tried on a real phone.
## E01.3 · Buccaneer windscreen and port console finish · 2026-12-31

Matt wanted more weathering and hardware density in the existing pilot cockpit. The Blender detail asset adds a fastened windscreen retaining strip, opaque port sill joint and stepped console plates with selectors, toggles, lenses and stencils. The legacy throttle and instrument mounts retain their fit. [Matched browser views](evidence/E01.3-buccaneer-port-detail.jpg) show the seam covered from the pilot eye. Build and 636 tests passed. The GLB uses one 1024 × 1024 baked atlas and one primitive. Physical iPhone timing is open.

The next pass reviewed all four pilot quadrants. It added fastened windscreen saddles, a starboard sill runner and liner, port guard and conduit detail, and restrained variation and weathering on the starboard console. [Matched quadrant captures](evidence/E01.3-buccaneer-quadrant-review.jpg). The same eye, instrument layout and control animation remain in use.

The E01.3 finish check put the detailed cockpit's legacy paint closer to the authored grey and charcoal fittings and reduced heavy mottling on the old textures. The switch-bank borders now sit closer to the surrounding paint and the cream lettering remains legible. The March 1967 S.Mk.2 notes support the cockpit groupings, while the later XZ431 photographs guide material contrast and wear. Exact 1972 paint and individual stencils remain unverified. [Matched finish captures](evidence/E01.3-buccaneer-texture-check.jpg).
## E15.1 · Blender main panel · 2026-12-31

The panel review uses an original Blender mesh with bevelled carriers, separate switch and annunciator banks, screws, worn paint and baked contact shading. The GLB fits the established instrument locations and leaves the 164 mm radar bore clear. [Pilot-eye and phone-size captures](evidence/E15.1-phantom-blender-panel.jpg) and [asset notes and photo credit](../docs/phantom.md#front-cockpit). Main panel approval and a physical iPhone check are pending.

The section-by-section photo review led to a wider scope chassis, a darker and tighter centre carrier, more closely grouped port controls and an exposed radio bracket and loom. The pale finish is concentrated on the engine carrier. The exported panel still uses one primitive and one baked atlas.

## E15.1 · Blender front cabin · 2026-12-31

Matt approved the revised main panel and reported a see-through footwell. The new cabin GLB adds the coaming, both canopy hoops and sills, consoles, seat and three separate control meshes. The floor, sidewalls and bulkheads form an opaque liner. The pilot-view airframe copy drops exterior triangles crossing the liner in cockpit coordinates. [Camera sweep](evidence/E15.1-phantom-blender-cabin.jpg) shows the footwell, seat and sidewalls from the established eye. Chrome also drew landscape and portrait phone-size viewports through WebGL2. Physical iPhone timing is pending.

## E15.1 · Windscreen frame and weathered finish · 2026-12-31

Matt approved the cabin apart from the front windscreen frame and asked for more weathered metal. The revised bow uses an exposed retaining flange, recessed seal, closer fastener spacing, slimmer jambs and the port-side bracket and wiring visible in his FG.1 photo. Both Blender assets now bake edge abrasion and oxidation into their existing atlases. [Matched frame and finish captures](evidence/E15.1-phantom-windscreen-weathering.jpg). The main panel triangle positions match the approved export exactly.

## E14.1 · Back-seat talkdown speed · 2027-01-01

Matt could not slow the AI pilot enough for talkdown from the navigator's seat. The rear-seat order list stopped at 300 kt while the controller can ask for 250 kt. Added 250 kt to the order list and checked a fixed-step 420-to-250 kt flight: the pilot deployed and retracted airbrakes, reached within 8 kt of the order, stayed airborne and held the ordered height. The new 250 kt replies are caption-only until voice takes are recorded. Targeted tests, typecheck, the full test suite and production build passed; user flight remains open. The pilot still hands landing and final approach to the front seat.

The separate attack-turn report was reproduced: the existing extension took the aircraft 8.5 NM from its target. Tighter extension and bank trials reached 2.7 NM but lost reliable bomb hits; a short re-intercept stayed within 2 NM but also degraded bomb accuracy. These trials were reverted. The attack path needs a new geometry and flight-envelope design pass before claiming the two-mile result.
