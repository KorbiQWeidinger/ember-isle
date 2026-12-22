// How loud a voice is, for the mouth of whoever speaks. Works for a recorded line and for a live voice alike.
const QUIET = -44; // dB: below this the mouth stays closed
const LOUD = -13; // dB: here it is wide open

/** 0 to 1 for a short piece of sound (samples from -1 to 1). */
export function loudness(samples) {
  let sum = 0;
  for (const s of samples) sum += s * s;
  const level = 10 * Math.log10(sum / samples.length + 1e-9);
  return Math.min(1, Math.max(0, (level - QUIET) / (LOUD - QUIET))) ** 1.6;
}

/** Listens to an audio node without changing it. Returns a function that gives its loudness now. */
export function listen(node) {
  const analyser = node.context.createAnalyser();
  analyser.fftSize = 1024;
  node.connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  return () => {
    analyser.getFloatTimeDomainData(samples);
    return loudness(samples);
  };
}
