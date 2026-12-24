// The music while the crystal fills with fire. Browsers stay silent until the first tap, click or key: the music waits
// at its first note until then, however late that comes. If nobody touches anything while it loads, it never plays.
const START = 0.4; // s, the round from START to END repeats without a seam
const END = 27.8286;

/** Call it before anything else loads, and hand ctx on to the game's own sound: one tap then wakes both. */
export function createLoadingMusic(url, ctx = new AudioContext()) {
  if (navigator.audioSession) navigator.audioSession.type = "playback"; // otherwise iPhones are silent in silent mode
  const cold = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 700, Q: 0.3 }); // muffled by the ice at first
  const out = new GainNode(ctx, { gain: 0.75 });
  cold.connect(out).connect(ctx.destination);
  let source = null;
  let over = false;

  const wake = () => ctx.state !== "running" && !document.hidden && ctx.resume().catch(() => {});
  const touches = ["pointerup", "touchend", "click", "keydown"];
  for (const type of touches) addEventListener(type, wake, true);

  fetch(url)
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${r.status}`))))
    .then((data) => ctx.decodeAudioData(data))
    .then((buffer) => {
      if (over) return;
      source = new AudioBufferSourceNode(ctx, { buffer, loop: true, loopStart: START, loopEnd: END });
      source.connect(cold);
      source.start(); // the clock of ctx stands still until the first tap
    })
    .catch((error) => console.warn("No loading music:", error.message));

  return {
    ctx,
    /** part: 0 to 1, how full of fire the crystal is. The sound opens up with it. */
    warm(part) {
      cold.frequency.setTargetAtTime(700 * 25 ** Math.min(1, Math.max(0, part)), ctx.currentTime, 0.5);
    },
    /** When the crystal bursts into light: fades out over about 2 s, under the first music of the game. */
    end() {
      over = true;
      for (const type of touches) removeEventListener(type, wake, true);
      const now = ctx.currentTime;
      if (ctx.state === "running") out.gain.setTargetAtTime(0, now, 0.55);
      else out.gain.value = 0; // never heard, so it must not start with the first tap in the game
      source?.stop(now + (ctx.state === "running" ? 3 : 0));
    },
  };
}
