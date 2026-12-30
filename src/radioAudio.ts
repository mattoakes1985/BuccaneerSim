import type { RadioClip } from "./radioNetwork";

/**
 * What a voice goes through between the other station's microphone and the player's headset. The recordings are clean, so
 * every call gets the same treatment here. Levels and frequencies are tuned by ear. The intercom has its own path.
 */
export function createRadioAudioBus(context: BaseAudioContext, destination: AudioNode = context.destination) {
  const filter = (type: BiquadFilterType, frequency: number, Q: number, gain = 0) => {
    const node = context.createBiquadFilter();
    node.type = type;
    node.frequency.value = frequency;
    // Web Audio reads Q in decibels for these two types only.
    node.Q.value = type === "peaking" ? Q : 20 * Math.log10(Q);
    node.gain.value = gain;
    return node;
  };
  // Two stages each side: a steep, narrow voice band.
  const microphone = [filter("highpass", 480, 0.54), filter("highpass", 480, 1.3), filter("peaking", 1500, 0.9, 7)];
  const compressor = context.createDynamicsCompressor();
  compressor.threshold.value = -32;
  compressor.knee.value = 6;
  compressor.ratio.value = 10;
  compressor.attack.value = 0.003;
  compressor.release.value = 0.08;
  // An overdriven transmitter. The curve is slightly lopsided, which adds the rasp of a carbon microphone.
  const drive = context.createWaveShaper();
  const curve = new Float32Array(1025), level = (x: number) => Math.tanh(5 * x + 0.35);
  for (let i = 0; i < curve.length; i++) curve[i] = 0.6 * (level(i / 512 - 1) - level(0));
  drive.curve = curve;
  drive.oversample = "2x";
  // Static joins after the transmitter, then the receiver narrows everything again.
  const voice = context.createGain(), noise = context.createGain();
  voice.gain.value = 0.54;
  noise.gain.value = 1.13;
  const receiver = [filter("highpass", 420, 0.7), filter("lowpass", 2500, 0.54), filter("lowpass", 2500, 1.3)];
  const chain: AudioNode[] = [...microphone, compressor, drive, voice, ...receiver];
  chain.reduce((from, to) => from.connect(to)).connect(destination);
  noise.connect(receiver[0]);
  return { input: microphone[0] as AudioNode, noise: noise as AudioNode, dispose() { for (const node of [...chain, noise]) node.disconnect(); } };
}

/** Four seconds of static that swells and crackles, looped under each call. */
export function createRadioStatic(context: BaseAudioContext): AudioBuffer {
  const rate = context.sampleRate, buffer = context.createBuffer(1, rate * 4, rate), samples = buffer.getChannelData(0);
  let crackle = 0;
  for (let i = 0; i < samples.length; i++) {
    const swell = 1 + 0.35 * Math.sin((i / samples.length) * Math.PI * 6) + 0.2 * Math.sin((i / samples.length) * Math.PI * 22);
    if (Math.random() < 7 / rate) crackle = 1;
    crackle *= 1 - 260 / rate;
    samples[i] = (Math.random() * 2 - 1) * (0.075 * swell + 0.4 * crackle);
  }
  return buffer;
}

const KEY_UP = 0.12, TAIL = 0.17;
/** One call: the carrier opens, the words run over static, and the receiver's squelch closes with a burst of noise. */
export function scheduleTransmission(context: BaseAudioContext, bus: ReturnType<typeof createRadioAudioBus>, bank: AudioBuffer,
  hiss: AudioBuffer, takes: readonly RadioClip[], start: number): AudioBufferSourceNode[] {
  const sources: AudioBufferSourceNode[] = [];
  const play = (buffer: AudioBuffer, to: AudioNode, when: number, offset: number, seconds: number, loop = false) => {
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = loop;
    source.connect(to);
    source.start(when, offset, seconds);
    sources.push(source);
    return source;
  };
  let at = start + KEY_UP;
  for (const take of takes) {
    play(bank, bus.input, at, take.at, take.seconds);
    at += take.seconds;
  }
  const envelope = context.createGain();
  envelope.connect(bus.noise);
  envelope.gain.setValueAtTime(3.2, start);
  envelope.gain.setTargetAtTime(1, start + 0.03, 0.02);
  envelope.gain.setValueAtTime(4.5, at);
  envelope.gain.setValueAtTime(4.5, at + TAIL - 0.02);
  envelope.gain.linearRampToValueAtTime(0, at + TAIL);
  play(hiss, envelope, start, Math.random() * 3, at + TAIL - start, true).addEventListener("ended", () => envelope.disconnect());
  return sources;
}

/** The navigator is on the aircraft's own intercom: close and clear, with only the headset's narrower range. */
export function createIntercomBus(context: BaseAudioContext, destination: AudioNode): AudioNode {
  const high = context.createBiquadFilter(), low = context.createBiquadFilter(), presence = context.createBiquadFilter(), level = context.createDynamicsCompressor();
  high.type = "highpass";
  high.frequency.value = 170;
  low.type = "lowpass";
  low.frequency.value = 5200;
  presence.type = "peaking";
  presence.frequency.value = 2300;
  presence.gain.value = 3;
  level.threshold.value = -22;
  level.ratio.value = 3;
  high.connect(presence).connect(low).connect(level).connect(destination);
  return high;
}

/** Speech is recorded at 22.05 kHz. Decoding at that rate takes less than half the memory of the output rate. */
export const decodeSpeech = (data: ArrayBuffer): Promise<AudioBuffer> => new OfflineAudioContext(1, 1, 22050).decodeAudioData(data);
