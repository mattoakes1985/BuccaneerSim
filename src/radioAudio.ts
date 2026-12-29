/** External radio audio path. Intercom retains its existing unfiltered bus. */
export function createRadioAudioBus(context: AudioContext, destination: AudioNode = context.destination) {
  const input=context.createGain();
  const high=context.createBiquadFilter(),low=context.createBiquadFilter(),compressor=context.createDynamicsCompressor();
  high.type="highpass";high.frequency.value=350;
  low.type="lowpass";low.frequency.value=2900;
  compressor.threshold.value=-24;compressor.ratio.value=4;
  input.connect(high).connect(low).connect(compressor).connect(destination);
  return {input,dispose(){input.disconnect();high.disconnect();low.disconnect();compressor.disconnect();}};
}
