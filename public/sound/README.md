# Simulator audio

## Intercom

Original dialogue for a fictional navigator, synthesised offline using [Piper Northern English male](https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_GB/northern_english_male/medium). The [model card](https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_GB/northern_english_male/medium/MODEL_CARD) credits the [OpenSLR 83 dataset](https://www.openslr.org/83/) licensed under CC BY-SA 4.0. The navigator audio bank, including the added intercom filtering, noise and switch transients, is released under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). No model weights ship with the game.

Install piper-tts 1.9.2, NumPy, SciPy and ffmpeg. Download the model and its matching .onnx.json sidecar. Run `python3 scripts/build-intercom.py /path/to/model.onnx`. Commit navigator.mp3 and src/intercom.json together. The latter maps each take to its caption and position. Performance and duration may vary on regeneration.

## Radio stations

Calls are listed per station voice in `src/radioPhrases.json`. `scripts/build-radio.py` speaks them offline with Piper's [en_GB VCTK voice](https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_GB/vctk/medium), a different speaker for each station, and writes `radio.mp3` with `src/radioClips.json`. Commit both together. Add `--missing` to record only new phrases and leave the approved takes alone. A call with an unrecorded phrase shows its caption only. The recordings are clean. `src/radioAudio.ts` makes them sound like a radio at playback: a 480 to 2,500 Hz band, heavy compression, transmitter distortion, static under each call and a squelch burst at the end. New phrases get this automatically, so do not bake it into the recordings. No model weights ship with the game.

The [model card](https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_GB/vctk/medium/MODEL_CARD) credits the [CSTR VCTK Corpus 0.92](https://datashare.ed.ac.uk/handle/10283/3443) (University of Edinburgh, Centre for Speech Technology Research), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), and says the voice was fine-tuned from a US English base model named hifi_tts_92, without stating that model's licence. Changes: synthetic speech generated from the voices, trimmed and levelled. No speaker took part in or endorses the game.

## Engines

[Idle F-22 Jet Plane](https://freesound.org/people/qubodup/sounds/187734/) by qubodup, sourced from US Government footage, [CC0](https://creativecommons.org/publicdomain/zero/1.0/). The simulator uses a high-pass filtered, crossfaded mono loop of the [HQ preview](https://cdn.freesound.org/previews/187/187734_71257-hq.mp3). Run `python3 scripts/build-turbine.py /path/to/187734_71257-hq.mp3` with NumPy, SciPy and ffmpeg. The two engines have distinct positions, pitches and spool responses. Cockpit filtering, intake emphasis, exhaust bass and synthetic airflow are tuned by ear. This is a stand-in for a Spey recording.

The quick-command replies use the same voice and licence. Number clips are cut without individual switch clicks and scheduled on the audio clock. An extra pause separates the three-digit bearing from the range. The caption uses the same snapshot as the spoken reply.
