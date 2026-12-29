# Northern Spear asset intake
Source registers reviewed 29 December 2026: Aircraft Asset Register (17 types), Ground and Sea Asset Register (~40 leads), Civilian and Natural Asset Register. These are source catalogues in the user's ChatGPT library, not downloaded meshes. Zero acquisition cost, no subscriptions or game extraction. User confirms Creative Commons availability; exact per-model terms, authorship and approval evidence still need recording, particularly provisional listings.

## First candidate
Andertan F-4 Phantom II: https://sketchfab.com/3d-models/mcdonnell-douglas-f-4-phantom-ii-1ea38a6a59048529d27b24a570c5e07
Listed CC BY, 62,700 triangles (not measured). British FG.1/FGR.2 adaptation required; exact British alternative not resolved. Existing apron assets include Nimrod MR.2, Shackleton MR.3, Sea King HAR.3 and Hercules C.3: inspect and reuse where appropriate rather than downloading duplicates.

## Workflow
1. Acquire original privately; record source, author, licence/version, attribution and approval evidence. Do not publish originals or credentials.
2. Inspect mesh, textures, dimensions, topology and period fit in Blender. Preserve authored geometry where suitable.
3. Convert to self-contained metric GLB, consistent category-specific origin and orientation. Aircraft use nose +Z and ground origin under main wheels to match existing visitors; verify airborne offsets separately. Ships need waterline origin; vehicles need ground origin; static scenery needs placement origin.
4. Record measured triangle count, file bytes and dimensions. Moving parts and animation names are category-specific. Generate LODs only after visual and performance checks; no universal polygon limit.
5. Run intake release checks; inspect browser rendering against reference. Only approved assets enter public/models. Record credits and modifications.
6. Keep existing visitor assets unchanged during initial intake implementation.

F20.1 provides metadata and release checks only; automated Blender conversion, GLB inspection, attribution export and CI enforcement on published assets are follow-up work. No new mesh has been acquired.

## F20.2 offline preparation
Run Blender 4.x from the repository root:
```sh
blender -b --python-exit-code 1 -P scripts/prepare-asset.py -- /private/source.fbx /private/prepared/model.glb --scale 1
```
Supports GLB/glTF, FBX and OBJ. Scale is explicit; determine it from reference dimensions. Reports evaluated mesh triangles, Blender XYZ bounds, texture availability and output bytes. Does not infer orientation, origin, variant, rigging or rights. Output remains outside public; inspected stays false until manual review. Existing output is never overwritten. No Blender runtime test yet; run on a real candidate before relying on the report. LOD and attribution automation remain follow-ups.
