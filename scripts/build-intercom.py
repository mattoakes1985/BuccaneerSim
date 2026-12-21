"""Build the navigator voice bank locally. See public/sound/README.md."""
from pathlib import Path
import json
import subprocess
import sys

import numpy as np
from piper_tts import PiperVoice, SynthesisConfig
from scipy import signal

root = Path(__file__).resolve().parents[1]
model = Path(sys.argv[1])
voice = PiperVoice.load(model)
lines = {
    "check": "Yep, I've got you.",
    "cat": "Right, on the cat. All yours.",
    "bolter": "Go round, go round!",
    "trap1": "First wire. We're down.",
    "trap2": "Second wire. We're down.",
    "trap3": "Three wire. Nicely done.",
    "trap4": "Fourth wire. That was close.",
    "gear": "Check your gear.",
    "hook": "Hook's still up.",
    "both": "Gear and hook, mate.",
    "high": "We're a bit high.",
    "low": "Mind the ramp, we're low.",
    "left": "Left a touch.",
    "right": "Right a touch.",
    "stable": "That's it. Hold her there.",
    "hit": "That's a hit. She's smoking.",
    "away3": "Away. Three left.",
    "away2": "Away. Two left.",
    "away1": "Away. One left.",
    "away0": "That's the lot away.",
    "miss": "Missed him. Fancy another go?",
    "empty": "Missed him. We're clean, let's head back.",
    "field": "We're over the field.",
    "fieldGear": "Field's just ahead. Check your gear.",
    "release": "Now!",
    "past": "We've gone past. Come round again.",
    "easeRight": "Ease her right a bit.",
    "easeLeft": "Ease her left a bit.",
    "standby": "Steady now, stand by.",
    "run": "That's good. Keep her there.",
    "arkLeft": "Ark's round to port.",
    "arkRight": "Ark's round to starboard.",
    "arkAhead": "There's the ship, dead ahead.",
    "lossiemouthLeft": "Come left for Lossie.",
    "lossiemouthRight": "Come right for Lossie.",
    "lossiemouthAhead": "Lossie's straight ahead.",
    "kinlossLeft": "Left for Kinloss.",
    "kinlossRight": "Right for Kinloss.",
    "kinlossAhead": "Kinloss, straight ahead.",
    "targetLeft": "Target's off to the left.",
    "targetRight": "Target's off to the right.",
    "targetAhead": "Got him, straight ahead.",
    "stableAlt": "Lovely. Keep that coming.",
    "rightAlt": "Bit more right.",
    "leftAlt": "Bit more left.",
    "highAlt": "Still a bit high.",
    "lowAlt": "Bring her up a bit.",
    "runAlt": "Yeah, that's good.",
    "standbyAlt": "Nearly there.",
    "missAlt": "Ah, just missed him.",
}
# Short phrases assembled at playback time. Digits share the same open
# intercom line, without a fresh switch click between each number.
phrases = {
    "toArk": "Ark Royal, steer",
    "toTarget": "Target, steer",
    "toLossie": "Lossie, steer",
    "toKinloss": "Kinloss, steer",
    "miles": "miles.",
    "aboard": "We're on the ship.",
    "overhead": "We're right over it.",
    "guideDeck": "Right, I'll talk you down.",
    "guideRun": "Right, I'll talk you in.",
    "guideHome": "Right, let's get you home.",
    "routine": "Right, back to normal.",
    "quiet": "Right. Give us a shout if you need me.",
    "nothing": "Nothing yet, mate.",
    "gearUp": "Gear up.",
    "gearDown": "Gear down.",
    "hookUp": "Hook up.",
    "hookDown": "Hook down.",
    "moving": "Gear travelling.",
    "hookMoving": "Hook travelling.",
    "clean": "No stores left.",
    "one": "One left.",
    "two": "Two left.",
    "three": "Three left.",
    "four": "Four on board.",
    "km": "A thousand metres.",
    "halfKm": "Five hundred.",
    "shortFinal": "Two hundred.",
    "bearing": "Bearing",
    "comeLeft": "Come left onto",
    "comeRight": "Come right onto",
    "onCourse": "That's it, mate. Hold this heading.",
    "closing": "At this speed, about",
    "seconds": "seconds.",
    "minutes": "minutes.",
    "minute": "About a minute.",
    "closeBy": "Just a few seconds now.",
    "opening": "We're going away from it, mate.",
    "stationary": "I'll time it once we're moving.",
    "alpha": "Alpha.",
    "bravo": "Bravo.",
    "charlie": "Charlie.",
    "disabled": "She's stopped. That's her finished.",
    "nextShip": "I've got another one for you.",
    "allHit": "That's all three hit. Let's head back.",
    "smoke": "She's on fire.",
    "afloat": "Still moving. No damage that I can see.",
    "noStores": "We're clean. Shall we head back?",
    "steady": "That's it. Roll out there.",

}
for i, word in enumerate("One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve".split(), 1):
    phrases[f"clock{i}"] = f"{word} o'clock."
