import { fetchAsset } from "./assetUrls";
import type { FlightState } from "./simulation";
import type { Call } from "./navigator";
import { speechTakes } from "./navSpeech";
import { createIntercomBus, createMaskAir, createRadioAudioBus, decodeSpeech, createRadioStatic, scheduleIntercom, scheduleTransmission } from "./radioAudio";
import { radioBankAvailable, type RadioClip } from "./radioNetwork";
import "./flightAudio.css";

function saved(key: string, fallback: number) {
  try {
    const raw = localStorage.getItem(key);
    if (raw !== null && Number(raw) >= 0 && Number(raw) <= 100) return Number(raw);
  } catch {}
  return fallback;
}

function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

/** One loop per side with different phase, spool lag and speed. See public/sound/README.md. */
function aircraftSound(ctx: AudioContext, recording: AudioBuffer) {
  const bus = ctx.createGain();
  bus.gain.value = 0;
  bus.connect(ctx.destination);
  const engines = [-1, 1].map((side) => {
    const source = ctx.createBufferSource(),
      bass = ctx.createBiquadFilter(),
      turbine = ctx.createBiquadFilter();
    const canopy = ctx.createBiquadFilter(),
      pan = ctx.createStereoPanner();
    source.buffer = recording;
    source.loop = true;
    bass.type = "lowshelf";
    bass.frequency.value = 245;
    turbine.type = "peaking";
    turbine.Q.value = 4.5;
    canopy.type = "lowpass";
    canopy.Q.value = -2;
    source.connect(bass).connect(turbine).connect(canopy).connect(pan).connect(bus);
    source.start(0, side < 0 ? 0 : recording.duration * 0.43);
    return { source, side, bass, turbine, canopy, pan };
  });
  // A separate, subdued canopy rush builds with airspeed.
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  const slipstream = ctx.createBufferSource(),
    filter = ctx.createBiquadFilter(),
    air = ctx.createGain();
  slipstream.buffer = buffer;
  slipstream.loop = true;
  filter.type = "bandpass";
  filter.Q.value = 0.68;
  air.gain.value = 0;
  slipstream.connect(filter).connect(air).connect(ctx.destination);
  slipstream.start();
  // Reheat: a low roar with a crackle on top, made from the same noise.
  const burner = ctx.createBufferSource(), roar = ctx.createBiquadFilter(), crackle = ctx.createBiquadFilter(), roarGain = ctx.createGain();
  burner.buffer = buffer;
  burner.loop = true;
  burner.playbackRate.value = 0.55;
  roar.type = "lowpass";
  crackle.type = "lowshelf";
  crackle.frequency.value = 120;
  crackle.gain.value = 9;
  roarGain.gain.value = 0;
  burner.connect(roar).connect(crackle).connect(roarGain).connect(ctx.destination);
  burner.start(0, 1.3);
  const smooth = (param: AudioParam, value: number, lag = 0.095) => param.setTargetAtTime(value, ctx.currentTime, lag);
  return (power: number, speed: number, mode: number, volume: number, reheat = 0) => {
    const pilot = mode === 1,
      front = mode === 4;
    const spool = Math.max(0, Math.min(1, power)),
      wind = Math.min(1, speed / 280);
    smooth(bus.gain, volume * (0.098 + 0.29 * spool ** 1.7) * (pilot ? 0.46 : 1));
    for (const { source, side, bass, turbine, canopy, pan } of engines) {
      const rate = (0.74 + 0.59 * spool) * (1 + side * 0.006);
      smooth(source.playbackRate, rate, side < 0 ? 0.28 : 0.38);
      smooth(bass.gain, front ? -2 : 1.8 + spool * 2);
      smooth(turbine.frequency, (front ? 2640 : 415) * rate);
      smooth(turbine.gain, front ? 4 : 2.5);
      smooth(canopy.frequency, pilot ? 720 + spool * 430 : front ? 9300 : 4600 + spool * 1650);
      smooth(pan.pan, side * (pilot ? 0.15 : front ? -0.53 : 0.53));
    }
    smooth(roar.frequency, pilot ? 170 : 520);
    smooth(roarGain.gain, volume * 0.3 * reheat * (pilot ? 0.45 : front ? 0.35 : 1), 0.18);
    smooth(filter.frequency, 380 + wind * 580);
    smooth(air.gain, volume * (pilot ? 0.067 : 0.012) * wind ** 2);
  };
}

