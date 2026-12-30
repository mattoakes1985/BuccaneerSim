# HMS Ark Royal training

Choose **Ark Royal** in the start menu or open `/?region=moray&carrier=deck`. The flight starts secured to the bow shuttle. The airspeed indicator reads about 23 knots because the ship is moving through still air.

| Control | Keyboard | What happens |
| --- | --- | --- |
| Launch | Space | Runs the engines up, accelerates along the bow catapult and releases into normal flight. |
| Hook | O in flight | Raises or lowers the hook. The label shows the selection. |
| Release wire | O after stopping | Frees the aircraft to taxi and raises the hook. |
| Taxi | Left/right arrows, +/−, W | Steer with the nose wheel, adjust power and hold W for wheel brakes. |
| Attach to catapult | Space while taxiing | Couples to the bow shuttle when the aircraft is on the track, nearly stopped and facing the bow. |
| Refuel or rearm | R in the service bay | Opens the deck service menu. Keys 1–3 choose fuel, 4–6 choose bombs. |
| Fold or extend wings | Z on deck | Stop and bring the power to idle, then select **Fold wings** or **Extend wings**. |
| Final | L | Restarts on a trimmed 24-second approach with gear, flaps, blow and hook set. |
| Deck | U | Resets on the catapult. |

**Final** is also available at `/?region=moray&carrier=approach`. Let the first approach fly with the controls centred to see the third-wire catch. The ship turns gradually to starboard. The range and alignment display accounts for the ship moving during the approach. Left, right, high and low describe your position relative to the approach. A bolter leaves you in control. Increase power and ease the nose up to climb clear, or choose **Pause → New Flight** to change starts.

After the aircraft stops on the wire, use **Release wire** and taxi clear. The guidance shows your landing-area clearance and the distance and direction to the bow catapult. Line up on the yellow track facing the bow and brake at the shuttle. **Attach cat** couples the aircraft and aligns it to the track. The next press of **Launch** starts the catapult run.

The fold mechanism holds the wheel brakes and idle power during travel. Power is limited to taxi while folded. Both catapult attachment and launch require the wings fully extended. Use the chase camera to see the fold.

## Being talked down to the deck

Choose **Land on Ark Royal** on the map, or press **9** until she comes up. Within 30 NM you call the ship and her controller brings you in without being asked: headings and heights to a six-mile final, then the centreline and glidepath by the mile, and in the last kilometre a call every couple of seconds until the wires. **Q**, **Approach** starts or ends it. Asking the navigator for quiet stops it starting by itself.

- The line under the mission gives the heading and height to fly, then the distance, line, slope and anything still to do (**GEAR**, **HOOK**, **FAST**, **SLOW**, **FLAP 4**, **BLOW**). The sight shows the most useful one of these, such as **LEFT 352°** or **HIGH**.
- The map draws five miles of the way in behind the ship.
- A foul deck or an unsafe approach is a wave-off, and a bolter is called. Either way you are brought round again.

The ship moves and turns, so `src/shipTalkdown.ts` works out where the deck will be when you arrive and gives `src/talkdown.ts` that as a still runway. Miles are miles to fly, about a fifth more than the distance to the ship. In tests a pilot who does only what they are told arrives within 8 m of the line and 7 m of the slope at 250 m, from 60 random starts up to 35 km away. Tolerances and wording are game choices, and Royal Navy practice has not been checked.

## Deck marshal

Once you are stopped in the wires, a marshal in yellow comes out ahead of the nose. When you release the wire they walk ahead of you, facing you and signalling: come ahead, turn left, turn right, slow down, stop or hold. The guidance line repeats the signal and shows in the cockpit while you are on the deck. If you are below three-quarters fuel or have fewer than four bombs they bring you to the service bay first, then round to port, aft and up behind the shuttle, where the launch director takes over. Otherwise they send you straight round. They hold you while Ark Royal's own Buccaneer crosses ahead. You can ignore them; they pick you up again further along the route.

If you turn too gently they ask for a harder turn, and call stop while a full turn would still keep you on the deck. Then creep round with full steering. If there is no room left, stop and press **Space**, or tap **Push back**: the crew push you back 12 m. No tractor is shown. An aircraft at rest with idle power now stays where it is on the moving deck.

`src/deckMarshal.ts` holds the route, the signals and the marshal's walk. Fixed marshals were tried first and were out of view for much of the taxi; measured along simulated taxis, even eleven well-placed ones covered only half of it. A test drives an aircraft that obeys only the signals from the wires to the catapult and checks that the marshal stays in view. The arm positions for ahead, turns, slow and stop follow [standard marshalling signals](https://baatraining.com/blog/10-most-common-aircraft-marshalling-signals); hold, the route and the walking marshal are game choices, and 1970s Royal Navy practice has not been checked.

## Refuel and rearm

After a recovery, release the wire and follow **SERVICE BAY** in the guidance to the orange corner marks on the bow. Stop inside them with power at idle, then press **R** or select **Service**. Choose 50%, 75% or full fuel and a load of 4, 6 or 8 bombs. Both run together on simulation time and stop if you add power or roll. Bombs already hung stay on. Then loop to port, line up on the shuttle and attach as usual. The flight continues with the same ships, damage and clock.

The engines now burn fuel, shown as **FUEL** in the readout and on the cockpit gauge, and the weight falls with it. They stop when it runs out. A carrier start has about a third of a tank.

