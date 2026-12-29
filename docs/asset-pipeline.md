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

## F11.3 R2 delivery

Development and standard builds serve assets from the app. To test the published R2 snapshot, run this from a Git checkout:

```sh
VITE_ASSET_BASE_URL=https://pub-dbf8fa67bb0e44279952965421f880d7.r2.dev npm run build
```

Set the base URL to the endpoint before `/releases/`. Vite derives the release version from `git rev-parse HEAD:public`, the same Git tree used by the sync workflow. It checks `/releases/<version>/_ready.json` for the exact version, object count and byte total. Missing, invalid or unreachable markers and asset edits outside the committed snapshot produce a local build. A deploy racing the sync therefore serves its local snapshot. Build again after verification to enable R2 for that version.

The browser tries the verified release for models, cockpit assets, audio and both terrain folders. A failed remote load retries the same relative path on the app. Keep those local copies in the deployment for fallback and rollback. Removing `VITE_ASSET_BASE_URL` and rebuilding selects local-only delivery. The automatic sync covers the five asset directories. If a change elsewhere in `public` produces a new tree SHA, run the existing sync manually before enabling that snapshot. The public R2 endpoint is for testing pending F11.4.
