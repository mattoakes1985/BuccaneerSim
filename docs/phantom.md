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

## The scramble

The Phantom flies as **Falcon One**, with a pilot's voice of its own, and is offered none of the Buccaneer's missions. When Moray Radar wants a
stranger looked at she calls Falcon One before Sabre: answer *Scrambling* on the ground or *Intercepting* in the air, or just take off. She
then gives steers until the radar has the contact. Within 1 NM the Bear is identified by eye; stay with it until it turns for home, and
the job ends. Saying *Unable*, not answering for 90 seconds, taking too long, or leaving sends Sabre instead.
Picking a stranger on the map is a job of the same kind, except that giving it up costs no trust. The controller calls either job off once
the contact is more than 45 NM out and going home, unless you are within 5 NM of it, or once nobody has it on radar. The map only offers
aircraft worth going after: seen in the last five minutes, and not already well on their way home. Between reports the navigator moves a
mark along the way it was going, for five minutes at most.
Link: `?region=moray&start=runway&objective=free&aircraft=phantom&bear=200`.

| Key | Does | Phone |
|---|---|---|
| I | locks the next echo, strangers first, then lets go | LOCK |
| M | Sparrow or Sidewinder | the missile button |
| Space | fires | RELEASE |

`src/playerIntercept.ts` holds the job and its times, `src/interceptRadar.ts` the radar, `src/missiles.ts` the missiles, and `src/fighter.ts` joins
the last two. None of them knows anything about a model. The screen (`src/radarScope.ts`) shows bearing across and range up; one of ours is
hollow. The word at the top is about the chosen missile: IN RANGE, TOO CLOSE, GET BEHIND.

The radar sees a large aircraft at 60 NM and a small one at 30 NM, 60° to each side, unless land is in the way. Four Sparrows need the lock kept until they arrive.
Four Sidewinders need a view of the target's tail. The first press on an aircraft Command has not released brings a warning
from the navigator; a second within five seconds fires. All ranges, times and odds are the agents' estimates, not from a source.

## The combat air patrol

Hold a station over the sea, between whoever you are covering and the north-east, where strangers come from. Choose **Combat air patrol** on
the start menu to cover Ark Royal, or either patrol on the map in flight. The station moves with the ship; for Mariner One it is fixed, ahead
of the middle of its patrol. Link: `?region=moray&start=runway&objective=patrol&aircraft=phantom`, with `&bear=0` for a Bear or `&badger=0` for a Badger soon after the start.

- Within 8 NM of the mark counts. After 15 minutes the controller relieves you.
- Nothing is set up for it. Whatever the world sends is offered to you before Sabre, as in the scramble. An interception counts as time on
  patrol, and the navigator then takes you back to the station.
- Off station for 45 seconds brings a reminder, and for four minutes ends it. So does choosing to land, or fuel under 35%. None of that costs trust.
- It gives no leave to fire. The rules for missiles are those of the scramble.

In simulated flights the controller called a patrol within 15 minutes on all 12 first flights in a new world, and on 20 of 40 later ones.
`src/airPatrol.ts` holds the station and the clock. All distances and times are the agents' estimates.

## Practice interceptions

The Phantom's exercise: **Fly an exercise** on the start menu, or `?region=moray&start=runway&objective=exercise&aircraft=phantom`. Friendly
Buccaneers play an air raid. Wait at your station, find each raider and stop it before it comes within 5 NM of what it is after.

- They come one at a time from seaward, two or three of them. The target is Ark Royal, or Lossiemouth when things are tense. Command's trust
  sets how many there are, how fast they fly and how often there is a surprise. The surprises are only explained in the debrief.
- Some exercises are for Sidewinders alone, so each raider has to be approached from behind. They fly a little slower then.
- **Every shot is simulated.** While the exercise is on the trigger is a practice one, with its own count (SIM on the missile button), and no
  missile can leave the aircraft, whatever the radar is locked on. A missile nobody sees is flown to find out what would have happened.
- The debrief scores the shots on range, position and, for Sparrows, a lock held until the end. Three in four has to be right for each. A shot
  at an aircraft that is not a raider counts against the player.
- Taking another task sets it aside: the raider goes home, the trigger is real again under the rules above, and raiders are then friendly
  aircraft that cannot be fired on. Going back brings a new raider.
- It is left alone like any other exercise. While it is, Sabre is sent after strangers. A real call opens with "No duff".

`src/raidExercise.ts` holds the raid and the score, and `src/fighter.ts` the practice trigger. The raiders exist only in the exercise, so
Moray Radar's own calls, the theatre and the save know nothing of them. `&inspect=exercise` follows the first raider. All figures are the
agents' estimates, and the wording is captions only.

