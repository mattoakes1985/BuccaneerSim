# Foundation reset plan

Same repository. Work on branches; `main` auto-deploys to Render, so merge only after the user accepts a milestone.

| Step | Work | Pass condition | Fallback if it fails |
| --- | --- | --- | --- |
| FR1 Aircraft | Integrate the user-supplied GLB (manilov.ap, CC BY 4.0, https://sketchfab.com/3d-models/buccaneer-db82ad0e1f5644ccaee1b25b77566dc7) with credit; compress; check variant details | Aircraft bar | Another licensed or commissioned model |
| FR2 Flight | Data-driven S.2 model (JSBSim spike first) with documented mass, flaps, droop, blown wing; label each coefficient sourced or estimated | Flight bar | Own model with the same data and states |
| FR3 World | Real coastline and elevation (e.g. OS Terrain 50, OGL), tiles, sea, objects | World bar | Smaller area at higher density |
| FR4 Cockpit | Forward view, attitude and bank instruments, release cue in view | Cockpit bar | HUD-style overlay first |
| FR5 Sortie | Launch, navigate, strike, egress, land, debrief | User completes it | Shorten the route |

Not a goal: DCS or MS Flight Sim fidelity.

Unchecked: GLB shaded quality and variant (its audit measured geometry only); whether JSBSim performs acceptably in the full game loop.
