# Simulator audio

## Intercom

Original dialogue for a fictional navigator. The words are in `src/navigatorLines.json`; `src/navSpeech.ts` chooses between alternatives (`key`, `keyAlt`, `keyAlt2`) and turns headings, ranges and times into whole phrases. `scripts/build-intercom.py` speaks them offline with the same Piper VCTK voice as the radio stations below, using a speaker no station has, and writes `navigator.mp3` with `src/intercom.json`, which holds each take's position. Commit both together. Add `--missing` to record only new lines and leave approved takes alone. The voice licence and credit are under Radio stations.

The takes are clean. `src/radioAudio.ts` adds the sound of an intercom through an oxygen mask at playback: hollow and slightly nasal, with a breath after each call. It has no static or squelch, which belong to the radio stations.

## Radio stations

Calls are listed per station voice in `src/radioPhrases.json`. `scripts/build-radio.py` speaks them offline with Piper's [en_GB VCTK voice](https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_GB/vctk/medium), a different speaker for each station, and writes `radio.mp3` with `src/radioClips.json`. Commit both together. Add `--missing` to record only new phrases and leave the approved takes alone. A call with an unrecorded phrase shows its caption only. The recordings are clean. `src/radioAudio.ts` makes them sound like a radio at playback: a 480 to 2,500 Hz band, heavy compression, transmitter distortion, static under each call and a squelch burst at the end. New phrases get this automatically, so do not bake it into the recordings. No model weights ship with the game.

The [model card](https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_GB/vctk/medium/MODEL_CARD) credits the [CSTR VCTK Corpus 0.92](https://datashare.ed.ac.uk/handle/10283/3443) (University of Edinburgh, Centre for Speech Technology Research), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), and says the voice was fine-tuned from a US English base model named hifi_tts_92, without stating that model's licence. Changes: synthetic speech generated from the voices, trimmed and levelled. No speaker took part in or endorses the game.

## Engines

[Idle F-22 Jet Plane](https://freesound.org/people/qubodup/sounds/187734/) by qubodup, sourced from US Government footage, [CC0](https://creativecommons.org/publicdomain/zero/1.0/). The simulator uses a high-pass filtered, crossfaded mono loop of the [HQ preview](https://cdn.freesound.org/previews/187/187734_71257-hq.mp3). Run `python3 scripts/build-turbine.py /path/to/187734_71257-hq.mp3` with NumPy, SciPy and ffmpeg. The two engines have distinct positions, pitches and spool responses. Cockpit filtering, intake emphasis, exhaust bass and synthetic airflow are tuned by ear. This is a stand-in for a Spey recording.

Spoken headings are exact. Spoken ranges are rounded, such as "about two and a half miles", and the caption shows the exact figure from the same snapshot.
