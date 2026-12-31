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

Set the base URL to the endpoint before `/releases/`. Vite derives the release version from `git rev-parse HEAD:public`, the same Git tree used by the sync workflow. It checks `/releases/<version>/_ready.json` for the exact version, object count and byte total. Missing, invalid or unreachable markers and asset edits outside the committed snapshot produce a local build. Render starts building as soon as a commit reaches main, usually before the sync has finished, so a Render build asks for the marker every 15 seconds for up to 8 minutes (`ASSET_RELEASE_WAIT_SECONDS` overrides this; 0 checks once). If the marker never appears, the deploy goes ahead with local assets. Other builds check once. The wait depends only on the sync, which starts from the push and not from the deploy, so the two cannot block each other.

The browser tries the verified release for models, cockpit assets, audio and both terrain folders. A failed remote load retries the same relative path on the app. Keep those local copies in the deployment for fallback and rollback. Removing `VITE_ASSET_BASE_URL` and rebuilding selects local-only delivery. The sync uploads the five asset directories and runs on any change under `public`, because each such change produces a new tree SHA. The public R2 endpoint is for testing pending F11.4.

### Operational arrangement and agent checklist

Render hosts the application and multiplayer; Cloudflare R2 bucket `northern-spear-assets` hosts versioned runtime assets. Render's `VITE_ASSET_BASE_URL` is configured to the public endpoint above (user-reported). The Git repository remains the canonical asset source. No custom domain is required for current development; the rate-limited r2.dev endpoint is accepted for now, not a production CDN.

1. Add approved, attributed assets to `public/models`, `public/cockpit`, `public/sound`, `public/terrain` or `public/terrain-glens` as appropriate. Keep original source files and development evidence out of these folders.
2. Use `loadAsset` or `fetchAsset` from `src/assetUrls.ts` for runtime loads, with root-relative paths. Do not hardcode remote release URLs or bypass local fallback.
3. Commit and test normally. `.github/workflows/r2-asset-sync.yml` publishes the matching immutable release on main when synced assets change. Credentials remain in GitHub Actions secrets; never expose them in code or logs. Do not manually upload or overwrite published objects.
4. Check the sync run and readiness marker. If the sync failed or took longer than the build waited, the build log says it is using local assets: fix or re-run the sync, then redeploy.
5. Verify browser network requests use R2 for the new assets, and local fallback remains functional. Keep bundled local assets for rollback. Removing the Render environment variable and rebuilding disables R2.

F11.3 merged in PR #46 (d80f13f); CI passed and PR browser tests verified remote delivery and fallback. Live Render network verification and measured bandwidth savings remain unconfirmed here. Deployment sequencing, retention, compression, selective loading and optional custom domain/CDN are non-blocking F11.4 follow-ups. Do not delete old releases without an agreed retention policy.

## Start menu pictures

The desk, manila folder, typed sheet, paper chart, wax pencil marks and small objects in `src/briefing/` are made by two scripts, not taken from anywhere:

1. `python3 -I scripts/build-briefing-charts.py <font.ttf> <folder>` prints the chart from the game's own ground data. Any condensed sans serif font will do; Cabin (OFL) was used. The danger area and its limits are invented.
2. `python3 scripts/build-briefing-props.py <folder> src/briefing` renders everything with Blender's Cycles (`pip install bpy`). Add names such as `sheet slip` to render only those, and set `DRAFT=50` for a quick look.

They total about 500 kB and are bundled by Vite, not published to R2, because the menu is the first thing shown. The chart contains OS data © Crown copyright and database right 2026.
