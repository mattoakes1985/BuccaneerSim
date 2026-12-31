# Soviet forces and the three measures

Soviet ships and aircraft have their own reasons for being here. They start, change and finish things whether or not the player is involved. `src/sovietForces.ts` decides what they do; `src/measures.ts` holds the three measures and every amount that moves them.

## What they do

| | Aims | What changes their minds |
|---|---|---|
| Bear | look for Ark Royal, test the coast, visit the cruiser, or just pass by | Company may turn it back. If nobody comes it may circle the ship, or try the coast again closer in. |
| Badger | look for Ark Royal, test the coast, or just pass by | As for the Bear. It is a jet: faster, lower over the ship (800 ft against 1,500 ft), and it rests longer between visits. |
| Cruiser | watch the approaches, follow Ark Royal, come inshore, or leave | Calm shadowing for over three minutes may send her away once she is left alone. Two low passes make her stay. Bombs make her withdraw. |

Each crew has its own nerve. With confidence and tension it sets the odds; nothing is certain. Rests, routes, heights and distances vary each time.

The Bear and the Badger plan separately, so both can be about at once. Lossiemouth has one pair of Phantoms to send. A pair seeing off the first can be sent straight on to the second, once it is well clear and if it took off less than 30 minutes ago (`SENT_AGAIN_SECONDS` in `src/theatre.ts`). Otherwise the second goes unmet unless the player goes. `src/badgerPatrol.ts` holds how the Badger flies, `AircraftType` in `src/sovietForces.ts` what each type does and how often. `?region=moray&start=airborne&objective=free&badger=0` brings one close, and `&inspect=badger` follows it.

Between flights they live through two to six hours. The world clock, repairs, tension and the British side stand still. Contacts and unfinished orders are cleared, because by then nobody knows where they are. A flight of under three minutes counts as a false start and nothing moves on. The same state and seed always play out the same way; the time between flights is what brings in something new, so opening the same save twice gives two different scenes. Scene links such as `?bear=`, `?badger=` and `?cruiser=` begin as they always did.

The start menu says what they did and, where it is known, why (`src/sovietSignals.ts`). The hours between two flights are lived when the menu opens, or at the start of the flight if the player is quicker.

## The three measures

| Measure | Question | Moved by |
|---|---|---|
| Soviet confidence | What do they think they can get away with? | How long the whole British force takes to respond, whoever goes; nobody coming at all; a little by aggression; either way by an attack |
| Tension | How close is everyone to shooting? | Aggressive flying, bombs, turning away when warned |
| Command's trust | What will they let the player do? | Only the player's own conduct |

- Each encounter gets one verdict, once it is over. Repeating a pass earns nothing. Bombs are the exception for tension, which jumps as they fall.
- The wait for a response runs from when an aircraft comes within Moray Radar's range, or a ship reaches her station, until anyone British is with them. A quick answer lowers confidence and a slow one raises it. It never touches trust.
- Turning down a call costs no trust. Agreeing to a job and leaving it does.
- Exercises move only trust, through `judgeExercise`, once, when the debrief opens. All three measures shape the next one (`kindOdds` and `termsFor` in `src/exerciseResults.ts`).
- What happens between flights counts for a fifth as much, so the player's own flights matter most.
- Tension fades over a flight or two, confidence over several, and trust slowest.
- After a fight tension has a floor of 50 out of 100. The floor halves in about 24 hours of the Soviets' clock, roughly six flights, and each encounter handled well takes 15% off it.

## The skirmish

`src/skirmish.ts` steps once a second between the two sides. A fight is short, local and about the cruiser only.

| Stage | What happens |
|---|---|
| Warning | She trains her guns on you, which the radar warner hears, and tells you to keep clear. On a calm day only a low pass within 700 m does it; at the worst, anything within 2.7 NM. Open bomb doors while closing inside 3 NM also count. Shadowing at 3 to 5 NM is always safe. |
| Last warning | After 20 seconds of pressing on: shots into the sea ahead, and Moray Radar tells you to open out. Coming back within ten minutes goes straight to this. |
| Fire | Each further 12 seconds is a roll of the dice, and adds 8 to tension. There is no chance below 30, and never a certainty. |
| Rash | Above 60, she may open fire on the Nimrod without anything from you. The odds are small each second, and none for an hour after a fight. |
| Weapons released | By radio, 8 seconds after she fires. With low trust, or if you pressed on after a warning, it takes 40. If you bombed her without leave it never comes. |
| End | She breaks off (a roll every 20 seconds, likelier with each hit, a timid captain or low confidence), you stay 5 NM clear for 20 seconds, she is stopped, you are lost, or Command calls a cease fire. |

What it leaves: one verdict for the visit (`defended`, `provoked` or `attacked`), the tension floor, and whatever was lost. A fight in progress is not saved; its consequences are, as they happen. The Bear and the Phantoms take no part yet.

To try it: `?region=moray&start=airborne&objective=free&cruiser=close&skirmish` has her fire on the Nimrod after 25 seconds. `&tension=70` instead of `&skirmish` starts on edge, so that flying close brings the warnings.

## Losses

`src/losses.ts` holds what Britain has lost and for how long. `losses` on the theatre state is saved with the world.

| Lost | For about | What changes meanwhile |
|---|---|---|
| Nimrod | 4 flights (16 h of the Soviets' clock) | A Shackleton looks for ships, out to 25 NM instead of 40. Moray Radar says so if you call Mariner One. After you are relieved, the next order to shadow comes in half the time. |
| Buccaneer, yours, in a fight | 3 flights (12 h) | Ark Royal's own Buccaneer is lent to your squadron, so it is not on her deck or in the air. Exercises stay close to home. You always have an aircraft. |
| Cruiser, stopped or sunk | 2 hours of flying | She is gone from the sea by your next flight, and the Soviets send another only later. |

When she fires on the Nimrod she may bring her down: not in the first 90 seconds, then a 6% chance every 20 seconds while nobody else is within 5 NM of the cruiser. Left alone, that is roughly one fight in three. Getting within 5 NM draws her fire onto you instead. If the Nimrod is hit she glides into the sea in about a minute, tension goes to its highest and Command calls a cease fire.

Replacements arrive only between flights, and the start menu says so once. Losing the aircraft outside a fight does not count here.

To try it: `?lost=nimrod,buccaneer` opens the start menu with both gone, and flies that way without touching the saved world.

## Using them elsewhere

`readMeasures(world.saved)` gives `{ confidence, tension, trust }`, each from 0 to 1. A new world, or one saved before they existed, has 0.5, 0 and 0.5. In a flight, `measures` on the Moray theatre holds the record of encounters and `doings` lists what the Soviets did in their last second (`met`, `turnedBack`, `unanswered`, `pressed`, and `left`, which says whether the player's shadowing caused it).

All amounts, times and distances are first guesses to be tuned by flying.
