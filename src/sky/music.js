// What one hears above the clouds: calm music, the air, and now and then a stroke of the wings. Browsers stay silent until the first
// tap, click or key: all of it waits until then. If nobody touches anything while the page loads, it is never heard.
const START = 7.46; // s, the music goes round from START to END without a seam
const END = 42.8;

export function createFlightMusic(folder) {
  const ctx = new AudioContext();
  if (navigator.audioSession) navigator.audioSession.type = "playback"; // otherwise iPhones are silent in silent mode
  const out = new GainNode(ctx, { gain: 0 });
  out.connect(ctx.destination);
  const buffers = {};
  let over = false;

  const wake = () => ctx.state !== "running" && !document.hidden && ctx.resume().catch(() => {});
  const touches = ["pointerup", "touchend", "click", "keydown"];
  for (const type of touches) addEventListener(type, wake, true);
  const get = (name) => fetch(`${folder}${name}.mp3`)
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${r.status} for ${name}`))))
    .then((data) => ctx.decodeAudioData(data))
    .then((buffer) => (buffers[name] = buffer))
    .catch((error) => console.warn("Not to be heard:", error.message));
  function round(name, gain, loopStart, loopEnd) {
    if (over || !buffers[name]) return;
    const source = new AudioBufferSourceNode(ctx, { buffer: buffers[name], loop: true, loopStart, loopEnd });
    source.connect(new GainNode(ctx, { gain })).connect(out);
    source.start(); // the clock of ctx stands still until the first tap
  }
  get("flight").then(() => round("flight", 0.5, START, END));
  get("wind").then(() => round("wind", 2.2, 0.2, 15.8));
  get("wing");
  out.gain.setTargetAtTime(1, 0.1, 0.8);

  return {
    ctx,
    stroke(strength = 1) {
      if (over || !buffers.wing || ctx.state !== "running") return;
      const source = new AudioBufferSourceNode(ctx, { buffer: buffers.wing, playbackRate: 0.92 + Math.random() * 0.2 });
      source.connect(new GainNode(ctx, { gain: 0.7 * strength })).connect(out);
      source.start();
    },
    /** Fades out, under what comes next. The clock goes on, for the game's own sound. */
    end(seconds = 2) {
      if (over) return;
      over = true;
      for (const type of touches) removeEventListener(type, wake, true);
      if (ctx.state === "running") out.gain.setTargetAtTime(0, ctx.currentTime, seconds / 4);
      else out.gain.value = 0; // never heard, so it must not start with the first tap in the game
      setTimeout(() => out.disconnect(), ctx.state === "running" ? seconds * 1500 : 0);
    },
  };
}
