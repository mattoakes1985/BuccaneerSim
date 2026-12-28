# Buccaneer Sim visual upgrade prompts

Copy the combined prompt for a coherent visual pass, or copy an individual prompt to implement a specific effect. The techniques come from the reels. The implementations below apply them to the Buccaneer’s procedural sky, PBR cockpit, sea, terrain and carrier. [Chase AI](https://www.instagram.com/reel/Dhd2o2qv9ws/) · [Noah Talks AI](https://www.instagram.com/reel/Dhc7XVkoCci/)

## Combined prompt — low-level North Sea visuals

> Improve the look of Buccaneer Sim’s low-level Moray flight with a coherent cold North Sea lighting treatment. Align the procedural sky’s brightest area, directional sunlight and sky reflections so they read as one environment. In Broken cloud, use cool diffuse fill and restrained warm direct light where it reaches the aircraft and terrain.
>
> Give the sea a low, broken path of sun glint. Use the existing PBR water, sky reflection and swell/chop normals to make the reflection sharper at grazing angles, more fragmented in Rough sea and quieter away from the sun. Make near-water crests carry a clear sense of forward motion. Use depth-dependent aerial perspective to soften distant coastline and ships while retaining the sea horizon and nearby shore. Keep the cockpit, sight and foreground clear.
>
> In the pilot view, make painted panels, bare metal hardware, dark rubber and sight glass respond differently when the pilot looks around. Use roughness and metalness appropriate to each surface, subtle material-specific normal detail where it can actually be resolved, and soft contact shadows under the coaming and around hardware. Keep dial markings readable in direct sun and shadow. Keep bright highlights detailed with restrained bloom and suitable tone mapping.
>
> Implement these rendering changes using the sim’s existing graphics paths. Preserve flight behavior and controls. Show a matched low-level pilot and chase comparison in Moray, using Clear and Broken cloud, and include a carrier-deck view to show material response and shadow contact.

## 1. Sky lighting and reflections — one believable winter sun

> Make the procedural sky, direct lighting and reflections agree on where the sun is and how much cloud covers it. In `src/main.ts`, start with the existing directional sun, hemispheric fill and `skyReflection` environment. Use the existing atmospheric lighting to give shadowed surfaces cool sky fill and sunlit surfaces a restrained amber edge. Where Broken cloud softens or obscures the light, make the direct highlight and reflection respond coherently. Compare the aircraft’s lit and shaded sides, the sea glint and the direction of a cast shadow in the same shot. If testing an HDR environment map, match its sun direction and exposure to the procedural sky and use it on the surfaces that need image-based light.

## 2. PBR and normal maps — paint, hardware, rubber and glass

> Improve material separation in the cockpit from the normal pilot position. Give painted panels a muted, broad dielectric highlight, exposed steel fasteners a tighter metallic response, rubber seals a dark diffuse finish, and sight glass a faint angle-dependent reflection. Apply subtle normal detail to appropriate surfaces such as painted trim and cast hardware, at a believable scale. Keep dial printing crisp and leave deep relief and silhouette to the mesh. Start with the imported materials and cockpit-specific lighting in `src/cockpit.ts`. Sweep the view left and right to confirm which highlights move with the light and view. If painted-in shine remains fixed in the GLB’s colour texture, correct that source material before brightening the panel.

## 3. Ambient occlusion and soft shadows — ground the cockpit and aircraft

> Strengthen short-range contact under the cockpit coaming, at recessed instrument rims, around mounting feet and where static deck hardware meets the deck. Use a subtle baked or localized ambient occlusion treatment for fixed recesses and tune the existing cockpit shadows for moving sun occlusion. Make shadow edges stay tighter where parts touch and soften across a larger gap. Localize contact to the surfaces that need it so dark panels retain readable markings. In a carrier-deck view, check that parked wheels and fittings feel planted while rails and silhouettes stay free of dark halos.

## 4. Global illumination look — believable bounced fill

> Give the cockpit and carrier deck more believable indirect light. Use the existing sky fill and environment lighting to reproduce a cool contribution from the open sky and a weaker neutral contribution from the deck or cockpit surfaces. Use local occlusion to limit fill deep under the coaming. If the existing lighting cannot reproduce the look, test baked indirect light on suitable static geometry or a localized environment source. A grey instrument housing in shadow should still show its form, and the same housing in direct sun should remain recognizably the same material. Keep the effect local enough that the entire view does not acquire a uniform tint. Treat an approximation of bounce as an approximation when describing the implementation.

## 5. Volumetric fog and aerial perspective — depth across the coast

> Improve depth on a low Moray coastal run in Broken cloud and Low mist. Use the surface aerial-perspective and cloud shading in `src/atmosphere.ts` to make far headlands recede in layers, nearby shore stay distinct, and ships fade at a rate consistent with surrounding water and terrain. Keep any low mist concentrated where the existing weather and terrain make it plausible. Keep any shafts tied to a visible cloud break and the scene’s sun direction. Preserve the sea–sky boundary and local surface cues where the weather allows them. Use `/?region=moray&bench=250&view=pilot&sea=breeze&weather=mist` to inspect the result and compare the same pose in Clear and Broken cloud.

## 6. Reflections and wave normals — sunlight with a readable water surface

> Make sea reflections and wave cues read at 250 ft and on carrier final. In the existing PBR water path in `src/worldView.ts`, tune low-frequency swell separately from fine chop. Keep the sky colour match at a grazing angle and shape the sun reflection into a narrow, fragmented streak whose width and breakup respond to sea state. Keep the normal detail anchored to the world as the camera moves. If the view alongside a ship needs a local reflected hull, test a limited planar reflection only in the cases where the water is flat enough for the reflection to read. Preserve a coherent shoreline and horizon. In motion, the near surface should supply scale and speed without a tiled pattern, shimmering highlights or mirror-like Rough sea.

## 7. GPU particles — spray tied to bow, wake and sea state

> Add restrained wind-driven spray to the bow and wake using the existing ship motion and sea-state inputs. Emit short-lived particles close to the contact with the water, with forward bow spray peeling back and finer droplets trailing downwind. Let Rough sea produce stronger bursts where the bow meets a crest. Fade and cull the particles at distances where they collapse to noise, and keep distant whitecaps in the surface shading. Check a ship at deck height and from a low fly-by. Foam should stay attached to the moving waterline and the spray should read as droplets and mist. Check both supported rendering backends if introducing a GPU particle path.

## 8. Instanced scenery — near-ground speed and scale

> Improve near-ground scale cues along the existing Moray and Glens routes with thin-instanced vegetation and small scenery where the mapped land cover supports them. Build distinct clusters from a small set of meshes, varying height, rotation, spacing and colour. Give field edges, woodland margins and runway surroundings different densities. Use distance tiers so detailed instances resolve during a low pass without cluttering the far view or creating visible rows. Keep the existing masks and terrain placement so vegetation stays clear of runways, water and deck surfaces. The near scenery should sweep past at a convincing rate and recede without popping or shimmer.

## 9. HDR bloom and tone mapping — readable highlights and shadows

> Improve the transition from dark cockpit to bright sky and sea. Tune the existing image-processing and bloom controls in `src/main.ts`. Test an ACES-style tone-mapping option if supported by the current pipeline. Match exposure when comparing operators so the result shows the difference in highlight roll-off and colour. Keep bloom small and confined to genuinely bright highlights or emissive lights. Use a sun-facing sea view and an instrument-panel view to check that glint retains detail, instrument markings remain legible and aircraft paint keeps its character. If using rim lighting to make the aircraft silhouette read against clouds, derive the rim from existing directional light or sky fill and inspect it independently of bloom.

## 10. Chase-camera motion — speed from parallax before blur

> Improve the sensation of low-level speed in chase view with the existing camera follow and the motion of nearby terrain and water. Keep the Buccaneer’s silhouette stable enough to read bank angle. If motion still feels too sharp, test mild velocity-based blur on fast external geometry in chase view. Keep the cockpit, canopy bars, sight, HUD, and instrument text sharp. Compare a level run and a bank along the coast. Speed should read from near-field parallax and the camera’s response while the horizon and aircraft remain easy to follow.

## 11. Clay diagnostic — expose what a material pass cannot fix

> Add a temporary neutral matte review view of the existing cockpit at the normal pilot eye position. Use constant lighting and compare the ordinary and neutral views side by side. Identify which blocky forms, missing depth and faceted silhouettes persist in the neutral view. Use that evidence to refine the offending geometry or choose a better asset for the affected part. Restore normal materials and preserve all markings and animation. Use this technique for asset decisions where shadow, baked colour and shape are hard to separate.

Cel shading, low-poly flat shading and isometric views are alternate art directions from the second reel. They can be used for a separately scoped stylized preview or map treatment. Subsurface scattering is relevant if a future close-up of visible crew skin actually needs transmitted light through thin areas. The pilot-view cockpit, sea and airframe materials above use different mechanisms.
