# Coastal strike and crew

The start menu opens the lasting Moray theatre. **Carry on** flies at once with the task, start point, bombs and weather you used last. Choose **Fly an [exercise](navigation.md#exercises)** or **Free flight**. Start in the air, on runway 05 at Lossiemouth or on Ark Royal's catapult. **Start a new world** asks first, then replaces the saved one.

The menu is the squadron's operations room. The state board shows the alert state, who is ready and who is lost. **Signals** tells what happened while you were away and what Command thinks. **Log book** lists your exercises and real calls. On a phone the board is on the Signals page. `?room=quiet` and `?room=incident` open it on two made-up worlds without touching yours. Soviet confidence, tension and trust are never shown as figures, and nothing says what an exercise holds.

Links can still combine any region, start and objective. For a run at the practice ships, open `?region=moray&start=airborne&objective=target&target=alpha`. For the Highlands, open `?region=glens`.

Other missions, and where to land, are chosen on the [map](navigation.md#missions). For practice, open the link above, fly the strike, then open **MAP** and choose **Land at Lossiemouth** or **Land on Ark Royal**. Your aircraft and remaining stores carry over. Free flight suppresses routine route advice. Use **NAV** for individual fixes. For a fresh start, use **Pause → New Flight**.

Selecting a mission enables audio. On direct links, use **Tap for Sound** or touch a flight control. On the carrier, Space launches and O toggles the hook in flight.

| Control | Action |
|---|---|
| Single / Ripple · M | Switch between releasing one store and all remaining stores in sequence. The number shows how many are attached. |
| Bay · I | Rotate the door in flight. The button shows its position and any waiting release. |
| View · C | Cycle past the front view to look up at the bay. |
| Release · Space | Release when airborne. The strike objective adds aiming guidance. |
| Map · N or T | Choose a ship to investigate or strike, a place to land, or free flight. Keys 1–9 pick from the row above the chart. |
| Mute voice · Y | Mute or restore the intercom. Captions continue. |
| Pause · P | Set aircraft and intercom volumes independently and check the intercom. |
| Pause → Restart flight | Restore the original briefing and selected load. In the saved Moray world, damage stays. |

## Sky and visibility

Tap the bombs and weather line in the start menu to choose **Sky**, or use **Pause → New Flight** to change it. The weather and sea controls are independent.

| Sky | What to expect | Link option |
|---|---|---|
| Clear | Distance haze with unobstructed sunlight | `weather=clear` |
| Broken (default) | Banks with gaps, starting around 3,000 ft above sea level | `weather=broken` |
| Low mist | Haze in the valleys, with thicker banks starting around 1,840 ft above sea level | `weather=mist` |

The heights describe the lower edge of the simulated layer. Individual banks vary. Try `?region=glens&weather=mist` over the loch or `?region=moray&start=approach&weather=mist` on final to the carrier. The banks drift with the scene clock and stop when paused. These visual presets leave flight dynamics, wind forces and navigation unchanged.

## Sea state

Choose **Calm**, **Breezy** (default) or **Rough** beside **Sky**. Use **Pause → New flight** to change conditions. Shared links can include `&sea=calm`, `&sea=breeze` or `&sea=rough`.

These visual presets change swell, ripples, reflections, whitecaps and bow spray. The flight model still uses still air and mean sea level. Wave crests do not affect the altimeter, collisions, ship motion or the carrier deck. Inland water keeps its existing settings.

## Choosing a load

Tap the bombs and weather line in the start menu to select the number of 1,000 lb bombs. **Restart flight** restores your chosen load. Use **New flight** to change it. **NAV → Status** reads back the remaining total, including stores concealed in the bay.

| Bombs | Internal | Underwing | In the three-ship game |
|---|---|---|---|
| 4 | 4 | 0 | Enough for one hit on each ship with one spare. |
| 6 | 4 | 2 | Six hits disable all three ships. |
| 8 (default) | 4 | 4 | Two spare if six hit. |

The wing stores release first. **Ripple** releases everything left, including the bay stores. Use **Single** to keep some for later.

### Rotating bomb bay

For a close look, start over the firth in **Free flight** with four stores. Cycle **View** past the front view, then tap **Bay** or press **I**. The painted underside rolls inwards and brings two pairs of stores into view. Tap again to reverse the movement.

On **Strike a ship**, the bay opens automatically within 5 km of the selected active ship. A manual selection overrides automatic operation. If the next store is inside and the door is shut, press **Release** once. **WAIT** shows progress until the door is fully open and the store leaves. The counter and navigator then report the new load. A ripple already in progress waits at the first internal station. The door closes automatically after the last store clears. Touchdown cancels pending releases and stows the door.

The [Buccaneer S Mk.2B aircrew manual, introduction, paragraph 2](https://scottbouch.com/rtfm/codified/ap/101/b/12/02/15a/al7/ap101b-1202-15a-p0.pdf#page=7) describes the door carrying the stores through a 180° turn. The 1.5-second travel time, automatic operation and clearance delays are game choices. The fittings are approximate and opening the bay has no effect on handling.

### Historical basis

Buccaneer navigator Graham Pitchfork describes the Mk 2's four internal bombs and four wing stations, and an RAF maritime load of four to six bombs in [RAF Historical Society Journal 33, pp. 105 and 110](https://www.rafmuseum.org.uk/documents/Research/RAF-Historical-Society-Journals/Journal-33-Seminar-Maritime-Operations.pdf#page=105). His [Fleet Air Arm recollection in Airfix Model World, September 2022, pp. 72–73](https://scalemodels.ru/images/2022/08/1659605570_stranicy-iz-Airfix_Model_World_2022-09.pdf#page=17) records an eight-bomb trial on an earlier S.1. Eight is a heavier gameplay option. The three presets simplify the aircraft's equipment and make no claim about typical embarkation loads or carrier limits.

## Offshore patrols

These practice ships are targets only from a practice link. In any other flight they are ordinary shipping: not on the map, and never suggested as targets. Choose **Alpha** (coaster), **Bravo** (frigate) or **Charlie** (tanker) on the briefing chart. Selecting a ship starts a training flight. The 1,000 ft strike start faces the selected ship. Other start points keep their original headings. The ships start about 14, 11 and 19 nautical miles from the airborne start, respectively.

The first hit counts towards the three-ship total. The ship slows, lists and burns. A second hit stops it and the wake fades. A third sinks it. In the saved Moray world damage also lasts between flights: a ship is repaired or replaced once 30 minutes of flying have passed. Elsewhere it lasts until restart or a new flight. **HIT**, **OUT** and **SUNK** on the map show those states. You can choose your next ship there, or ask **NAV → Target → Next ship** to select an undamaged ship first, then revisit damaged ships still moving. **Damage?** reports on the selected ship. Changing selection while a store is falling leaves its trajectory and impact unchanged.

Each store uses the existing game impact model. The aiming mark follows the next station. The station positions, 0.2 s ripple spacing and navigator timing are game choices. The simulator does not change mass or handling on release. The crew call includes a bearing and nautical miles in the caption when giving a course. Lossiemouth guidance includes line and slope on runway 05 final.

In deck practice the navigator watches the same line and slope as the carrier readout, warns about the gear and hook and calls the wire or go-around. Audio uses [locally generated intercom clips](../public/sound/README.md) and a twin jet recording and airflow mix that follows the camera, throttle response and speed.

## Finding the Soviet cruiser

In Moray, a Sverdlov-class cruiser steams about 33 NM north-east of Lossiemouth. The patrolling Nimrod finds it by radar and Moray Radar passes you a bearing and range. She shoots only if you attack her, press on after her warnings, or [things are very tense](soviet-forces.md#the-skirmish).

1. Open `?region=moray&start=airborne&objective=free` and climb to about 5,000 ft. Moray Radar can only give you positions while it can see you.
2. Fly the bearing you are given. Calls repeat as you close, and the radar picture in **Comms** lists the ship.
3. Pass within 2 NM for five seconds. Your crew report a Soviet cruiser, and Moray Radar and the radar picture use that name from then on.

For a short version add `&cruiser=close`. The ship then starts about 7 NM away, 45° to the right of your nose.

The ship's size, gun numbers and 18-knot cruising speed are [published](https://en.wikipedia.org/wiki/Sverdlov-class_cruiser). Its visit, track, pennant number and deck layout are game choices. The Nimrod's 40 NM limit borrows the [published range](https://en.wikipedia.org/wiki/ASV_radar) of the earlier ASV 13 radar against a destroyer in a calm sea.

## Attacking the cruiser, and what follows

For a quick try, open `?region=moray&start=airborne&objective=target&target=cruiser&cruiser=close`. You start pointing at her, about 7 NM away. Links with `cruiser` leave the saved world alone.

In an ordinary flight, the map offers **Strike cruiser** once she has been identified and while her last report is still on the plot. Until you are within 2 NM the navigator steers you to where she was last reported, not to where she really is. Bombs count anywhere along her 210 m hull, and her damage is saved with the Moray world. Another cruiser takes her place after two hours of flying.

| Hits | Practice ship | Cruiser |
|---|---|---|
| 1 | Slows to about a third, burns | The same |
| 2 | Stops, lists, stays afloat | Slows, floods a little more |
| 3 | Sinks in about 7 minutes | Stops, stays afloat |
| 4 | Sinks in about 3 minutes | Sinks in about 10 minutes |
| 5 to 8 | – | Sinks in 5 minutes down to 2 |

Ships lose way over half a minute, list towards the side that was hit and go down by whichever end was hit. Fires die down over 20 minutes. To watch, add `&hits=6&inspect=cruiser` to a `cruiser` link: the camera then stays beside her while your aircraft flies on.

**She shoots only if you attack her, press on after her warnings, or [things are very tense](soviet-forces.md#the-skirmish).** Watching and shadowing are always safe, however close, and so is a later flight, even while the alert is high. A few seconds after a bomb hits or lands within 500 m, she opens fire at up to about 4 NM and keeps it up until five minutes after your last attack. Dark puffs show the bursts and **UNDER FIRE** appears. She aims where a steady course would take you, so keep turning. **Get low:** below about 500 ft the sea's echo hides you from her gun radar. At 100 ft she can only follow you to about 1.4 NM and aims much worse, and shells that miss low go into the sea. When the navigator says her gun radar has gone, stay down: if you climb back into view she needs a few seconds to find you again. Each hit silences her for 20 seconds, which is your chance to get clear, and slows her fire after that. Three silence her for good. `RETURN_FIRE` in `src/shipGuns.ts` is the single setting: `attacked` or `off`.

Moray's alert state is normal, raised or high, and heads the air picture in **Comms → Radar**.

| What you do | Effect |
|---|---|
| Watch or shadow her | None |
| Bomb within 500 m of her | Alert raised |
| Hit her, or sink her | Alert high |
| Leave her alone | It halves every 15 minutes of flying. One hit is back to normal in about 33 minutes |

Moray Radar tells you to cease the attack and announces each change. At a higher alert the Phantoms fly routine patrols sooner, turn round faster and are sent after contacts farther out. Bombing the practice ships has no effect on it.

All of these figures, the wording and the reactions are game choices, not history.

## Damage to your own aircraft

Damage comes from the cruiser's guns, in a fight with her, and from how you fly:

| Cause | When |
|---|---|
| The cruiser's shells | They burst within 30 m of you |
| Your own bombs | They go off within 45 m of you, so in level flight stay above about 150 ft to drop. A whole stick does no more harm than its nearest bomb |
| Overstress | Beyond +7.5 or -5 G, and only if you hold it. Full stick alone does not bend her, even with take-off trim left on, though that can bring up the warning at high speed. Full stick while you keep trimming nose-up does. **OVER-G · EASE OFF** shows and the red lights flash for a second or more before anything bends |
| A very hard landing | Touching down at more than 7 m/s (about 1,400 ft/min) |

The line under the mission text names what is wrong. A damaged wing makes her roll that way, torn skin and a damaged engine slow her, a fuel leak empties the tanks and damaged controls answer less. Opposite stick can always hold her level. A new flight gives you a sound aircraft; there are no repairs in flight or on deck yet.

Touching the sea, hitting the ground upside down or at more than 15 m/s, or missing Ark Royal's deck ends the flight: the aircraft is lost and you choose **RESTART FLIGHT** or **NEW FLIGHT**. A gentle wheels-up landing on land is still survivable. Hits you made on ships are kept.

Under fire you see tracer from her light guns, hear shells burst and feel the close ones shake the view. The tracer is for show and never hits; only the dark bursts from her main guns do.

In the cockpit, being shot at has its own warnings:

- The radar warner buzzes about two and a half seconds before she fires, and the navigator calls the clock direction. It chirps every few seconds while she tracks you.
- A line at the top shows **GUN RADAR** or **UNDER FIRE** with the direction, and any damage.
- A hit sounds a two-tone alarm, flashes two red lights beside the sight and lights the **ENGINE**, **FUEL**, **CONTROLS** or **AIRFRAME** caption. The navigator says what was hit.

The Buccaneer did carry a radar warning receiver, the ARI 18228, [in the rear cockpit](https://on-target-aviation.com/harrier.html), which is why the navigator calls it. No source was found for the pilot's warning lights, so the lights, captions, sounds and wording are provisional. The navigator's directions are spoken; the rest of the new wording is captions only.

To try damage, add `&damage=port,fuel` to a link. The aircraft then starts airborne at about 6,000 ft. The choices are `port`, `starboard`, `engine`, `fuel` and `controls`. All limits and effects are game choices.

## Runway practice

On the map, choose **Land at Lossiemouth** or **Land at Kinloss** to pick a runway. The navigator gives a bearing and distance for each leg of the approach: follow **DOWNWIND**, **BASE** and **JOIN** to line up. A link with `start=lossie-final` puts you straight onto the practice descent to 05. Asking for an airfield with another objective active still gives a direct fix to it. See [choosing a runway](airfields.md#choosing-a-runway).

On final, the arrow and three-digit heading show the turn to make. The second line describes your current position. For example, **20 M R OF LINE** means the aircraft is 20 metres right of centre. Range is measured to the game's aiming point 300 m beyond the threshold. The 130 kt cue and the gear, flap and blow prompts reflect the simulator's practice setup.

Select **NAV → Talk me down** in the Moray area for a radar controller who gives headings, heights and corrections to the centreline and glidepath. See [being talked down](airfields.md#being-talked-down). Without it, the navigator gives the corrections on final. Watch for **GO AROUND** if the approach is badly off near the strip. After touchdown the display shows the runway remaining as you slow. All controls stay with the pilot.

## Asking the navigator

Tap **NAV** or press **Q** in flight or while paused. Tap an instruction or press its number. After a position report, ask **On course?**, **How long?** or **Which way?** for a fresh course check, estimated time at the current closing speed or a clock direction with bearing. **Say again** repeats the last answer. **Back** returns to the full menu and **Done** closes it. Routine vectors include a bearing and alternate clock references. Tap outside the menu, press **Q** or press **Escape** to dismiss it.

| Key | Instruction | Response |
|---|---|---|
| 1 | Target | Bearing and distance to the selected ship. Follow up with **7** for damage or **8** for the next ship. |
| 2 | Status | Gear, hook and stores. The caption includes flap setting and, for strikes, release mode. |
| 3 / 4 | Lossiemouth / Kinloss | Bearing and range to the airfield. Asking leaves the selected destination unchanged. |
| 5 | Talk me in / Talk me down | More frequent guidance on the current leg. Includes range on a steady run or distance calls on a stable final. Choose **End guidance** to return to normal. For an airfield in the Moray area it asks for a [radar talk-down](airfields.md#being-talked-down) instead. |
| 6 | Say again | Repeats the last report, including the original numbers. Ask for a fresh bearing to update them. |
| 7 | Quiet / Resume calls | Stops all unsolicited reports, including warnings. The navigator still answers requests. |
| 8 | Mute voice / Unmute voice | Toggles audio while leaving captions available. Y also works directly. |
| 9 | Ark Royal | Current bearing and distance to the carrier, or confirmation that you are aboard. |

Headings are three digits from grid north. Range is in nautical miles. Final approach distance calls use metres to match the deck display. The navigator reports and advises. The pilot retains control. No microphone is used.
