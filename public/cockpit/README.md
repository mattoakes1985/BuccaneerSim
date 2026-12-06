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
