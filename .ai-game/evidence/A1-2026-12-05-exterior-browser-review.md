# A1 exterior browser review — 2026-12-05

## Observed local WebGPU views

Opened the Vite scene in the in-app browser, then used C to cycle chase, pilot, profile, plan and the new front inspection view. T placed the model at the runway start. The first version exposed an inverted wing normal: upper and lower surfaces had wrong shading. Reversing the wing triangle winding corrected that defect. Final browser review showed a single tandem canopy, swept volume wings, paired elliptical intake faces beside the nose, integrated engine ducts, a high tailplane and a longer pointed forebody. The ground chase camera was moved closer so the aircraft is larger on the runway.

The head-on view makes the large paired intakes and T tail easy to identify. The plan view shows a fixed swept wing and length/span relationship; the profile shows the canopy and nose. These are better cues than the prior paired canopy bubbles, flat wing plates and detached engine pods. The local browser reported no console errors.

At the runway start after warm-up the WebGPU HUD showed 16.6 ms median frame time and 20.8 ms 1% low. This is a short local observation, not an LOD or full-route budget. `npm run typecheck`, `npm run test` (18/18), `npm run build` and `git diff --check` are the static gates.

## Remaining visual gap

This is a hand-authored runtime mesh, not a detailed Blender/glTF asset. It has no actual cockpit interior, modelled control surface motion, normal detail, historical markings, gear bays or LOD chain. The sky and ground still look sparse. The improvement is a more specific exterior silhouette at gameplay distance; it does not meet the final DCS/MSFS visual ambition. No flight model, mission or terrain code was altered in this task.
