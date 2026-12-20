# Navigator voice

Original in-game dialogue, generated offline with a 65/35 blend of the British male bm_george and bm_lewis presets from [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) ([voice list](https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md), Apache 2.0 model). No actor recording or model weights are served. The original intercom processing and synthetic twin-engine, wind and intake layers are artistic approximations.

To rebuild, install kokoro-onnx 0.6.1, NumPy, SciPy and ffmpeg. Download kokoro-v1.0.onnx and voices-v1.0.bin from the [ONNX release](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0) to a temporary folder. Run `python3 scripts/build-intercom.py /path/to/folder` from the repository. Commit navigator.mp3 and src/intercom.json together. The JSON maps each phrase to its caption and location in the audio file.
