# Map and navigation (E09)

Press **T** for the map, **N** for the map with every mission listed, and **E** to step through the points you can steer for. The map works in flight and while paused.

The map opens small, in a corner, showing the aircraft and the job. Tap it, or press **N**, for the whole chart with its tools. Choosing a mission shrinks it again.

From the [navigator's seat](navigators-seat.md) the whole chart stays open beside the radar.

| Action | Keyboard | Mouse or touch | Controller |
|---|---|---|---|
| Choose a mission | N, then 1 to 9 | the row above the chart | – |
| Open or close | T | MAP button | Create (bindable) |
| Next point to steer for | E | NEXT, or tap a mark | bindable, none by default |
| Add a waypoint | Enter (middle of the map) | tap empty map, or MARK | R3 while the map is open |
| Remove the waypoint | Delete | REMOVE | – |
| Move, zoom, centre | Shift + arrows, Page Up/Down, Home | drag, wheel or pinch, CENTRE | right stick moves |
| Ask Moray Radar for positions, yours included | – | RADAR | – |
| Fix position over a charted place | 0 | ON TOP | bindable, none by default |
| Stopwatch: start, stop, clear | S | ◷ button | bindable, none by default |

## Missions

The row above the chart is the only place missions are chosen. With nothing selected, or after **‹ ALL**, it lists everything on offer. With a mark selected it lists what can be done there.

- **Investigate** a reported ship, or **Strike** the cruiser once she is identified.
- **Land** on Ark Royal, or on a runway at Lossiemouth, Kinloss or Inverness.
- **Steer to** an aircraft. Aircraft are the Phantoms' work, so this only asks the navigator for bearings.
- **Practise on** Alpha, Bravo or Charlie, only in a flight opened from a [practice link](strike.md).

Tapping a contact, or answering "Investigating" to a radar call, also makes it the navigator's target. From then on the map, the mission line, the navigator's voice and **Comms → Navigator → Target** all use its last reported position. A contact with no report for 30 minutes goes, and the mission line says so. A red ring marks the mission while you steer for something else, such as a waypoint on the way.

### Who reports what

Whoever's radar holds a contact reports it, to you, to the Phantoms and to the other patrol.

| Speaker | Reports | Reach |
|---|---|---|
| Watchman One (Shackleton) | unidentified aircraft, including low ones the radar ashore cannot see; steers the Phantoms to them | 60 NM from the aircraft |
| Mariner One (Nimrod) | ships | 40 NM from the aircraft |
| Moray Radar | your own radar service, scrambles, orders, alert states, traffic warnings, and any contact no patrol holds or whose patrol you cannot hear | 70 NM from Lossiemouth |

If the Nimrod is lost, Watchman reports ships too, out to 25 NM. An aircraft Watchman holds can also start a scramble. The ranges aloft are game values, and Watchman's radar has no sea clutter. Code: `holder` in `src/radioTraffic.ts` and the radars in `src/morayRadio.ts`.

### Orders

Moray Radar gives orders about the Soviet cruiser when the Nimrod has her on radar, you are flying, and you have no other mission. They do not come in training flights.

1. **Find her.** The first report of the ship asks you to investigate. Fly within 2 NM to name her.
2. **Shadow her.** Stay within 5 NM for four minutes in all. The mission line counts down. Leaving briefly is fine; after three minutes away the order lapses. Refuelling does not count against you.

Answer in **COMMS**, or pick **ORDER: …** on the map. What you do changes what follows:

| You | Theatre | Next order |
|---|---|---|
| shadow her until relieved | tension halves | after 30 minutes |
| say "Unable", or agree and then leave or never arrive | no change, but nobody is watching her: radar loses her and her mark on the map grows old | once she is found again, after 15 minutes, and she must be named afresh |
| do not answer | no change | after 8 minutes |
| attack her | tension rises as before | after 15 minutes |

A higher alert state turns the Phantoms round faster and sends them farther out. An unfinished order is not carried into the next flight: the controller asks again. While you are heading somewhere to land, you are told about contacts but not sent to them. The rules are in `src/orders.ts`; all times, distances and tension figures are provisional game values.

`src/missionChoices.ts` holds the list and the `Task` type. `assign` on the crew panel carries one out, so orders from elsewhere can use it too.

The plain arrow keys still fly the aircraft. A HOTAS binds "Map" and "Next map point" under **K**.

## The job in hand

While there is a job to do, the mission line says what is still wanted and the course and distance to it. What comes next is added for the first nine seconds. It is green while what you are doing counts. When the job is over, **✓** and the result take the whole line for 12 seconds, with what comes next. It is shown in every view, the cockpit included, and across the top of the map. The map rings the mark the job is about, last reported position only, and ticks it when done. Exercises and real calls share this through `src/taskStatus.ts`. With an unknown aircraft the job lasts until Sabre is heard to release you, and the line says so if you drift more than 5 NM away. Nothing is lost by drifting; it is a reminder. While you stay with a contact you have named, the navigator keeps its mark up to date out to 15 NM, so the distance shown and the job agree.

## Your position is an estimate

The aircraft on the map is where the navigator thinks you are. Each stretch flown is measured with up to 3.5% error in distance and 2.5° in track, both wandering slowly, so after a quarter of an hour at 400 kt the estimate is typically about a mile out. The dashed circle is the navigator's allowance for that, and is right nearly all the time. Bearings, times and waypoint changes all use the estimate.

- **ON TOP** says you are over a charted place: the point you are steering for if it is within reach, or else the nearest town, airfield or Ark Royal. If you press it over the wrong place, your position is wrong.
- **RADAR** gives your position to about half a mile when Moray Radar can see you. It is only used when it is better than what you have.
- Taxiing or parked, the position is known.

The BASE readout and the navigator's spoken bearings still use the true position, as a radio beacon would. Contacts reported "from you" are laid off from the estimate, so they share its error.

## How it works

- `src/navChart.ts` samples the same overview data the world is built from, so the coast matches what you fly over. North of the mapped area, land is generated in the world and on the chart alike, and is not real Caithness.
- `src/navigation.ts` holds the plot as plain data: waypoints A to L, contacts and the selected point. It is saved with the Moray world (`navigation` in the save).
- `src/deadReckoning.ts` holds the estimate, fixes and the stopwatch. It starts afresh from the true position each flight and is not saved.
- `src/mapPanel.ts` prints the chart a few rows per frame when first opened, then draws the plot five times a second.
- A contact is marked only when a radio call or a radar report gives its position (`contact` on `RadioTransmission`), in the round figures spoken. It does not move until reported again, shows its age, and goes after 30 minutes.
- Practice ships are marked where they are, because they tell you. A flight sent against the cruiser from a link is told where she was at the start. Ark Royal's true position is shown, on the assumption that her crews know it.
- Time to go is distance over present ground speed, as if already heading there.

## Sources

Coast, lochs and heights: OS Terrain 50, Open Government Licence. Town positions are National Grid references, checked against OS building data (Helmsdale has none to check against). The colours and symbols are original, after the general look of period topographical air charts; no chart was scanned or traced. The purple airfield symbols and height bands are not claimed to match a particular edition.

Provisional game values: all navigation errors and fix accuracies, twelve waypoints, arrival within 0.5 NM, contact life of 30 minutes.

## Exercises

Choose **Fly an exercise** in the start menu, or open `?region=moray&start=airborne&objective=exercise`. There are three kinds for the Buccaneer, and the same kind never comes twice running. The Phantom has [one of its own](phantom.md#practice-interceptions). Each ends in a debrief that compares it with the last one and the best one. Results are kept in the saved world, up to 60 of them. Add `&kind=ship`, `&kind=range` or `&kind=red` to a link to choose.

The state of the world shapes the next exercise. It shifts the odds and never settles them, and the crew are told why in words, never numbers:

- Bold Soviets make the attack on Ark Royal more likely, because Command wants to know how well she is guarded.
- When things are tense you stay closer to home, and Tain range is more likely.
- When Command trusts you, the first report is vaguer, the aims are tighter and there is always a surprise. When it does not, reports are better, the aims are easier and Tain range is more likely, which is a fair way back.
- How well you do moves that trust a little, and losing the aircraft costs some. Exercises never move tension or Soviet confidence.

The line under the mission always says what to do now and what comes next, and turns green when a stage is finished. An exercise is over when you have landed and slowed to taxi speed. Taxi in and park, and the debrief opens; pause to see it sooner. The map opens with both you and the job in view, until you move or zoom it. While you search, the ring is the area of the last report, not where the ship is.

### Attack on Ark Royal

You are the enemy. Fly to **Attack start** on the map, then attack her. The release is simulated: no bomb leaves the aircraft while the exercise is on, and tension does not change. You are judged on where the bombs would have fallen and on how long she had you on radar before the release, which should be 100 seconds or less (80 to 130, depending on trust). Low flying keeps you hidden longer; an aircraft unseen for 20 seconds has to be found again. The debrief says when you were seen, and by whom. If you take a real task instead, your bombs are real again.

### Tain range

Four bombs, one on each pass, within 15 minutes of flying. The range controller gives the distance and clock direction of each. An average miss of 80 m or less meets the aim. Do what the controller says: things can change. Drop from above 300 ft, well clear of your own blast. Rosehearty and Garvie Island are outside the present terrain.

### Finding a ship

You are told where a hostile ship was reported, to sink her within 15 minutes of flying and to stay below 500 ft near her. The report is a few miles out, and other things may change on the way.

- Nothing helps you aim until your crew recognise her: pass within 2 NM for five seconds. The target is a hulk with orange bands. If you pass Alpha, Bravo or Charlie, your crew say she is not the target.
- After four minutes of searching near the reported position you are given a better one.
- Two hits stop her. You are then told where to land. Landing ends the exercise, and the debrief opens once you have parked. Losing the aircraft opens it at once. **NEXT EXERCISE** starts another.
- The mission line begins with **EXERCISE**. Taking another task on the map or over the radio sets the exercise aside with its clock stopped, at no cost. Choose it on the map to carry on.
- A real call opens with "No duff, no duff", the services' words for "this is not part of the exercise". Agree to it and the mission line begins with **REAL**; the exercise waits and is taken up again by itself once the controller is done with you. Say "Unable" and the exercise carries on, with the usual cost of turning an order down.
- Most exercises run to the end. While one is on, the patrols deal with contacts among themselves and say nothing to you unless you are being asked to do something. The chance of being asked is the same every minute, about once an hour on average and more often when the alert state is up (`UNDISTURBED_SECONDS` in `src/orders.ts`), and only if there is something to ask about. A fight or a warning from the cruiser always gets through. Links with `cruiser` or `bear` interrupt the first exercise as soon as there is something to ask.
- It is flown in the saved Moray world with your real fuel and bombs. Hits on the hulk do not change tension. Bombs on any other ship are real, and the debrief says so.

Add `&exercise=<number>` to repeat one on the usual terms, whatever the state of the world, and `&inspect=exercise` to look at the hulk. That link gives a ship to find unless `&kind=` says otherwise. The rules are in `src/exercise.ts`, `src/rangeExercise.ts`, `src/redExercise.ts` and `src/exerciseResults.ts`. All positions, limits and wording are game choices, and the new wording is captions only.
