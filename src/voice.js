// How loud a voice is, for the mouth of whoever speaks. Works for a recorded line and for a live voice alike.
import * as THREE from "three";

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

/** The loudness of someone talking, without the words: syllables, stressed ones, and pauses between the phrases. */
export function murmur(t) {
  const phrase = THREE.MathUtils.smoothstep(Math.sin(t * 1.9) + 0.45 * Math.sin(t * 0.83 + 1), -0.55, -0.2);
  const syllable = 0.5 - 0.5 * Math.cos(t * 26 + 2.2 * Math.sin(t * 3.1));
  return phrase * syllable * (0.62 + 0.38 * Math.sin(t * 7.3 + Math.sin(t * 2.3)));
}
