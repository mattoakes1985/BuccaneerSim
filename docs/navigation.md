# Map and navigation (E09)

Press **T** for the map and **E** to step through the points you can steer for. The map works in flight and while paused.

| Action | Keyboard | Mouse or touch | Controller |
|---|---|---|---|
| Open or close | T | MAP button | Create (bindable) |
| Next point to steer for | E | NEXT, or tap a mark | bindable, none by default |
| Add a waypoint | Enter (middle of the map) | tap empty map, or MARK | R3 while the map is open |
| Remove the waypoint | Delete | REMOVE | – |
| Move, zoom, centre | Shift + arrows, Page Up/Down, Home | drag, wheel or pinch, CENTRE | right stick moves |
| Ask Moray Radar for positions, yours included | – | RADAR | – |
| Fix position over a charted place | 0 | ON TOP | bindable, none by default |
| Stopwatch: start, stop, clear | S | ◷ button | bindable, none by default |

The plain arrow keys still fly the aircraft. A HOTAS binds "Map" and "Next map point" under **K**.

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
- Strike targets are marked where they were at the start of the flight. Ark Royal's true position is shown, on the assumption that her crews know it.
- Time to go is distance over present ground speed, as if already heading there.

## Sources

Coast, lochs and heights: OS Terrain 50, Open Government Licence. Town positions are National Grid references, checked against OS building data (Helmsdale has none to check against). The colours and symbols are original, after the general look of period topographical air charts; no chart was scanned or traced. The purple airfield symbols and height bands are not claimed to match a particular edition.

Provisional game values: all navigation errors and fix accuracies, twelve waypoints, arrival within 0.5 NM, contact life of 30 minutes.
