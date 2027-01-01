# The navigator's seat (E14.1)

Open `?region=moray&start=airborne&objective=exercise&seat=back` to begin in the back of the Buccaneer. In any flight, press **/** , or pause and choose **NAVIGATOR'S SEAT**, or on a phone **•••** then **NAV SEAT**. She must be in the air, clean, roughly level and above about 350 ft.

You have the chart and stopwatch on the left, the radar in the middle and the pilot's orders on the right. He flies what he is told until you go forward again. When you do, he keeps flying until you first touch the controls. Take-off and landing are done from the front.

| Order | Button | Keyboard |
|---|---|---|
| Turn 10° or 30° | ◀ ▶ | ← → for 10° |
| Steer for the point chosen on the chart, and keep to it | STEER TO … | – |
| Height: 300, 500 or 1,000 ft above the ground, or 2,000 to 10,000 ft above the sea | − + | ↓ ↑ |
| Speed, 300 to 480 kt | − + | − = |
| Attack the target in level passes | ATTACK | – |
| Let him drop on the attack; again to hold | CLEAR TO DROP | Space |
| Look out of the window, and back | VIEW | C |
| Front seat | FRONT SEAT | / |

- Up to 1,000 ft he follows the shape of the ground or sea at the height ordered, starting up early for steep hills. From 2,000 ft he keeps that height above the sea. If the ground comes within about 500 ft of him he stays higher, tells you, and tells you when he is going back down.
- He answers every order over the intercom, says when he has reached the height or speed, and asks to be cleared on a bombing run. The line above his buttons shows what he is still working towards. He uses the airbrakes to lose speed: 420 to 300 kt takes about 12 seconds.
- **ATTACK** is there once the crew have a target. He goes to where the chart has her until she has been seen, then runs in, carries on past and turns back. Cleared, he drops two bombs a pass; one on Tain range, in a simulated attack or with RIPPLE set. RIPPLE still drops the whole load.
- The navigator's routine bearings stop while you are the navigator. Radio calls, exercise orders and warnings still come through.

## Rear cockpit view

The observer's eye uses the shared Buccaneer canopy and inter-seat shield. An original Blender
asset fits the scope hood, switch banks, sill liners, side consoles and seat trim around that
structure. The chart, live radar and pilot orders remain the playable instruments. **VIEW**
or **C** clears those panels so you can look around the physical station.

## The radar

It sweeps 65° each side of the nose and paints land and ships, and names nothing. Tap an echo to make it a waypoint on the chart and steer for it. The mark is laid off from where the navigator thinks you are, so it shares that error, and it does not follow the ship: tap her again to move it. The button changes the range: 10, 20 or 40 NM.

The horizon and high ground hide ships. At 300 ft a ship drops below the horizon at about 30 NM; from higher up she shows at 40. Going low hides you and blinds you.

## Code

- `src/orderedPilot.ts`: the pilot, the height he needs over the ground ahead, and the attack passes. Runs each simulation tick.
- `src/pilotCalls.ts`: what he says and when. The words are the `pilot…` lines in `src/navigatorLines.json`.
- `src/surfaceRadar.ts`: the beam, land, ships and horizon.
- `src/navigatorSeat.ts` and `.css`: the station, orders and changing seats. `pin`, `lay` and `steering` on the map panel are its use of the chart.

Heights, speeds, radar range and angles, bombs a pass and all margins are provisional game values.

Not yet: Doppler and a radar fix on a coastline, live radar on the in-cabin scope, landing with the player in the back, and the Phantom's back seat.
