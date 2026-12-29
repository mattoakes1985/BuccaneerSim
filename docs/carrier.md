# HMS Ark Royal training

Choose **Moray → Ark Royal · catapult** and any objective or open `/?region=moray&carrier=deck`. The flight starts secured to the bow shuttle. The airspeed indicator reads about 23 knots because the ship is moving through still air.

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

## Refuel and rearm

After a recovery, release the wire and follow **SERVICE BAY** in the guidance to the orange corner marks on the bow. Stop inside them with power at idle, then press **R** or select **Service**. Choose 50%, 75% or full fuel and a load of 4, 6 or 8 bombs. Both run together on simulation time and stop if you add power or roll. Bombs already hung stay on. Then loop to port, line up on the shuttle and attach as usual. The flight continues with the same ships, damage and clock.

The engines now burn fuel, shown as **FUEL** in the readout and on the cockpit gauge, and the weight falls with it. They stop when it runs out. A carrier start has about a third of a tank.

Capacity (5,600 kg), zero-fuel weight (13,600 kg) and fuel use (0.63 lb/lbf/h) are estimates to check against a manual. Pumping speed (100 kg/s), three seconds per bomb, the ship's stock (20,000 kg and 24 bombs, refilled at 10,000 kg and 12 bombs an hour and kept between flights in Moray) and the bay position are game tuning. Bombs do not yet change the aircraft's weight or drag. Deck crew do not react to servicing, and the bay is not reserved against other aircraft (E25.4).

![Service bay and menu](../.ai-game/evidence/E25.2-service.jpg)

![Reference alongside the simulator](../.ai-game/evidence/CV1-compare.jpg)

![Launch and recovery in Chrome touch emulation](../.ai-game/evidence/CV1-touch.jpg)

## Sources and tuning

- **Sourced layout.** The [Phantom F4K Ark Royal history](https://www.phantomf4k.org/hms-ark-royal) describes the post-refit 8.5° angled deck, four wires, catapults and 245 m ship length. The [1970 US Navy photograph](https://commons.wikimedia.org/wiki/File:Ark_Royal_R09_from_top_lauch_Buc_NAN1-71.jpg) published in *Naval Aviation News*, January 1971, guided the footprint and deck markings. The comparison includes that US federal public-domain image, with no photo in the game.
- **User-agreed scale.** The training footprint stretches the 245 m reference length to 294 m. Width, height, catapult travel, wire spacing and span use the same 1.2 scale on the estimated model. The Buccaneer and the rest of the world retain their existing sizes.
- **Characterisation.** The carrier steams at 12 m/s on a 12 km radius turn. The model has a level deck, a single working bow catapult, automatic launch rotation, a 69 m/s shuttle exit speed relative to the deck, a roughly 3.5° starting slope and 84 m of cable runout. The second catapult is scenery. The deck shape, island, hook geometry, capture window, trim and shuttle and cable forces are approximations for the game. The sea stays level and there is no wind. The stern and island use simple collision volumes.
- **Assets.** The existing ship kit, wake and Babylon.js renderer are reused, with earcut for the footprint. The [FlightGear UK R09 listing](https://sites.google.com/view/fgukhangar/flightgear-uk-home-page/hangar/ai-and-multiplayer-ships/hms-ark-royal-r09) was considered. The game uses original procedural geometry and paint so the scaled deck, cables and wheel contact share the same coordinates. No third-party ship mesh or texture was imported. Existing [Buccaneer credits](../public/models/CREDITS.md) apply.

## Deck activity

Look to starboard from the shuttle. The director in yellow raises both arms during the engine run-up and gives the launch signal as the shuttle moves. Teams inspect aircraft, signal, keep watch, use radios, gesture in pairs and run or walk between stations. Their movement follows simulation time and freezes on pause. At long range individual figures are hidden.

[Deck views](../.ai-game/evidence/CV2-deck.jpg) · [Historical reference and in-game layout](../.ai-game/evidence/CV2-compare.jpg)

Seven folded Buccaneers, a Sea King, four tractors and five service carts ride with the ship. The aircraft and personnel are scenery. They add no collisions or changes to flight handling. The lineup, jersey colours, gestures and timing are artistic approximations. The jets share the player's paint and markings. The blue-grey helicopter is adapted from the airfield HAR.3. See the [model credits](../public/models/CREDITS.md) for attribution. Run `python3 scripts/build-deck-aircraft.py` with NumPy and Pillow after changing the source GLBs.

### Parked wing fold

| [Elvington photograph by Brian Burnell](https://commons.wikimedia.org/wiki/File:Buccaneer_S_2_-_Elvington_-_BB.jpg) | [Previous and revised simulator views](../.ai-game/evidence/CV3-fold.jpg) |
|---|---|
| ![Folded S.2 at Elvington](https://upload.wikimedia.org/wikipedia/commons/8/82/Buccaneer_S_2_-_Elvington_-_BB.jpg) | ![Parked jets on the bow](../.ai-game/evidence/CV3-fold.jpg) |

The parked model uses the [120° fold](https://www.faqs.org/docs/air/avbucc.html) and fits the hinge to the [19 ft 11 in folded span](https://www.historyofwar.org/articles/weapons_blackburn_buccaneer.html). The mesh measures 6.095 m across. The live rig uses the same hinge line and fold angle, with articulated outer flaps and ailerons. The hinge detail, four-second transit and deck control limits are game approximations.
