import type { FlightState } from "./simulation";
import type { Call } from "./navigator";
import clips from "./intercom.json" with { type: "json" };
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

/** Original procedural twin-engine and slipstream mix. Parameters are by ear. */
function aircraftSound(ctx: AudioContext) {
  const bus = ctx.createGain();
  bus.gain.value = 0;
  bus.connect(ctx.destination);
  const noise = ctx.createBuffer(1, ctx.sampleRate * 5, ctx.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  const gain = () => {
    const level = ctx.createGain();
    level.gain.value = 0;
    level.connect(bus);
    return level;
  };
  const layer = (type: BiquadFilterType, q: number) => {
    const source = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter(),
      level = gain();
    source.buffer = noise;
    source.loop = true;
    filter.type = type;
    filter.Q.value = q;
    source.connect(filter).connect(level);
    source.start(0, Math.random() * 4);
    return { filter, level };
  };
  const rumble = layer("lowpass", 1),
    roar = layer("bandpass", 0.72),
    air = layer("bandpass", 0.48),
    intake = layer("bandpass", 7);
  const tones = [1, 1.011, 2.006, 3.014].map((ratio) => {
    const osc = ctx.createOscillator(),
      level = gain();
    osc.connect(level);
    osc.start();
    return { ratio, osc, level };
  });
  const smooth = (param: AudioParam, value: number) => param.setTargetAtTime(value, ctx.currentTime, 0.11);
  return (power: number, speed: number, mode: number, volume: number) => {
    const pilot = mode === 1,
      front = mode === 4;
    const p = Math.max(0, Math.min(1, power)),
      wind = Math.min(1, speed / 280);
    smooth(bus.gain, volume);
    smooth(rumble.filter.frequency, 65 + 95 * p);
    smooth(rumble.level.gain, (0.32 + 0.86 * p * p) * (pilot ? 0.58 : front ? 0.72 : 1));
    smooth(roar.filter.frequency, (pilot ? 155 : 330) + p * (pilot ? 200 : 720));
    smooth(roar.level.gain, (0.08 + 0.39 * p * p) * (pilot ? 0.29 : front ? 0.65 : 1));
    smooth(intake.filter.frequency, 600 + 2060 * p);
    smooth(intake.level.gain, (0.02 + 0.19 * p) * (pilot ? 0.14 : front ? 1.6 : 0.7));
    smooth(air.filter.frequency, (pilot ? 450 : 1050) + wind * (pilot ? 700 : 1450));
    smooth(air.level.gain, (pilot ? 0.145 : 0.098) * wind * wind);
    for (const { osc, ratio, level } of tones) {
      smooth(osc.frequency, ratio * (112 + 398 * p));
      smooth(level.gain, ((0.006 + 0.009 * p) * (pilot ? 0.34 : front ? 1 : 0.65)) / ratio);
    }
  };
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
  const test = document.createElement("button");
  test.textContent = "CHECK INTERCOM";
  if (crew) settings.append(test);
  if (!available) settings.textContent = "Audio unavailable";
  let ctx: AudioContext | undefined, mix: ReturnType<typeof aircraftSound> | undefined;
  let source: AudioBufferSourceNode | undefined, voice: GainNode | undefined, bank: AudioBuffer | undefined;
  let pending: Call | undefined,
    muted = false,
    paused = false;
  try {
    muted = localStorage.getItem("buccaneer-nav-muted") === "yes";
  } catch {}
  const level = () => Number(nav?.value ?? 0) / 100;
  const stop = () => {
    pending = undefined;
    if (source) {
      source.stop();
      source = undefined;
    }
  };
  const say = (key: Call, preview = false) => {
    stop();
    if (!available || document.hidden || (!preview && (muted || paused))) return;
    if (!ctx || !bank || !voice || ctx.state !== "running") {
      pending = key;
      return;
    }
    const clip = clips[key];
    const player = ctx.createBufferSource();
    player.buffer = bank;
    player.connect(voice);
    player.onended = () => {
      if (source === player) source = undefined;
    };
    source = player;
    player.start(0, clip.at, clip.seconds);
  };
  const ready = () => {
    if (pending && bank && ctx?.state === "running") say(pending, paused);
  };
  const bytes =
    crew && available
      ? fetch("/sound/navigator.mp3")
          .then((r) => r.arrayBuffer())
          .catch(() => null)
      : null;
  const unlock = (event: Event) => {
    if (!event.isTrusted || !available) return;
    if (!ctx) {
      const context = (ctx = new AudioContext());
      mix = aircraftSound(context);
      voice = context.createGain();
      voice.gain.value = level();
      voice.connect(context.destination);
      if (bytes)
        void bytes
          .then(async (data) => {
            if (!data) throw Error("Navigator audio unavailable");
            bank = await context.decodeAudioData(data);
            ready();
          })
          .catch(() => {
            test.disabled = true;
            test.textContent = "CAPTIONS ONLY";
          });
    }
    if (ctx.state !== "running") void ctx.resume().then(ready);
    else ready();
  };
  for (const event of ["pointerdown", "touchend", "keydown"]) window.addEventListener(event, unlock, true);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      stop();
      void ctx?.suspend();
    }
  });
  test.onclick = () => say("check", true);
  nav?.addEventListener("level", () => {
    if (ctx && voice) voice.gain.setTargetAtTime(level(), ctx.currentTime, 0.02);
  });
  return {
    available,
    say,
    stop,
    get muted() {
      return muted;
    },
    toggle() {
      muted = !muted;
      remember("buccaneer-nav-muted", muted ? "yes" : "no");
      if (muted) stop();
      else say("check");
    },
    pause(value: boolean) {
      paused = value;
      stop();
    },
    update(state: FlightState, mode: number, holding: boolean) {
      const amount = holding ? 0 : Number(aircraft.value) / 100;
      mix?.(state.engineSpool, state.airspeedKnots * 0.51444, mode, amount * (source && !muted ? 0.48 : 1));
    },
  };
}