let context: AudioContext | undefined;

// Run synchronously during a mission selection or a flight control gesture.
// Safari may require both resume and a source start before the gesture ends.
export function enableFlightSound() {
  if (typeof AudioContext === "undefined" || document.hidden || context?.state === "running") return;
  try {
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session && session.type !== "playback") session.type = "playback";
  } catch {
    /* Older WebKit versions may expose a read-only session. */
  }
  try {
    context ??= new AudioContext();
    void context.resume().catch(() => {
      /* Retry on the next gesture. */
    });
    const pulse = context.createBufferSource();
    pulse.buffer = context.createBuffer(1, 1, context.sampleRate);
    pulse.connect(context.destination);
    pulse.start();
  } catch {
    /* Keep the sound button available if startup was blocked. */
  }
}

export function createFlightAudio(crew: boolean, cover: HTMLElement) {
  const available = typeof AudioContext !== "undefined";
  const settings = document.createElement("section");
  settings.className = "flight-mixer";
  settings.setAttribute("aria-label", "Sound levels");
  cover.append(settings);
  function slider(title: string, key: string, fallback: number) {
    const label = document.createElement("label");
    label.innerHTML = title + '<input type="range" min="0" max="100"><output></output>';
    settings.append(label);
    const range = label.querySelector("input")!;
    range.value = String(saved(key, fallback));
    const show = () => (label.querySelector("output")!.textContent = range.value + "%");
    show();
    range.oninput = () => {
      show();
      remember(key, range.value);
      range.dispatchEvent(new Event("level"));
    };
    return range;
  }
  const aircraft = slider("Aircraft", "buc-aircraft-volume", 58);
  const nav = crew ? slider("Intercom", "buc-intercom-volume", 86) : null;
  const radio = crew ? slider("Radio", "buc-radio-volume", 74) : null;
  const test = document.createElement("button");
  test.textContent = "CHECK INTERCOM";
  if (crew) settings.append(test);
  if (!available) settings.textContent = "Audio unavailable";
  let ctx: AudioContext | undefined, mix: ReturnType<typeof aircraftSound> | undefined;
  const players = new Set<AudioBufferSourceNode>();
  let voice: GainNode | undefined, intercom: ReturnType<typeof createIntercomBus> | undefined, maskAir: AudioBuffer | undefined, bank: AudioBuffer | undefined;
  let pending: { keys: Call[]; preview: boolean } | undefined,
    muted = false,
    paused = false;
  try {
    muted = localStorage.getItem("buccaneer-nav-muted") === "yes";
  } catch {}
  let blast: AudioBuffer | undefined, blastsUntil: number[] = [];
  const level = () => Number(nav?.value ?? 0) / 100;
  // Other stations: their own player set, so an intercom call does not cut them off.
  const radioPlayers = new Set<AudioBufferSourceNode>();
  let radioVoice: GainNode | undefined, radioBank: AudioBuffer | undefined, radioStatic: AudioBuffer | undefined;
  let radioBus: ReturnType<typeof createRadioAudioBus> | undefined;
  /** The navigator talks over a routine radio call, which drops back so both can be followed. */
  const radioLevel = () => (Number(radio?.value ?? 0) / 100) * (players.size && !radioUrgent ? 0.3 : 1);
  let radioUrgent = false;
  const stopRadio = () => {
    for (const player of radioPlayers) player.stop();
    radioPlayers.clear();
  };
  /** True when the call can be heard. */
  const transmit = (takes: readonly RadioClip[], urgent: boolean): boolean => {
    stopRadio();
    radioUrgent = urgent;
    if (!ctx || !radioBank || !radioVoice || !radioBus || !radioStatic || ctx.state !== "running" || document.hidden || muted || paused) return false;
    radioVoice.gain.setValueAtTime(radioLevel(), ctx.currentTime);
    for (const player of scheduleTransmission(ctx, radioBus, radioBank, radioStatic, takes, ctx.currentTime + 0.01)) {
      player.addEventListener("ended", () => radioPlayers.delete(player));
      radioPlayers.add(player);
    }
    return radioLevel() > 0;
  };
  const stop = () => {
    pending = undefined;
    for (const player of players) player.stop();
    players.clear();
  };
  const say = (keys: Call[], preview = false) => {
    stop();
    if (!available || document.hidden || (!preview && (muted || paused))) return;
    if (!ctx || !bank || !voice || ctx.state !== "running") {
      pending = { keys, preview };
      return;
    }
    // Schedule the complete call on the audio clock. A low frame rate
    // must not stretch the joins between phrases.
    for (const player of scheduleIntercom(ctx, intercom!, bank, maskAir!, speechTakes(keys), ctx.currentTime + 0.01)) {
      player.addEventListener("ended", () => players.delete(player));
      players.add(player);
    }
  };
  const enable = document.createElement("button");
  enable.className = "sim-sound";
  enable.textContent = "TAP FOR SOUND";
  if (available) document.body.append(enable);
  const ready = () => {
    enable.hidden = ctx?.state === "running";
    if (pending && bank && ctx?.state === "running") say(pending.keys, pending.preview);
  };
  const turbine = available
    ? fetchAsset("/sound/turbine.mp3", r => r.arrayBuffer())
        .catch(() => null)
    : null;
  const bytes =
    crew && available
      ? fetchAsset("/sound/navigator.mp3", r => r.arrayBuffer())
          .catch(() => null)
      : null;
  const radioBytes =
    crew && available && radioBankAvailable
      ? fetchAsset("/sound/radio.mp3", r => r.arrayBuffer())
          .catch(() => null)
      : null;
  function attach(active: AudioContext) {
    ctx = active;
    active.addEventListener("statechange", ready);
    if (turbine)
      void turbine
        .then(async (data) => {
          if (!data) throw Error("Turbine recording unavailable");
          mix = aircraftSound(active, await active.decodeAudioData(data));
        })
        .catch(() => {
          aircraft.disabled = true;
          aircraft.title = "Aircraft audio unavailable";
        });
    voice = active.createGain();
    voice.gain.value = level();
    voice.connect(active.destination);
    intercom = createIntercomBus(active, voice);
    maskAir = createMaskAir(active);
    if (radioBytes) {
      radioVoice = active.createGain();
      // Volume comes last, so turning it down does not change the distortion.
      radioVoice.connect(active.destination);
      radioBus = createRadioAudioBus(active, radioVoice);
      radioStatic = createRadioStatic(active);
      void radioBytes
        .then(async (data) => {
          if (data) radioBank = await decodeSpeech(data);
        })
        .catch(() => {
          radio!.disabled = true;
          radio!.title = "Radio voices unavailable, captions only";
        });
    }
    if (bytes)
      void bytes
        .then(async (data) => {
          if (!data) throw Error("Navigator audio unavailable");
          bank = await decodeSpeech(data);
          ready();
        })
        .catch(() => {
          test.disabled = true;
          test.textContent = "CAPTIONS ONLY";
        });
    ready();
  }
  if (context) attach(context);
  const unlock = (event: Event) => {
    if (!event.isTrusted || !available || ctx?.state === "running") return;
    // Keep this button under the finger through touchend. Hiding it at
    // pointerdown can deliver the rest of the gesture to the flight canvas.
    if (event.target === enable && event.type !== "click") return;
    enableFlightSound();
    if (!ctx && context) attach(context);
  };
  for (const event of ["pointerdown", "touchend", "click", "keydown"]) window.addEventListener(event, unlock, true);
  const restore = () => {
    if (ctx && !document.hidden && ctx.state !== "running") void ctx.resume().then(ready, ready);
  };
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      stop();
      stopRadio();
      void ctx?.suspend().catch(ready);
    } else restore();
  });
  window.addEventListener("pageshow", restore);
  test.onclick = () => say(["check"], true);
  nav?.addEventListener("level", () => {
    if (ctx && voice) voice.gain.setTargetAtTime(level(), ctx.currentTime, 0.02);
  });
  return {
    available,
    say,
    stop,
    transmit,
    stopRadio,
    get muted() {
      return muted;
    },
    toggle() {
      muted = !muted;
      remember("buccaneer-nav-muted", muted ? "yes" : "no");
      if (muted) {
        stop();
        stopRadio();
      }
      else say(["check"]);
    },
    pause(value: boolean) {
      paused = value;
      stop();
      stopRadio();
    },
    /** Cockpit warnings, made here: the radar warner's buzz, its short reminder, and a two-tone alarm for a hit. */
    alarm(kind: "radar" | "chirp" | "hit") {
      if (!ctx || ctx.state !== "running" || document.hidden || paused) return;
      const now = ctx.currentTime + 0.01, volume = 0.16 * Number(aircraft.value) / 100;
      const pulses = kind === "radar" ? 10 : kind === "chirp" ? 2 : 8, length = kind === "hit" ? 0.2 : 0.09, every = kind === "hit" ? 0.2 : 0.16;
      const oscillator = ctx.createOscillator(), gain = ctx.createGain();
      oscillator.type = "square";
      gain.gain.value = 0;
      for (let i = 0; i < pulses; i++) {
        const at = now + i * every;
        oscillator.frequency.setValueAtTime(kind === "hit" ? i % 2 ? 640 : 900 : 1450, at);
        gain.gain.setTargetAtTime(volume * (kind === "chirp" ? 0.6 : 1), at, 0.004);
        if (kind !== "hit") gain.gain.setTargetAtTime(0, at + length, 0.004);
      }
      gain.gain.setTargetAtTime(0, now + pulses * every, 0.01);
      oscillator.connect(gain).connect(ctx.destination);
      oscillator.start(now);
      oscillator.stop(now + pulses * every + 0.1);
    },
    /** A shell bursting nearby: a dull thump with a crack in front when close. Made here, no recording. */
    thump(loudness: number, delay: number) {
      if (!ctx || ctx.state !== "running" || document.hidden || paused) return;
      const now = ctx.currentTime, volume = Number(aircraft.value) / 100 * loudness;
      blastsUntil = blastsUntil.filter(t => t > now);
      if (volume < 0.01 || blastsUntil.length >= 8) return;
      if (!blast) {
        blast = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const samples = blast.getChannelData(0);
        for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * Math.exp(-i / ctx.sampleRate * 6);
      }
      const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain(), at = now + delay;
      source.buffer = blast;
      source.playbackRate.value = 0.7 + 0.4 * Math.random();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(200 + 2600 * loudness, at);
      filter.frequency.exponentialRampToValueAtTime(90, at + 0.35);
      gain.gain.value = 1.6 * volume;
      source.connect(filter).connect(gain).connect(ctx.destination);
      source.start(at);
      source.stop(at + 0.95);
      blastsUntil.push(at + 0.95);
    },
    update(state: FlightState, mode: number, holding: boolean) {
      if (ctx && radioVoice) radioVoice.gain.setTargetAtTime(radioLevel(), ctx.currentTime, 0.05);
      const amount = holding ? 0 : Number(aircraft.value) / 100;
      mix?.(
        state.engineSpool,
        state.airspeedKnots * 0.51444,
        mode,
        amount * ((players.size && !muted && level() > 0) || (radioPlayers.size && radioLevel() > 0) ? 0.48 : 1),
        state.reheat,
      );
    },
  };
}
