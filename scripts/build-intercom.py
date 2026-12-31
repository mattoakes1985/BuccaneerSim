"""Build the navigator's voice bank from src/navigatorLines.json. See public/sound/README.md.

Usage: python3 scripts/build-intercom.py /path/to/en_GB-vctk-medium.onnx [--missing | --audition OUT.mp3 p243 p259 ...]
--missing records only lines without a take and adds them to the end, so approved takes keep their delivery.
--audition writes a few lines in each listed speaker's voice to one file and leaves the bank alone.
Needs piper-tts, numpy and ffmpeg. Takes are clean: the game adds the headset sound.
"""
from pathlib import Path
import json
import re
import subprocess
import sys

import numpy as np
from piper import PiperVoice, SynthesisConfig

SPEAKER = "p287"  # Yorkshire. Not used by any radio station.
PILOT = "p226"  # Surrey. The same man answers the radio as Jackal One, in build-radio.py.
root = Path(__file__).resolve().parents[1]
model = Path(sys.argv[1])
voice = PiperVoice.load(model)
speakers = json.loads(Path(str(model) + ".json").read_text())["speaker_id_map"]
rate = voice.config.sample_rate
lines = json.loads((root / "src/navigatorLines.json").read_text())
URGENT = {"release", "low", "bolter", "around", "gunRadar", "shooting", "keepTurning", "weAreHit", "hitAgain"}


def take(key, line, speaker):
    number = re.match(r"(steer|then|last|pilotOnto|pilotEnd)\d", key)
    spoken = line.replace("Lossie", "Lossy")
    if re.match(r"(then|last|runway|pilotOnto)\d", key):
        spoken = spoken.replace("nine", "niner")
    pace = .84 if key in URGENT else .9 if number else .94
    config = SynthesisConfig(speaker_id=speakers[speaker], length_scale=pace,
                             noise_scale=.4 if number else .667, noise_w_scale=.3 if number else .7)
    audio = np.concatenate([c.audio_float_array for c in voice.synthesize(spoken, syn_config=config)])
    # Measure loudness in 10 ms steps, so breaths and clicks do not count as speech.
    step = rate // 100
    level = np.sqrt(np.mean(audio[:len(audio) // step * step].reshape(-1, step) ** 2, axis=1))
    loud = np.flatnonzero(level > .06 * level.max())
    # Numbers run into each other. Other lines leave a short natural breath.
    before, after = (.01, .03) if re.match(r"(steer|then|pilotOnto)\d", key) else (.02, .12)
    audio = audio[max(0, int(loud[0] * step - before * rate)):int((loud[-1] + 1) * step + after * rate)].copy()
    audio = np.tanh(1.2 * audio * .12 / np.sqrt(np.mean(audio[abs(audio) > .012] ** 2)))
    audio[:100] *= np.linspace(0, 1, 100)
    audio[-300:] *= np.linspace(1, 0, 300)
    return audio


def encode(track, path):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(rate), "-ac", "1", "-i", "-", "-b:a", "56k", str(path)],
                   input=np.concatenate(track).astype("<f4").tobytes(), check=True)


if "--audition" in sys.argv:
    at = sys.argv.index("--audition")
    sample = []
    for speaker in sys.argv[at + 2:]:
        for keys in (["check"], ["toArk", "steer27", "then0", "range12"], ["targetLeft"], ["gunRadar", "clock3"], ["trap3"]):
            sample += [take(k, lines[k], speaker) for k in keys] + [np.zeros(rate // 2)]
        sample.append(np.zeros(rate))
    encode(sample, sys.argv[at + 1])
    sys.exit()
index, track, cursor = {}, [], 0
bank, clips = root / "public/sound/navigator.mp3", root / "src/intercom.json"
if "--missing" in sys.argv:
    index = json.loads(clips.read_text())
    pcm = subprocess.run(["ffmpeg", "-v", "error", "-i", str(bank), "-f", "f32le", "-ar", str(rate), "-ac", "1", "-"],
                         capture_output=True, check=True).stdout
    track, cursor = [np.frombuffer(pcm, "<f4")], len(pcm) // 4
for key, line in lines.items():
    if key in index:
        continue
    audio = take(key, line, PILOT if key.startswith("pilot") else SPEAKER)
    index[key] = dict(at=round(cursor / rate, 5), seconds=round(len(audio) / rate, 5))
    track += [audio, np.zeros(2400)]
    cursor += len(audio) + 2400
    print(key, round(len(audio) / rate, 2), flush=True)
encode(track, bank)
clips.write_text(json.dumps(index, separators=(",", ":")).replace("},", "},\n") + "\n")
