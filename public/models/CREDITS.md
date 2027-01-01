# Model credits

`buccaneer-rigged.glb` is adapted from "Buccaneer" by manilov.ap (https://sketchfab.com/manilov.ap), licensed CC BY 4.0
(http://creativecommons.org/licenses/by/4.0/). Source: https://sketchfab.com/3d-models/buccaneer-db82ad0e1f5644ccaee1b25b77566dc7.
Licence and author are as embedded in the file, which was supplied by the project owner.
The original is preserved in `assets/buccaneer-manilov.glb`. The derived model retains the paint and markings.
We realigned and grouped the mesh, split and capped the controls and airbrake, deepened the bays,
and added hinges, brake hardware and sliding gear supports. The two seated figures have new
helmets, visors, oxygen masks and hoses, with changes to clothing and headrest clearance.
The intakes have tinted blades and rotating blur geometry. The centre fuselage skin has been
split to form a rotating door with a new inner face, rails, mountings and a recessed bay liner. These additions were built for the
simulator without additional third-party assets. See `scripts/build-buccaneer.py` for the conversion.

## `sea-king-har3.glb`

[Westland Sea King HAR.3 — RAF Rescue](https://sketchfab.com/3d-models/westland-sea-king-har3-raf-rescue-d549997221334a219d9900cda201cbeb)
by [mgg8](https://sketchfab.com/mgg8), released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
The [Aviation Gazetteer download](https://airmuseums.co.uk/hangar/westland-sea-king) depicts XZ585 in RAF rescue yellow.

Decoded the meshopt geometry, converted positions and normals to floats, simplified the meshes
and converted the embedded WebP textures to JPEG and PNG, resizing the paint and normal maps.
Kept the original scale and markings. Moved the origin to ground level under the main wheels
and separated `main_rotor` and `tail_rotor` with pivots at their hubs.

## `nimrod-mr2.glb`

[Hawker Siddeley Nimrod MR.2](https://sketchfab.com/3d-models/hawker-siddeley-nimrod-mr2-7b64d711502a4e4b93942d308b35552c)
by [mgg8](https://sketchfab.com/mgg8), released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
The [Aviation Gazetteer download](https://airmuseums.co.uk/hangar/hawker-siddeley-nimrod) depicts XV250 in RAF hemp.

Decoded the meshopt geometry, converted positions and normals to floats, simplified the meshes
and converted the embedded WebP textures to JPEG and PNG, resizing the paint and normal maps.
Scaled uniformly to 38.6 m overall and moved the origin to ground level under the main wheels.
Kept the original paint and markings. `scripts/split-aircraft.py` moved the undercarriage into its own nodes so it can retract.

## `shackleton-mr3.glb`

[Avro Shackleton MR.3](https://sketchfab.com/3d-models/avro-shackleton-mr3-c12c8faa65f249c4a0878b8215e9f8c4)
by [mgg8](https://sketchfab.com/mgg8), released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
The [Aviation Gazetteer download](https://airmuseums.co.uk/hangar/avro-shackleton) depicts XF708 in RAF Dark Sea Grey
with 203 Squadron markings. This MR.3 serves as a stand-in for the Lossiemouth AEW.2.

Decoded the meshopt geometry, converted positions and normals to floats, simplified the meshes
and converted the embedded WebP textures to JPEG and PNG, resizing the paint and normal maps.
Kept the source scale, paint and markings. Moved the origin to ground level under the main wheels.
`scripts/split-aircraft.py` moved the propeller blades and undercarriage into their own nodes so they can turn and retract.

## `deck-aircraft.glb`

The parked jets adapt the [Buccaneer by manilov.ap](https://sketchfab.com/3d-models/buccaneer-db82ad0e1f5644ccaee1b25b77566dc7)
under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). They derive from the rigged version credited above.
The Sea King derives from [mgg8's Westland Sea King HAR.3](https://sketchfab.com/3d-models/westland-sea-king-har3-raf-rescue-d549997221334a219d9900cda201cbeb)
under [CC0](https://creativecommons.org/publicdomain/zero/1.0/).

`scripts/build-deck-aircraft.py` folds the jet's outer wings and ailerons, removes seated crew and hidden hardware,
stows the five main rotor blades aft, removes the helicopter's raised RAF rescue lettering and applies blue-grey paint.
It combines static parts and bakes small details into vertex colours. The helicopter is a visual stand-in for a naval
Sea King. Deck equipment was built for the simulator.

## Ark Royal deck crew

The clothing, helmets, gloves, boots and animation are original to the simulator.
The lower-face mesh in `src/deckCrewFace.json` is adapted from the MakeHuman Community
[base OBJ](https://github.com/makehumancommunity/makehuman/blob/master/makehuman/data/3dobjs/base.obj),
released under [CC0 1.0](https://github.com/makehumancommunity/makehuman/blob/master/LICENSE.ASSETS.md).
The extraction crops the brows and lower face, reduces the geometry and triangulates it.
The simulator applies vertex colours and adds the rest of the headgear.
`python3 scripts/build-deck-crew-head.py base.obj src/deckCrewFace.json` reproduces the mesh
from the source file with SHA-256 `8e761e6624b8f54536409135d1636da63b32486a90d4897f84e121d144f6fb4c`.

## `jaguar-gr1a.glb` and `hercules-c3.glb`

Two static Lossiemouth visitors by [mgg8](https://sketchfab.com/mgg8). Both matching Sketchfab records identify the creator and [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) terms, checked 20 December 2026.

- [SEPECAT Jaguar GR.1A](https://sketchfab.com/3d-models/sepecat-jaguar-gr1a-e480ff14ae1d409c8ebeee007bd10e83) from the [Aviation Gazetteer download](https://airmuseums.co.uk/hangar/sepecat-jaguar). The two examples reuse the same XX824 paint and 14 Squadron markings. These are stand-ins for the training aircraft.
- [Lockheed C-130 Hercules](https://sketchfab.com/3d-models/lockheed-c-130-hercules-d2f92fa0bc004cbba8d4733b29014588) from the [Aviation Gazetteer download](https://airmuseums.co.uk/hangar/lockheed-hercules). The visiting transport retains the source model's XV202 C.3 details.

Decoded meshopt geometry and quantised positions, simplified with meshoptimizer while retaining wheel contact points and extents, converted textures to JPEG and PNG and set the ground origin below the main gear. Source metre scale retained. The shadows use `scripts/build-visitor-shadows.py` with the Lossiemouth apron heading.

Original GLB SHA-256 checksums

- `sepecat-jaguar.glb` — `06202a0eccdefd2fbd1634507b1286dff1641bea72bbd86c616a1ac55a5fbca0`
- `lockheed-hercules.glb` — `b56647648a0fa37beb1bde3c2cdb6aa2b40c55fa71d15d4eda253598cf831430`

## `ark-deck-crew.glb`

Adapted from Mint’s [Realistic Mechanic](https://mint.gg/free-3d-models/auto-mechanic-character), using
the [published skinned edition](https://mint.gg/api/moving-packs/free/auto-mechanic-character).
Its GLB metadata identifies the character, textures and rig package as CC0 1.0. The source file’s
SHA-256 is `e1de74b01ca36837a2c3a626d9ea89cbfb76e7d1ea3d962d453ccb44d31bacd1`.
`scripts/build-deck-crew.py` removes the tool and modern cap, reduces the skinned mesh and
exports it without the bundled motions. Buccaneer Sim drives the resulting rig from its own
deck poses and supplies role colours and headgear. The clothing and equipment are approximations informed by [1970s Ark Royal deck photographs](https://www.history.navy.mil/research/histories/naval-aviation-history/naval-aviation-news/back-issues/1970/1971/january.html#page=41).

## `phantom-patrol.glb`

Adapted from [McDonnell Douglas F-4 Phantom II](https://sketchfab.com/3d-models/mcdonnell-douglas-f-4-phantom-ii-1ea38a66a59048529d27b24a570c5e07)
by [andertan](https://sketchfab.com/andertan), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
Licence and author are as embedded in the file. `assets/phantom-andertan-aligned.glb` keeps the aligned source.

The current patrol asset carries 892 NAS's XT869/R-002 Ark Royal markings from 1973.
The updated conversion splits the skin and adds working flight surfaces, landing gear and doors,
hook, and wing-fold pivots while keeping the published span and the sortie's ground origin.
The bombs are removed, and the pylons, missiles and tanks are separate parts. The player's Phantom wears this model too.
The artwork uses [1973 photos and contemporary 892 NAS references](https://falkeeinsmodel.blogspot.com/2017/05/rn-phantoms-of-892-sqn-airfix-new-tool.html).
Regenerate with `python3 -B scripts/build-phantom-patrol.py` using NumPy, SciPy and Pillow.

## `phantom-player.glb`

Not loaded at present: the player's Phantom uses `phantom-patrol.glb`.

Adapted from [F4](https://sketchfab.com/3d-models/f4-f7d8189af9fb40db9b4968830aabe29e) by manilov.ap, licensed
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). `assets/phantom-manilov.glb` is the unchanged source.

`scripts/build-phantom-player.py` groups its 119 meshes into moving parts, turns the nose to +Z, scales it to a span of 11.71 m
and sets the ground origin under the main wheels. The paint is a US Air Force South-East Asia scheme, and the gun fairing under
the nose suggests an F-4E. It is not a British FG.1.

## `bear-d.glb`

Original stand-in for the Tupolev Tu-95RTs "Bear-D", generated by `scripts/build-bear.py` for this project. It contains no third-party geometry or textures.
Span (50.1 m), length and height follow the [published Tu-95 figures](https://en.wikipedia.org/wiki/Tupolev_Tu-95). The search radome under the fuselage is the documented Bear-D feature.
All other shapes and proportions are estimates, so it is not a reference for the type. It is to be replaced by a licensed model.

## `badger.glb`

[Tupolev Tu-16 "Badger" — 50 Red](https://sketchfab.com/3d-models/tupolev-tu-16-badger-50-red-5d9086b1cd5e442ebefa2d22a0c04575)
by [mgg8](https://sketchfab.com/mgg8), released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
Name, author and licence were checked against Sketchfab's own record on 31 December 2026. It depicts the Tu-16R-2 Badger-E at Monino.
The author describes it as a procedural model made with AI assistance, so details are approximate.

`assets/badger-mgg8.glb` is the unchanged source, SHA-256 `be2a4036efc6ae92257c136dabf2e7c167bf1295460d265723affbee23448021`.
`scripts/build-badger.mjs` removes the undercarriage, because it is only seen flying, simplifies the mesh from 197,376 to 43,934
triangles, and converts the geometry and textures to forms that load without a decoder. Scale, paint and markings are unchanged.


## `lightning-f6.glb`

[English Electric Lightning F.6 — XS903](https://sketchfab.com/3d-models/english-electric-lightning-f6-xs903-49ae1db105bd4071b6ea8c3ad401fa84)
by [mgg8 / The Aviation Gazetteer](https://airmuseums.co.uk/hangar/english-electric-lightning), released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
Licence and author checked against [Sketchfab’s original listing record](https://api.sketchfab.com/v3/models/49ae1db105bd4071b6ea8c3ad401fa84) on 1 January 2027.
The unchanged author GLB is in `assets/lightning-f6-mgg8.glb`. The runtime build removes visible stores, isolates the extended gear for visibility switching, and reduces the original 180,102 triangles to 33,440 with textures capped at 512 px. Both aircraft share the runtime asset.
