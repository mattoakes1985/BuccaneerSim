# HMS Ark Royal training

Choose **HMS Ark Royal** on the mission screen or open `/?region=moray&carrier=deck`. The flight starts secured to the bow shuttle. The airspeed indicator reads about 23 knots because the ship is moving through still air.

| Control | Keyboard | What happens |
| --- | --- | --- |
| Launch | Space | Runs the engines up, accelerates along the bow catapult and releases into normal flight. |
| Hook | Space in flight | Raises or lowers the hook. The label shows the selection. |
| Final | L | Restarts on a trimmed 24-second approach with gear, flaps, blow and hook set. |
| Deck | U | Resets on the catapult. |
| Air start / Runway | R / T | Leaves the carrier exercise for ordinary Moray flying. |

**Final** is also available at `/?region=moray&carrier=approach`. Let the first approach fly with the controls centred to see the third-wire catch. The ship turns gradually to starboard. The range and alignment display accounts for the ship moving during the approach. Left, right, high and low describe your position relative to the approach. A bolter leaves you in control. Increase power and ease the nose up to climb clear, or tap Final to try again.

![Reference alongside the simulator](../.ai-game/evidence/CV1-compare.jpg)

![Launch and recovery in Chrome touch emulation](../.ai-game/evidence/CV1-touch.jpg)

## Sources and tuning

- **Sourced layout.** The [Phantom F4K Ark Royal history](https://www.phantomf4k.org/hms-ark-royal) describes the post-refit 8.5° angled deck, four wires, catapults and 245 m ship length. The [1970 US Navy photograph](https://commons.wikimedia.org/wiki/File:Ark_Royal_R09_from_top_lauch_Buc_NAN1-71.jpg) published in *Naval Aviation News*, January 1971, guided the footprint and deck markings. The comparison includes that US federal public-domain image, with no photo in the game.
- **User-agreed scale.** The training footprint stretches the 245 m reference length to 294 m. Width, height, catapult travel, wire spacing and span use the same 1.2 scale on the estimated model. The Buccaneer and the rest of the world retain their existing sizes.
- **Characterisation.** The carrier steams at 12 m/s on a 12 km radius turn. The model has a level deck, a single working bow catapult, automatic launch rotation, a 69 m/s shuttle exit speed relative to the deck, a roughly 3.5° starting slope and 84 m of cable runout. The second catapult is scenery. The deck shape, island, hook geometry, capture window, trim and shuttle and cable forces are approximations for the game. There is no sea heave, wind or deck crew. The stern and island use simple collision volumes.
- **Assets.** The existing ship kit, wake and Babylon.js renderer are reused, with earcut for the footprint. The [FlightGear UK R09 listing](https://sites.google.com/view/fgukhangar/flightgear-uk-home-page/hangar/ai-and-multiplayer-ships/hms-ark-royal-r09) was considered. The game uses original procedural geometry and paint so the scaled deck, cables and wheel contact share the same coordinates. No third-party ship mesh or texture was imported. Existing [Buccaneer credits](../public/models/CREDITS.md) apply.