Capacity (5,600 kg), zero-fuel weight (13,600 kg) and fuel use (0.63 lb/lbf/h) are estimates to check against a manual. Pumping speed (100 kg/s), three seconds per bomb, the ship's stock (20,000 kg and 24 bombs, refilled at 10,000 kg and 12 bombs an hour and kept between flights in Moray) and the bay position are game tuning. Bombs do not yet change the aircraft's weight or drag. Deck crew do not react to servicing, and the ship's own Buccaneer keeps out of the bay while you are in it.

![Service bay and menu](../.ai-game/evidence/E25.2-service.jpg)

![Reference alongside the simulator](../.ai-game/evidence/CV1-compare.jpg)

![Launch and recovery in Chrome touch emulation](../.ai-game/evidence/CV1-touch.jpg)

## Sources and tuning

- **Sourced layout.** The [Phantom F4K Ark Royal history](https://www.phantomf4k.org/hms-ark-royal) describes the post-refit 8.5° angled deck, four wires, catapults and 245 m ship length. The [1970 US Navy photograph](https://commons.wikimedia.org/wiki/File:Ark_Royal_R09_from_top_lauch_Buc_NAN1-71.jpg) published in *Naval Aviation News*, January 1971, guided the footprint and deck markings. The comparison includes that US federal public-domain image, with no photo in the game.
- **User-agreed scale.** The training footprint stretches the 245 m reference length to 294 m. Width, height, catapult travel, wire spacing and span use the same 1.2 scale on the estimated model. The Buccaneer and the rest of the world retain their existing sizes.
- **Characterisation.** The carrier steams at 12 m/s on a 12 km radius turn. The model has a level deck, a single working bow catapult, automatic launch rotation, a 69 m/s shuttle exit speed relative to the deck, a roughly 3.5° starting slope and 84 m of cable runout. The second catapult is scenery. The deck shape, island, hook geometry, capture window, trim and shuttle and cable forces are approximations for the game. The sea stays level and there is no wind. The stern and island use simple collision volumes.
- **Assets.** The existing ship kit, wake and Babylon.js renderer are reused, with earcut for the footprint. The [FlightGear UK R09 listing](https://sites.google.com/view/fgukhangar/flightgear-uk-home-page/hangar/ai-and-multiplayer-ships/hms-ark-royal-r09) was considered. The game uses original procedural geometry and paint so the scaled deck, cables and wheel contact share the same coordinates. No third-party ship mesh or texture was imported. Existing [Buccaneer credits](../public/models/CREDITS.md) apply.

## Ark Royal's own Buccaneer

One Buccaneer, callsign Lance One, works from the ship by itself. It lands on the wires, folds its wings, taxies forward past the port side of the catapult to its stand on the port bow, turns round for four minutes, then taxies aft and round behind the shuttle, spreads its wings, launches and flies a ten-minute circuit of the ship. All of it is measured on the moving deck. It uses the same sortie lifecycle as the Phantoms (`src/aiSortie.ts`); `src/arkBuccaneer.ts` holds only the ship's plan. It is kept in the saved Moray world.

It waits for you. It stays parked while you are on the catapult, in the service bay, taxiing, in the wires or within 5 km on final. It stops short if you are in its way, and goes round if you are on the landing area, close ahead on final or on its stand. If you are on the shuttle it can still land and taxi past to port. You cannot attach while it is at the shuttle, or launch while it is ahead of you on the track. The guidance says when to hold or go round, and Ark Royal calls a foul deck. Nothing stops you landing on a foul deck, and there are no collisions between aircraft yet. The rules are in `src/deckTraffic.ts`.

- `/?region=moray&carrier=deck&ark=20` sits you on the catapult with it about a minute from landing.
- `/?region=moray&carrier=deck&inspect=ark&ark=20` follows it instead; `ark=<seconds>` starts later in the cycle. These links do not touch the saved world.

The route, circuit, timings, callsign and clearances are provisional game values. It does not draw on the ship's fuel yet.

## Deck activity

Look to starboard from the shuttle. The director in yellow raises both arms during the engine run-up and gives the launch signal as the shuttle moves. Teams inspect aircraft, signal, keep watch, use radios, gesture in pairs and run or walk between stations. Their movement follows simulation time and freezes on pause. At long range individual figures are hidden.

[Deck views](../.ai-game/evidence/CV2-deck.jpg) · [Historical reference and in-game layout](../.ai-game/evidence/CV2-compare.jpg)

Six folded Buccaneers, a Sea King, four tractors and five service carts ride with the ship. These aircraft and the personnel are scenery. They add no collisions or changes to flight handling. The lineup, jersey colours, gestures and timing are artistic approximations. The jets share the player's paint and markings. The blue-grey helicopter is adapted from the airfield HAR.3. See the [model credits](../public/models/CREDITS.md) for attribution. Run `python3 scripts/build-deck-aircraft.py` with NumPy and Pillow after changing the source GLBs.

### Parked wing fold

| [Elvington photograph by Brian Burnell](https://commons.wikimedia.org/wiki/File:Buccaneer_S_2_-_Elvington_-_BB.jpg) | [Previous and revised simulator views](../.ai-game/evidence/CV3-fold.jpg) |
|---|---|
| ![Folded S.2 at Elvington](https://upload.wikimedia.org/wikipedia/commons/8/82/Buccaneer_S_2_-_Elvington_-_BB.jpg) | ![Parked jets on the bow](../.ai-game/evidence/CV3-fold.jpg) |

The parked model uses the [120° fold](https://www.faqs.org/docs/air/avbucc.html) and fits the hinge to the [19 ft 11 in folded span](https://www.historyofwar.org/articles/weapons_blackburn_buccaneer.html). The mesh measures 6.095 m across. The live rig uses the same hinge line and fold angle, with articulated outer flaps and ailerons. The hinge detail, four-second transit and deck control limits are game approximations.
