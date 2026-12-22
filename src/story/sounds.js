// Paper and leather, made from filtered noise in code: a page that lifts, sweeps and settles, and the cover falling open.
export function createSounds(audio) {
  const { ctx } = audio;
  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = noise.getChannelData(0);
  // Not even noise: paper crackles, so single grains stand out.
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (Math.random() < 0.02 ? 1 : 0.34);

  const out = ctx.createGain();
  out.gain.value = 0.55;
  out.connect(audio.effects);

  /** One breath of noise: points = [[time, level], ...], tones = [[time, Hz], ...]. */
  function brush(at, points, tones, { type = "bandpass", q = 0.7, pan = 0 } = {}) {
    const source = new AudioBufferSourceNode(ctx, { buffer: noise, loop: true, playbackRate: 0.85 + Math.random() * 0.3 });
    const filter = new BiquadFilterNode(ctx, { type, Q: q, frequency: tones[0][1] });
    const gain = new GainNode(ctx, { gain: 0 });
    gain.gain.setValueAtTime(0, at);
    for (const [t, v] of points) gain.gain.linearRampToValueAtTime(v, at + t);
    filter.frequency.setValueAtTime(tones[0][1], at);
    for (const [t, f] of tones.slice(1)) filter.frequency.exponentialRampToValueAtTime(f, at + t);
    source.connect(filter).connect(gain).connect(new StereoPannerNode(ctx, { pan })).connect(out);
    source.start(at, Math.random());
    source.stop(at + points.at(-1)[0] + 0.05);
  }

  const ready = () => ctx.state === "running";
  return {
    page() {
      if (!ready()) return;
      const t = ctx.currentTime + Math.random() * 0.02;
      const k = 0.85 + Math.random() * 0.3;
      brush(t, [[0.03, 0.16 * k], [0.12, 0.05], [0.2, 0]], [[0, 2400], [0.2, 4200]], { pan: 0.25 });
      brush(t + 0.12, [[0.2, 0.13 * k], [0.42, 0.2 * k], [0.62, 0.03], [0.75, 0]], [[0, 1500], [0.4, 3300 * k], [0.75, 1300]], { q: 0.5 });
      brush(t + 0.78, [[0.015, 0.17 * k], [0.06, 0.05], [0.18, 0]], [[0, 1900], [0.18, 700]], { pan: -0.25 });
    },
    open() {
      if (!ready()) return;
      const t = ctx.currentTime;
      brush(t, [[0.25, 0.05], [0.7, 0.09], [1.1, 0.02], [1.2, 0]], [[0, 380], [0.6, 620], [1.2, 300]], { q: 5 }); // the hinge gives way
      brush(t + 1.15, [[0.012, 0.9], [0.09, 0.22], [0.32, 0]], [[0, 190], [0.3, 70]], { type: "lowpass" }); // the cover comes down
      brush(t + 1.17, [[0.01, 0.14], [0.12, 0]], [[0, 1700], [0.12, 800]]);
    },
  };
}
