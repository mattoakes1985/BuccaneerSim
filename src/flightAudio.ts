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
  const smooth = (param: AudioParam, value: number, lag = 0.095) => param.setTargetAtTime(value, ctx.currentTime, lag);
  return (power: number, speed: number, mode: number, volume: number) => {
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
    smooth(filter.frequency, 380 + wind * 580);
    smooth(air.gain, volume * (pilot ? 0.067 : 0.012) * wind ** 2);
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
  const players = new Set<AudioBufferSourceNode>();
  let voice: GainNode | undefined, bank: AudioBuffer | undefined;
  let pending: Call[] | undefined,
    muted = false,
    paused = false;
  try {
    muted = localStorage.getItem("buccaneer-nav-muted") === "yes";
  } catch {}
  const level = () => Number(nav?.value ?? 0) / 100;
  const stop = () => {
    pending = undefined;
    for (const player of players) player.stop();
    players.clear();
  };
  const say = (keys: Call[], preview = false) => {
    stop();
    if (!available || document.hidden || (!preview && (muted || paused))) return;
    if (!ctx || !bank || !voice || ctx.state !== "running") {
      pending = keys;
      return;
    }
    // Schedule the complete readback on the audio clock. A low frame rate
    // must not stretch the spaces between digits.
    let at = ctx.currentTime + 0.01;
    for (const [index, key] of keys.entries()) {
      const clip = clips[key];
      const player = ctx.createBufferSource();
      player.buffer = bank;
      player.connect(voice);
      player.onended = () => players.delete(player);
      players.add(player);
      player.start(at, clip.at, clip.seconds);
      at += clip.seconds;
      if (index === 3 && keys[0].startsWith("to")) at += 0.28;
    }
  };
  const ready = () => {
    if (pending && bank && ctx?.state === "running") say(pending, paused);
  };
  const turbine = available
    ? fetch("/sound/turbine.mp3")
        .then((r) => r.arrayBuffer())
        .catch(() => null)
    : null;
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
      if (turbine)
        void turbine
          .then(async (data) => {
            if (!data) throw Error("Turbine recording unavailable");
            mix = aircraftSound(context, await context.decodeAudioData(data));
          })
          .catch(() => {
            aircraft.disabled = true;
            aircraft.title = "Aircraft audio unavailable";
          });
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
  test.onclick = () => say(["check"], true);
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
      else say(["check"]);
    },
    pause(value: boolean) {
      paused = value;
      stop();
    },
    update(state: FlightState, mode: number, holding: boolean) {
      const amount = holding ? 0 : Number(aircraft.value) / 100;
      mix?.(
        state.engineSpool,
        state.airspeedKnots * 0.51444,
        mode,
        amount * (players.size && !muted && level() > 0 ? 0.48 : 1),
      );
    },
  };
}
