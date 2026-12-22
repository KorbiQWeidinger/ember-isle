// The way out for everything you can hear. Browsers keep a page silent until
// the player has clicked, tapped or pressed a key, so sound starts there.
const HUSH = 0.35; // music level while the game waits
const HUSH_TONE = 700; // Hz, everything above is muffled while the game waits

export function createAudio() {
  // iPhones play a page's sound like a ringtone: nothing at all in silent mode. This makes it count as music (iOS 17 and later).
  if (navigator.audioSession) navigator.audioSession.type = "playback";
  const ctx = new AudioContext();
  const master = ctx.createDynamicsCompressor(); // catches peaks when much sounds at once
  master.threshold.value = -8;
  master.ratio.value = 6;
  master.connect(ctx.destination);
  const tone = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 20000, Q: 0.4 });
  const music = ctx.createGain();
  music.connect(tone).connect(master);
  const effects = ctx.createGain(); // footsteps, roars and the like connect here
  effects.connect(master);

  let hushed = false;
  const wake = () => {
    // "interrupted" is what Safari calls it after a phone call
    if (ctx.state !== "running" && !document.hidden) ctx.resume().catch(() => {});
  };
  for (const type of ["pointerup", "touchend", "click", "keydown"]) addEventListener(type, wake, true);
  document.addEventListener("visibilitychange", () => (document.hidden ? ctx.suspend().catch(() => {}) : wake()));

  return {
    ctx,
    music,
    effects,
    /** Tries to start the sound. Only works once the browser counts the player as active. */
    wake,
    /** Muffles the music while the controls screen is open. */
    hush(on) {
      if (on === hushed) return;
      hushed = on;
      music.gain.setTargetAtTime(on ? HUSH : 1, ctx.currentTime, 0.15);
      tone.frequency.setTargetAtTime(on ? HUSH_TONE : 20000, ctx.currentTime, 0.15);
    },
  };
}
