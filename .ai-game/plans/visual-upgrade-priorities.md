# Buccaneer Sim visual upgrade priorities

Ordered by how often the improvement is visible to the pilot, whether the existing renderer can deliver it, and likely runtime cost. The prompts for each treatment are in the [visual upgrade library](../VISUAL_UPGRADE_PROMPTS.md).

| Order | Improvement | Reason and scope |
| --- | --- | --- |
| 1 | Couple sea glint to cloud lighting | Low-level sea is the sim’s signature view. The approved Gerstner waves, whitecaps, wake and spray already do the heavy lifting. The remaining inconsistency is direct sun glitter persisting where the cloud shader dims the rest of the surface. Attenuate direct PBR highlights with the existing cloud sample while retaining the reflected sky. |
| 2 | Separate cockpit paint, bare hardware and rubber | Visible for an entire sortie. Compare the existing materials in a head sweep with the cockpit references. Adjust identified surfaces and isolate fixed highlights in the imported colour texture. Start with the material issue rather than a new cockpit lighting or geometry pass. |
| 3 | Refine deck contact shadows | Worthwhile on starts and recoveries. Target wheel and mounting contact, rail feet and deck fittings with the existing lighting or a localized treatment. Confirm contact from deck and final. |
| 4 | Improve shoreline and terrain speed cues | Add or refine sparse near-field instances where low routes lack scale. Change view-distance policy or instance detail only on demonstrated gaps and measure long frames during streaming. |
| 5 | Tune haze at a demonstrated loss of visibility | Existing atmosphere already separates ridges. Revisit if the near shore, ship silhouette or horizon becomes hard to read in a specific weather and pose. |
| 6 | Tune exposure, highlight roll-off and bloom | Compare material and lighting improvements first. Then assess whether the existing pipeline still clips sun glint or loses cockpit markings on a transition from dark cockpit to bright sky. |
| 7 | Extend spray or reflections in close views | Existing spray and environment reflections cover normal flight. Extra particles or local reflected hulls only earn their cost when they read on approaches or low fly-bys. |

A neutral clay view is an asset diagnostic for priority 2. Defer a new global illumination pass, general per-object blur, new sky assets and full-scene planar reflections until a specific visible deficit justifies their cost. The cel-shaded, flat-shaded and isometric treatments imply a separate art direction. Subsurface scattering has narrow value on close crew views.

## First implementation milestone

**Pass condition.** At the approved Moray sea angle looking toward the low sun, cloud shade should reduce the direct glitter where it reaches the sea, with the broader reflected sky, crest detail and horizon still visible. Clear weather should retain the sea already approved in [the OC1 comparison](../evidence/OC1-comparison.jpg). Check the same sea state and camera in Clear and at least one cloudy preset, including WebGPU and WebGL2.

The existing world shader has the right sun direction, surface position and cloud attenuation, and the PBR ocean already separates direct specular from the environment reflection. This is a material-level change. The current physics, sea mesh and wave textures, aircraft assets, cockpit interface and Babylon.js renderer are sufficient to make and observe it. Reuse the existing cloud-shadow lookup and visual references. The reference establishes how the clear-water treatment should read. The amount of cloud attenuation is visual tuning.

**Result.** In the [matched sea-glint comparison](../evidence/VIS1-sea-glint.jpg), the control is left and the changed renderer is right. Chrome WebGPU used the Moray chase benchmark at 55 ft with the aircraft aimed toward the sun (`east=-7000&north=16000&heading=3.49&seconds=5`). The fixture froze both sides at 5 s of simulation and hid the HUD. The control used the same shader with the new attenuation set to zero. Clear matched pixel-for-pixel in the centre water crop. Broken cloud had the clearest decrease in glitter, particularly approaching the horizon, while Low mist had a smaller change at this location. The horizon and roughness pattern remain visible. Chrome WebGL2 completed the Low mist run with no shader error. Both backends logged the existing missing favicon.

Typecheck, all 179 tests and production build passed with the existing bundle-size warning. The fixed-time capture runs establish rendering behavior. Their timings are unsuitable for a performance comparison. User visual verdict, an uninstrumented performance comparison and physical phone verification remain open.
