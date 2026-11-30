# Research Dossier — Browser rendering and visual baseline

* **Question:** Which browser rendering path best supports an original, high-fidelity low-level strike visual test while retaining a broadly usable desktop fallback?
* **Decision or experiment enabled:** Select the P0.1 renderer and define its first lighting/readability test.
* **Skill used:** game-art-research
* **Scope boundary:** Renderer and scene-presentation choice only; no asset, flight-model, or terrain-system decision.
* **Date:** 2026-11-30

## Findings

| Claim | Evidence/source | Source quality | Confidence | Design implication |
| --- | --- | --- | --- | --- |
| Babylon.js supports WebGPU and retains a WebGL implementation; WebGPU initialisation is asynchronous. | [Babylon.js WebGPU support](https://doc.babylonjs.com/setup/support/webGPU) | Primary documentation | High | Select the backend before creating the scene and provide a WebGL2 reconstruction path. |
| Babylon.js provides PBR, HDR image-based lighting and bloom in its documented feature set. | [Babylon.js specifications](https://www.babylonjs.com/specifications/), [PBR introduction](https://doc.babylonjs.com/features/featuresDeepDive/materials/using/introToPBR) | Primary documentation | High | Use PBR materials plus restrained bloom/exposure for the initial cinematic visual bar, not unbounded post-processing. |
| A flight-sim art test must be judged at the gameplay camera and test silhouette, values, atmosphere, motion and asset cost. | `ai-game-build-harness/skills/game-art-research/SKILL.md` | Project process guidance | High | The test scene uses a chase/low-level camera, an original strike-aircraft proxy, layered haze and navigation landmarks rather than a close-up asset viewer. |
| Browser rendering quality is constrained by frame-time and backend; it cannot responsibly promise native DCS/MSFS parity. | Inference from browser platform and renderer documentation | Inference | High | Treat “DCS/MSFS-like” as a directional quality bar: PBR materials, atmosphere, range readability and scalable scene budgets. |

## Inferences and assumptions

* The first graphic win should be atmospheric depth, terrain scale and aircraft silhouette rather than photogrammetry or a high-poly aircraft.
* The P0.1 composition will use wholly procedural/original geometry: coast, water, runway, terrain ridges, test buildings and a generic swept-wing strike-aircraft proxy.
* A physical Buccaneer reproduction, markings or cockpit layout is not required to test this rendering decision.

## Rejected options

* **WebGPU-only:** stronger focus but unnecessarily denies fallback coverage in an early browser proof.
* **Raw WebGPU:** gives maximum control but is too much engine work before handling is proven.
* **Photogrammetry/streamed globe:** high asset and bandwidth cost, and explicitly outside the bounded-theatre project constraint.

## Next bounded action

* **Task type:** I1
* **Outcome:** Build a Babylon WebGPU/WebGL2 visual-test runtime with a canonical dusk-coast scene and HUD performance sample.
* **Proof:** Production build plus browser capture after a ten-second scene warm-up.
* **Stop condition:** Record a baseline and leave flight dynamics for P0.2/P1.1.