## Left out

- Other fighter missions: escort is next. A target drone for live firing comes later (E15.2). Until then the Bear is the only thing a real
  missile can hit, and that counts as an attack without leave.
- The nose gun, Ark Royal's deck, the hook.

## Front cockpit

Choose the Phantom and press **C** to enter the pilot view. The main panel is an original Blender
model based on the FG.1 front station. Its pressed backing, removable instrument plates, radar
bezel, switches and fasteners use one 1024 × 1024 atlas with baked ambient occlusion and paint
wear. The [editable Blender source](../assets/phantom-main-panel.blend) is in `assets`. The
2.00 MB [runtime GLB](../public/cockpit/phantom-main-panel.glb) contains 36,230 triangles in one
primitive and loads through the shared asset loader.

The [editable front cabin](../assets/phantom-front-cabin.blend) has a padded coaming, rolled canopy
frames, asymmetrical console trays, an upholstered Martin-Baker-style seat and a continuous
opaque liner. The [cabin GLB](../public/cockpit/phantom-front-cabin.glb) uses one 2048 × 2048 baked
atlas shared by the static cabin, control stick and two throttle levers. The game drives the
three controls about their existing pivots. The main panel and cabin load in parallel through
the shared asset loader. The existing live instruments and pilot eye retain their fit.
The reflector sight is a ring and dot on clear glass. The analogue instruments carry the flying
readouts.

The reference photographs are Matt's two front views and Gilles Galvao's photographs of the
[XV591 front cockpit at RAF Museum Midlands](https://master194.com/en/2026/05/12/mcdonnell-douglas-phantom-fg-1-xv591-front-cockpit-technical-walkaround/).
Gilles Galvao's [Mk.7A seat photo study](https://master194.com/2026/08/08/martin-baker-mk-7a-le-siege-ejectable-des-phantom-britanniques/)
supplied the seat shape and harness reference. The mounting and dimensions are game proportions
adapted from the references.
The enclosed station shares the player airframe's canopy bubbles, radome, intake shoulders and wing
surfaces. Its fixed windscreen has a slim, rolled bow with an exposed retaining flange, a recessed seal,
closely spaced fasteners and separate jambs around the armoured centre pane. The port bracket and
loom sit under the bow. The cabin and panel bakes pick out rubbed edges, patchy oxidation and fine
abrasion on the metal surfaces. The
optical reflector sits in a two-sided cradle on its projector housing. The lined footwell joins both sills and the
forward and aft partitions. The pilot-view copy of the airframe excludes the source cabin,
dial lenses and skin triangles that cross the footwell. A ray sweep checks the opaque cabin
from the pilot eye. Panel and console legends use a shared 512 × 512 in-memory atlas. [Enclosure research](../.ai-game/research/2026-12-31-phantom-cockpit-enclosure.md)

### Radar mounting

`await createPhantomCockpit()` returns `radarMount`, also named `phantom-radar-mount` in the scene.
Parent the radar display to it with the face toward local **−Z**. Its local origin is on the
display plane, at **(0, 2.657, 6.769) m** in the unscaled player cockpit frame. The opening has
**164 mm clear diameter** and **95 mm available depth** forward along +Z. It is centred directly
below the optical sight. Use the existing cockpit rendering group (`COCKPIT_GROUP`) for the
display mesh.

## Changing the model

The missiles hang at `PHANTOM_RAILS` in `src/phantomAirframe.ts` and are drawn by `src/missileView.ts`; a model's own fixed missiles are hidden.

The player and the computer-flown pair share `public/models/phantom-patrol.glb`, XT869 of 892 Naval Air Squadron in 1973, made by
`scripts/build-phantom-patrol.py`. `src/phantomRig.ts` moves its parts: `phantomPose` reads the player's controls, and `bindPhantomRig`
works them out from a computer-flown aircraft's phase of flight. Hanging things are nodes of their own: `tanks`, `pylons`, `sidewinders`
and `sparrows`. The inboard pylons stand 0.15 m forward of the source's, clear of the wheel wells. The wheelbase is 7.02 m; the real one is 7.07 m.

`public/models/phantom-player.glb`, the first exterior in US paint, is no longer loaded. It is kept until Matt has accepted this one.

Everything else that depends on the file is in the constants at the top of `src/phantomAirframe.ts` and `src/phantomCockpit.ts`: part names,
nozzles, wing tips, the pilot's eye and the outline for the shadow. The wheel positions in
`src/aircraftDefinitions/phantom.ts` follow the model too. Handling does not.
