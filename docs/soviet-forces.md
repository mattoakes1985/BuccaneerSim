# Soviet forces and the three measures

Soviet ships and aircraft have their own reasons for being here. They start, change and finish things whether or not the player is involved. `src/sovietForces.ts` decides what they do; `src/measures.ts` holds the three measures and every amount that moves them.

## What they do

| | Aims | What changes their minds |
|---|---|---|
| Bear | look for Ark Royal, test the coast, visit the cruiser, or just pass by | Company may turn it back. If nobody comes it may circle the ship, or try the coast again closer in. |
| Cruiser | watch the approaches, follow Ark Royal, come inshore, or leave | Calm shadowing for over three minutes may send her away once she is left alone. Two low passes make her stay. Bombs make her withdraw. |

Each crew has its own nerve. With confidence and tension it sets the odds; nothing is certain. Rests, routes, heights and distances vary each time.

Between flights they live through two to six hours. The world clock, repairs, tension and the British side stand still. Contacts and unfinished orders are cleared, because by then nobody knows where they are. A flight of under three minutes counts as a false start and nothing moves on. The same state and seed always play out the same way; the time between flights is what brings in something new, so opening the same save twice gives two different scenes. Scene links such as `?bear=` and `?cruiser=` begin as they always did.

The start menu says what they did and, where it is known, why (`src/sovietSignals.ts`).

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
- `warnedOff` has its amounts but nothing gives that verdict yet, because nobody warns the player yet.

## Using them elsewhere

`readMeasures(world.saved)` gives `{ confidence, tension, trust }`, each from 0 to 1. A new world, or one saved before they existed, has 0.5, 0 and 0.5. In a flight, `measures` on the Moray theatre holds the record of encounters and `doings` lists what the Soviets did in their last second (`met`, `turnedBack`, `unanswered`, `pressed`, and `left`, which says whether the player's shadowing caused it).

All amounts, times and distances are first guesses to be tuned by flying.
