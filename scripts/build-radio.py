"""Build the radio voice bank from src/radioPhrases.json. See public/sound/README.md.

Usage: python3 scripts/build-radio.py /path/to/en_GB-vctk-medium.onnx [--missing]
--missing records only phrases without a take and adds them to the end, so approved takes keep their delivery.
Needs piper-tts, numpy and ffmpeg. Voices are left unfiltered: the game applies the radio band and squelch.
"""
from pathlib import Path
import json
import re
import subprocess
import sys

import numpy as np
from piper import PiperVoice, SynthesisConfig

root = Path(__file__).resolve().parents[1]
model = Path(sys.argv[1])
voice = PiperVoice.load(model)
speakers = json.loads(Path(str(model) + ".json").read_text())["speaker_id_map"]
# VCTK speakers. Change one here and rebuild to recast a station.
cast = {
    "pilot-sabre": "p254",       # Surrey
    "pilot-sabre-two": "p286",   # Newcastle
    "pilot-mariner": "p273",     # Suffolk
    "pilot-watchman": "p270",    # Yorkshire
    "pilot-lance": "p256",       # Birmingham
    "maritime-ark": "p232",      # Southern England
    "pilot-jackal": "p226",      # Surrey
    "pilot-falcon": "p227",      # Cumbria
    "maritime-soviet": "p360",   # United States: VCTK has no Russian speaker
    "ground-lossie": "p272",     # Edinburgh
    "tower-lossie": "p275",      # Midlothian
    "tower-kinloss": "p281",     # Edinburgh
    "tower-inverness": "p252",   # Edinburgh
    "talkdown-moray": "p258",    # Southern England
    "radar-moray": "p225",       # Southern England, female
}
rate = voice.config.sample_rate
phrases = json.loads((root / "src/radioPhrases.json").read_text())
# The Phantom's pilot says what the Buccaneer's does under another callsign, unless a line is written for them, and every station has
# a second take of the lines that name the player. src/radioNetwork.ts follows the same rules.
def as_falcon(line):
    return line.replace("Jackal One", "Falcon One")
phrases["pilot-falcon"] = {k: as_falcon(v) for k, v in phrases["pilot-jackal"].items()} | phrases["pilot-falcon"]
for station in phrases:
    if station not in ("pilot-jackal", "pilot-falcon"):
        phrases[station] |= {"falcon:" + k: as_falcon(v) for k, v in phrases[station].items() if "Jackal One" in v}
index, track, cursor = {}, [], 0
bank, clips = root / "public/sound/radio.mp3", root / "src/radioClips.json"
if "--missing" in sys.argv:
    index = json.loads(clips.read_text())
    pcm = subprocess.run(["ffmpeg", "-v", "error", "-i", str(bank), "-f", "f32le", "-ar", str(rate), "-ac", "1", "-"],
                         capture_output=True, check=True).stdout
    track = [np.frombuffer(pcm, "<f4")]
    cursor = len(track[0])
for station, lines in phrases.items():
    takes = index.setdefault(station, {})
    for key, line in lines.items():
        if key in takes:
            continue
        key_said = key.removeprefix("falcon:")
        urgent = key_said in {"playerAround", "traffic", "around", "goAround", "bolter", "breakOff", "breakFast"}
        fragment = re.match(r"digit|clock|mile", key)
        spoken = line.replace("Lossie", "Lossy").replace("nine", "niner" if key == "digit9" else "nine")
        if key.startswith("digit"):
            spoken += "."
        config = SynthesisConfig(speaker_id=speakers[cast[station]], length_scale=.84 if urgent or station == "talkdown-moray" or (station == "maritime-ark" and key_said in phrases["talkdown-moray"]) else .92,
                                 noise_scale=.4 if fragment else .6, noise_w_scale=.3 if fragment else .5)
        audio = np.concatenate([c.audio_float_array for c in voice.synthesize(spoken, syn_config=config)])
        loud = np.flatnonzero(abs(audio) > .012)
        audio = audio[max(0, loud[0] - 500):loud[-1] + 1100].copy()
        audio *= .12 / np.sqrt(np.mean(audio[abs(audio) > .012] ** 2))
        audio = np.tanh(audio * 1.2)
        audio[:120] *= np.linspace(0, 1, 120)
        audio[-400:] *= np.linspace(1, 0, 400)
        takes[key] = dict(at=round(cursor / rate, 5), seconds=round(len(audio) / rate, 5))
        track.extend([audio, np.zeros(2400)])
        cursor += len(audio) + 2400
        print(station, key, round(len(audio) / rate, 2), flush=True)
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(rate), "-ac", "1", "-i", "-",
                "-b:a", "64k", str(bank)],
               input=np.concatenate(track).astype("<f4").tobytes(), check=True)
clips.write_text(json.dumps(index, indent=1) + "\n")
