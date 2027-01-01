# Pilot's cockpit model

`buccaneer-cockpit.glb` and `buccaneer-cockpit.json` are converted from the FlightGear
Blackburn Buccaneer S.2B by Vivian Meazza and contributors (distributed by FGUK),
https://github.com/FGMEMBERS/Blackburn-Buccaneer at commit 4b001af0a5e2aa01d1b98e368828628c1a5c7711.

Licence: GNU General Public License version 2 (see `COPYING`). These files stay under that licence.
The conversion is `scripts/build-cockpit.py` in this repository, run against that commit.

Changes made on 6 December 2026: converted AC3D and SGI textures to glTF/PNG; kept the cockpit
and canopy parts only; made the glass nearly clear; left out the FlightGear HUD canvas and the E2B
standby compass and the HUD glass. The game adds the windscreen pillars, sight frame and lighting, and loads
the control column that the original leaves commented out.

## Pilot sight and instrument panels

`pilot-instruments.glb` is original art for Buccaneer Sim. The reference photographs document the
padded brow, hinge hardware, projector well and instrument panel layout. All colours, geometry and
surface detail in the asset were authored for the simulator. The exact dimensions are fitted to the
existing cockpit model. The FlightGear cockpit still supplies the surrounding structure and controls.

Rebuild from the repository root with Blender 4.5:

```sh
blender -b -t 2 --factory-startup --python-exit-code 1 --python scripts/build-cockpit-instruments.py
```

## Front windscreen

The detailed cockpit's centre windscreen outline is traced from the simulator's adaptation of
“Buccaneer” by manilov.ap, CC BY 4.0. See [airframe credits](../models/CREDITS.md) for the original
model. The outline is fitted to the cockpit bow and scuttle. The front glass uses this curve and
meets the existing FlightGear sliding canopy along the bow.

Rebuild from the repository root with Python 3 and NumPy:

```sh
python3 scripts/build-cockpit-windscreen.py
```


## Observer station

`buccaneer-observer.glb` adds original Blender art for the observer's scope housing, panels,
sill closures, seat, consoles and both rolled bows around the canopy and inter-seat blast shield. It uses one baked 1024 × 1024 texture and one mesh primitive.
The editable source is [buccaneer-observer.blend](../../assets/buccaneer-observer.blend).

Louis Vosloo's photographs of XW988 and Damien Burke's photographs of XT288 guided the
differences between the two consoles, the inter-seat shield and the hardware. Those preserved
aircraft guide shape and material appearance. The exact 1972 naval fit remains unverified.
[Rear cockpit walkaround](https://www.thunder-and-lightnings.co.uk/buccaneer/walkaround.php)

## Navigator's instruments

`nav-panel.glb` is original art for the working instruments beside the observer's scope: two plates of dial cases, counters,
flags, lamps and switches, and the chart board. They cover the plain switch boxes in `buccaneer-observer.glb`. Finishes follow the pilot's
panel photographs in `.ai-game/references`; the arrangement is our own. Rebuild it with Blender 4.5 or later:

```sh
blender -b --factory-startup --python-exit-code 1 --python scripts/build-nav-panel.py
```
## Port console and sill detail

`buccaneer-port-details.glb` is original Blender art for the detailed pilot station. It adds
separate port console plates, controls, wear at the windscreen retaining strip, and sill fittings
including guards, windscreen mounting saddles and opaque lap joints. These fit the existing
cabin and throttle sweep. One baked 1024 × 1024 atlas carries paint,
exposed metal, edge scuffs and contact shading. The editable source is
[buccaneer-port-details.blend](../../assets/buccaneer-port-details.blend).

Martin Laurance's [front view](https://www.flickr.com/photos/martster/8326151494) and
[side-wall view](https://www.flickr.com/photos/martster/8325111647) of XZ431 were visual references.
The arrangement is fitted to the simulator's existing pilot station.

### Finish references

The [S.Mk.2 aircrew notes, March 1967 amendment](https://scottbouch.com/rtfm/volume/ap/4744/b/an/al11/ap4744b-an-p0.pdf#page=6)
identify the port control panel and the console and wall groups. The XZ431 views guide
the contrast between grey painted structure, dark plates, pale legends and rubbed hardware.
XZ431 is a later S.2B photographed in preservation. Its photographs guide material appearance
and exposure wear, while the exact paint specification and the legends for a specific 1972
Fleet Air Arm airframe remain unverified.