digits = dict(enumerate("zero one two three four five six seven eight nine".split()))
numbers = {"digit"+str(n): word for n, word in digits.items()}
numbers["point"] = "point"
lines.update(phrases)
lines.update(numbers)
# Lossiemouth training dialogue. Keep these after the number group so the
# existing calls keep their seeded rhythm and intercom noise.
lines.update({
    "downwind": "Take her round for zero five.",
    "baseLeg": "Turn in towards the centre line.",
    "turnIn": "Line up for runway zero five.",
    "toJoin": "For the approach, steer",
    "onFinal": "On final, zero five. Looking good.",
    "landingSpeed": "Aim for a hundred and thirty knots.",
    "tooFast": "Bit quick. Ease her back.",
    "tooSlow": "Getting slow. Bit more power.",
    "flaps": "Check your landing flap.",
    "checkBlow": "Check the blow.",
    "belowPath": "Low. Bring her up a touch.",
    "abovePath": "High. Ease her down a touch.",
    "twoKm": "Two kilometres to run.",
    "threshold": "Over the threshold.",
    "roundOut": "Ease her back now.",
    "touchdown": "We're down. Throttles back.",
    "rollout": "Steady on the brakes.",
    "five": "Five left.",
    "six": "Six left.",
    "seven": "Seven left.",
    "eight": "Eight on board.",
    "away4": "Away. Four left.",
    "away5": "Away. Five left.",
    "away6": "Away. Six left.",
    "away7": "Away. Seven left.",
    "allOut": "All three stopped. Let's head back.",
    "around": "Go round. Let's try that again.",
})
rate = 22050
rng = np.random.default_rng(82)
band = signal.butter(3, [290, 3550], btype="bandpass", fs=rate, output="sos")
presence = signal.butter(2, [1000, 2350], btype="bandpass", fs=rate, output="sos")
index = {}
track = []
cursor = 0
for key, line in lines.items():
    # A sharper delivery for immediate calls. Vary the rhythm on routine ones.
    urgent = key in {"release", "low", "bolter", "hook"}
    config = SynthesisConfig(length_scale=.82 if urgent else rng.uniform(.87, .97),
                             noise_scale=.59, noise_w_scale=.39)
    if key in numbers:
        config = SynthesisConfig(length_scale=.86, noise_scale=.38, noise_w_scale=.23)
    spoken = line.replace("Lossie", "Lossy")
    if key in numbers:
        # Emphasise isolated digits that otherwise lose their vowels on the intercom.
        spoken = {"digit1": "[[wˈɒn]]", "digit5": "[[fˈɑɪv]]",
                  "digit9": "[[nˈɑɪnə]]"}.get(key, line) + "."
    # Sustain a rounded English oo and retain the unvoiced onset in digit groups.
    if key == "digit2":
        spoken = "[[tˈuːw]]."
        config = SynthesisConfig(length_scale=1.05, noise_scale=.25, noise_w_scale=.14)
    chunks = voice.synthesize(spoken, syn_config=config)
    audio = np.concatenate([c.audio_float_array for c in chunks])
    # Trim dead air and simulate a close boom mic and limited-bandwidth headset.
    start, end = np.flatnonzero(abs(audio) > .008)[[0, -1]]
    joined = key in numbers or key in phrases
    audio = np.pad(audio[max(0, start-650):end+850], (220, 340)) if joined else np.pad(audio[max(0, start-840):end+1750], (900, 1200))
    audio = signal.sosfilt(band, audio)
    audio += .55 * signal.sosfilt(presence, audio)
    audio = .56 * np.tanh(.43 * audio / np.std(audio))
    # A faint open line and short mechanical switch transients, only during calls.
    noise = rng.normal(0, 1, len(audio))
    audio += .009 * signal.sosfilt(band, noise)
    for n in (() if joined else (250, len(audio)-680)):
        audio[n:n+480] += .063 * noise[n:n+480] * np.exp(-np.arange(480)/102)
    audio = signal.sosfilt(band, audio)
    audio[:140] *= np.linspace(0, 1, 140)
    audio[-140:] *= np.linspace(1, 0, 140)
    index[key] = dict(text=line, at=round(cursor/rate, 5), seconds=round(len(audio)/rate, 5))
    track.extend([audio, np.zeros(2400)])
    cursor += len(audio) + 2400
    print(key, round(len(audio)/rate, 2), flush=True)

subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(rate), "-ac", "1", "-i", "-",
                "-b:a", "64k", str(root / "public/sound/navigator.mp3")],
               input=np.concatenate(track).astype("<f4").tobytes(), check=True)
(root / "src/intercom.json").write_text(json.dumps(index, indent=2)+"\n")
