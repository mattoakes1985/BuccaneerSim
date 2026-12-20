"""Build a seamless twin-jet source from the CC0 recording credited in public/sound/README.md."""
from pathlib import Path
import subprocess
import sys

import numpy as np
from scipy import signal

rate = 32000
source = subprocess.check_output(["ffmpeg", "-v", "error", "-i", sys.argv[1], "-ar", str(rate),
                                  "-ac", "1", "-f", "f32le", "-"])
x = np.frombuffer(source, "<f4")[rate:-rate]
# Retain the compressor and turbine bands, remove DC and excessive microphone wind.
x = signal.sosfilt(signal.butter(2, 62, fs=rate, btype="highpass", output="sos"), x)
n = rate*2
t = np.linspace(0, np.pi/2, n)
overlap = x[-n:] * np.cos(t) + x[:n] * np.sin(t)
loop = np.concatenate([overlap, x[n:-n]])
loop = .9*np.tanh(.31*loop/np.std(loop))
subprocess.run(["ffmpeg","-y","-v","error","-f","f32le","-ar",str(rate),"-ac","1","-i","-",
                "-b:a","128k","public/sound/turbine.mp3"], input=loop.astype("<f4").tobytes(),check=True)
