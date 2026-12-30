import type { RadioClip } from "./radioNetwork";

const filters = (context: BaseAudioContext) => (type: BiquadFilterType, frequency: number, Q: number, gain = 0) => {
  const node = context.createBiquadFilter();
  node.type = type;
  node.frequency.value = frequency;
  // Web Audio reads Q in decibels for these two types only.
  node.Q.value = type === "peaking" ? Q : 20 * Math.log10(Q);
  node.gain.value = gain;
  return node;
};

/** An overdriven stage. A little bias makes the curve lopsided. */
function overdrive(context: BaseAudioContext, amount: number, bias: number, level: number): WaveShaperNode {
  const node = context.createWaveShaper(), curve = new Float32Array(1025), shape = (x: number) => Math.tanh(amount * x + bias);
  for (let i = 0; i < curve.length; i++) curve[i] = level * (shape(i / 512 - 1) - shape(0));
  node.curve = curve;
  node.oversample = "2x";
  return node;
}

/**
 * What a voice goes through between the other station's microphone and the player's headset. The recordings are clean, so
 * every call gets the same treatment here. Levels and frequencies are tuned by ear. The intercom has its own path.
 */
export function createRadioAudioBus(context: BaseAudioContext, destination: AudioNode = context.destination) {
  const filter = filters(context);
  // Two stages each side: a steep, narrow voice band.
  const microphone = [filter("highpass", 480, 0.54), filter("highpass", 480, 1.3), filter("peaking", 1500, 0.9, 7)];
  const compressor = context.createDynamicsCompressor();
  compressor.threshold.value = -32;
  compressor.knee.value = 6;
  compressor.ratio.value = 10;
  compressor.attack.value = 0.003;
  compressor.release.value = 0.08;
  // An overdriven transmitter. The curve is slightly lopsided, which adds the rasp of a carbon microphone.
  const drive = overdrive(context, 5, 0.35, 0.6);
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

/**
 * The navigator, on the aircraft's own intercom. The microphone sits inside a rubber oxygen mask: a small hollow cup close to
 * the mouth. That gives a boxy, nasal voice, fuller than the radio stations and with no static or squelch.
 */
export function createIntercomBus(context: BaseAudioContext, destination: AudioNode) {
  const filter = filters(context);
  const mouth = [filter("highpass", 340, 0.54), filter("highpass", 340, 1.3)], cup = filter("peaking", 720, 2, 7);
  const tilt = filter("peaking", 2200, 0.6, 9);
  // The voice also reaches the microphone off the mask wall, a fraction of a millisecond late, which hollows out the middle.
  const wall = context.createDelay(0.01), reflected = context.createGain(), microphone = context.createGain();
  wall.delayTime.value = 0.00036;
  reflected.gain.value = 0.6;
  const compressor = context.createDynamicsCompressor();
  compressor.threshold.value = -28;
  compressor.knee.value = 8;
  compressor.ratio.value = 6;
  compressor.attack.value = 0.004;
  compressor.release.value = 0.12;
  const drive = overdrive(context, 4, 0.25, 0.29);
  const headset = [filter("peaking", 2700, 1.4, 5), filter("lowpass", 3500, 0.54), filter("lowpass", 3500, 1.3)];
  const breath = [filter("bandpass", 950, 0.8), filter("peaking", 1900, 1.5, 6)];
  const chain: AudioNode[] = [...mouth, tilt, cup, microphone, compressor, drive, ...headset];
  chain.reduce((from, to) => from.connect(to)).connect(destination);
  cup.connect(wall).connect(reflected).connect(microphone);
  breath[0].connect(breath[1]).connect(headset[0]);
  return { input: mouth[0] as AudioNode, air: breath[0] as AudioNode };
}

/** Plain noise, shaped into the navigator's breathing by the mask. */
export function createMaskAir(context: BaseAudioContext): AudioBuffer {
  const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate), samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  return buffer;
}

const AIRFLOW = 0.012, BREATH = 0.6;
/** One call: words at once, so warnings are not delayed, over faint airflow, then a breath as the navigator stops talking. */
export function scheduleIntercom(context: BaseAudioContext, bus: ReturnType<typeof createIntercomBus>, bank: AudioBuffer,
  air: AudioBuffer, takes: readonly RadioClip[], start: number): AudioBufferSourceNode[] {
  let at = start;
  const sources = takes.map(take => {
    const source = context.createBufferSource();
    source.buffer = bank;
    source.connect(bus.input);
    source.start(at, take.at, take.seconds);
    at += take.seconds;
    return source;
  });
  const flow = context.createGain(), source = context.createBufferSource(), strength = 0.05 + Math.random() * 0.04;
  flow.connect(bus.air);
  flow.gain.setValueAtTime(0, start);
  flow.gain.linearRampToValueAtTime(AIRFLOW, start + 0.04);
  flow.gain.setValueAtTime(AIRFLOW, at);
  flow.gain.linearRampToValueAtTime(strength, at + 0.2);
  flow.gain.linearRampToValueAtTime(0, at + BREATH);
  source.buffer = air;
  source.loop = true;
  source.connect(flow);
  source.start(start, Math.random(), at + BREATH - start);
  source.addEventListener("ended", () => flow.disconnect());
  return [...sources, source];
}

/** Speech is recorded at 22.05 kHz. Decoding at that rate takes less than half the memory of the output rate. */
export const decodeSpeech = (data: ArrayBuffer): Promise<AudioBuffer> => new OfflineAudioContext(1, 1, 22050).decodeAudioData(data);
