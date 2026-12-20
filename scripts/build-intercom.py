"""Build the navigator voice bank locally. See public/sound/README.md."""
from pathlib import Path
import json
import subprocess
import sys

import numpy as np
from kokoro_onnx import Kokoro
from scipy import signal

root = Path(__file__).resolve().parents[1]
model = Path(sys.argv[1])
k = Kokoro(str(model / "kokoro-v1.0.onnx"), str(model / "voices-v1.0.bin"))
voice = .65 * k.get_voice_style("bm_george") + .35 * k.get_voice_style("bm_lewis")
lines = {
    "check": "Yep, I've got you.",
    "cat": "Right, we're on the cat. All yours.",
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
    "hit": "Got him. Let's head home.",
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
    "lossiemouthAhead": "That's us lined up for Lossie.",
    "kinlossLeft": "Left for Kinloss.",
    "kinlossRight": "Right for Kinloss.",
    "kinlossAhead": "Kinloss, straight ahead.",
    "targetLeft": "Target's off to the left.",
    "targetRight": "Target's off to the right.",
    "targetAhead": "There's our chap, dead ahead.",
}
rate = 24000
rng = np.random.default_rng(82)
band = signal.butter(3, [290, 3550], btype="bandpass", fs=rate, output="sos")
presence = signal.butter(2, [1000, 2350], btype="bandpass", fs=rate, output="sos")
index = {}
track = []
cursor = 0
for key, line in lines.items():
    speed = 1.18 if key in {"release", "low", "bolter", "hook"} else rng.uniform(1.055, 1.13)
    audio, sr = k.create(line.replace("Lossie", "Lossy"), voice=voice, speed=speed, lang="en-gb")
    assert sr == rate
    # Trim dead air and simulate a close boom mic and limited-bandwidth headset.
    start, end = np.flatnonzero(abs(audio) > .008)[[0, -1]]
    audio = np.pad(audio[max(0, start-840):end+1750], (900, 1200))
    audio = signal.sosfilt(band, audio)
    audio += .55 * signal.sosfilt(presence, audio)
    audio = .56 * np.tanh(.43 * audio / np.std(audio))
    # A faint open line and short mechanical switch transients, only during calls.
    noise = rng.normal(0, 1, len(audio))
    audio += .009 * signal.sosfilt(band, noise)
    for n in (250, len(audio)-680):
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
