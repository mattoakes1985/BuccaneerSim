# The player's Phantom

A McDonnell Douglas Phantom FG.1, the Fleet Air Arm and 43 Squadron version with Rolls-Royce Speys. First part of E15.1:
take-off, handling, reheat and landing. Chosen under **Aircraft** on the start menu, or by link:

- `?region=moray&start=runway&objective=free&aircraft=phantom` from Lossiemouth's runway
- `?region=moray&start=lossie-final&aircraft=phantom` on final approach

Reheat: hold the throttle key on past 100%, or push the lever to the top on a phone. Below 80% of its travel the lever is dry power.

## Where the figures come from

Published:

| Figure | Value | Source |
|---|---|---|
| Thrust, each of two Speys | 12,140 lbf dry, 20,515 lbf reheat | [Wikipedia, Phantom in UK service](https://en.wikipedia.org/wiki/Phantom_FG1) |
| Empty weight, span | 31,000 lb, 38 ft 5 in | same |
| Greatest speed | Mach 1.9 at 40,000 ft | same |
| Approach | 136 kt at 11.7° for an F-4C, with its lift and drag there | NASA CR-2144 (Heffley and Jewell) |
| Full aft stick before 80 kt, 10 to 12° to fly off, wheels up by 250 kt | | [Heatblur F-4E manual](https://f4.manuals.heatblur.se/procedures/takeoff/takeoff.html) |

The NASA and Heatblur figures are for American versions. They were used as guides, not copied.

Estimates, to be replaced when a better source is found: wing area (530 sq ft, commonly quoted but not checked against a page), internal
fuel, weight without fuel, inertias, drag, how thrust changes with speed and height, sideways handling, roll rate, G limits, wheel
springing, fuel burn, tailplane angles and the layout of the dials. The published top speed was used to tune thrust and drag, so
matching it proves nothing about the speeds in between.

What the simulation gives: off the ground in 563 m with reheat and 1,158 m without; Mach 1.09 at 150 m, 1.30 at 6,000 m and 1.91 at
40,000 ft; 1,000 to 35,000 ft in about two minutes; approach at 140 kt and 10.7°. At high angles the ailerons fade and pull the nose
the wrong way, so it is flown on the rudder there. The Buccaneer has none of this.

## Left out

- Radar, missiles (they hang on the aircraft but cannot be fired), fighter control and scrambling to the Bear. These are the next part.
- Exercises, orders from the controller, Ark Royal's deck, the hook.
- British paint and nose. The model is in US colours and probably an F-4E.
- Moving flaps, ailerons, rudder, airbrakes and wheel doors. The wheels fold and vanish, and the tailplanes move.
- A proper cockpit. The dials work, but they sit in the exterior model's own cabin.

## Changing the model

`scripts/build-phantom-player.py` turns the source file into `public/models/phantom-player.glb` with named parts. Everything else that
depends on the file is in the constants at the top of `src/phantomAirframe.ts` and `src/phantomCockpit.ts`: part names, hinge axes,
nozzles, wing tips, the pilot's eye and the outline for the shadow. The wheel positions in
`src/aircraftDefinitions/phantom.ts` follow the model too. Handling does not.

## Found on the way

The Buccaneer's artificial horizon draws the sky at the bottom. The Phantom's uses `upright` in `src/dials.ts`. The Buccaneer was left as it is,
because this work was not to change it.
