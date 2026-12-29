# Map and navigation (E09)

Press **T** for the map and **E** to step through the points you can steer for. The map works in flight and while paused.

| Action | Keyboard | Mouse or touch | Controller |
|---|---|---|---|
| Open or close | T | MAP button | Create (bindable) |
| Next point to steer for | E | NEXT, or tap a mark | bindable, none by default |
| Add a waypoint | Enter (middle of the map) | tap empty map, or MARK | R3 while the map is open |
| Remove the waypoint | Delete | REMOVE | – |
| Move, zoom, centre | Shift + arrows, Page Up/Down, Home | drag, wheel or pinch, CENTRE | right stick moves |
| Ask Moray Radar | – | RADAR | – |

The plain arrow keys still fly the aircraft. A HOTAS binds "Map" and "Next map point" under **K**.

## How it works

- `src/navChart.ts` samples the same overview data the world is built from, so the coast matches what you fly over. North of the mapped area, land is generated in the world and on the chart alike, and is not real Caithness.
- `src/navigation.ts` holds the plot as plain data: waypoints A to L, contacts and the selected point. It is saved with the Moray world (`navigation` in the save).
- `src/mapPanel.ts` prints the chart a few rows per frame when first opened, then draws the plot five times a second.
- A contact is marked only when a radio call or a radar report gives its position (`contact` on `RadioTransmission`), in the round figures spoken. It does not move until reported again, shows its age, and goes after 30 minutes.
- Strike targets are marked where they were at the start of the flight. Ark Royal's true position is shown, on the assumption that her crews know it.
- Time to go is distance over present ground speed, as if already heading there.

## Sources

Coast, lochs and heights: OS Terrain 50, Open Government Licence. Town positions are National Grid references, checked against OS building data (Helmsdale has none to check against). The colours and symbols are original, after the general look of period topographical air charts; no chart was scanned or traced. The purple airfield symbols and height bands are not claimed to match a particular edition.

Provisional game values: twelve waypoints, arrival within 0.5 NM, contact life of 30 minutes.
