// The music: one looping track per mood, blended when the story moves on.
//
// loop: second at which the next round starts, while the last bar still rings
//       out underneath. Without it the file plays to its end.
// lap:  seconds by which two rounds are blended, for tracks that do not ring out.
//       With a loop, the lap comes after it.
// fade: seconds this mood takes to come in; the one before leaves in that time.
// next: moods that may follow, loaded ahead so they can start at once.
const MOODS = {
  calm: { loop: 82.286, lap: 1.714, fade: 5, next: ["frost", "fight"] },
  frost: { loop: 27.429, lap: 1.714, fade: 4, next: ["fight"] },
  fight: { loop: 54.857, lap: 0.429, fade: 0.4, next: ["warm", "calm"] },
  warm: { loop: 34.286, lap: 1.714, fade: 4, next: ["calm"] },
  story: { lap: 2, fade: 3, next: [] }, // the guide at /story
};
const AHEAD = 3; // s before a round ends in which the next one is lined up, longer than the game may hang
// Together these two always sound equally loud.
const RISE = Float32Array.from({ length: 33 }, (_, i) => Math.sin((i / 32) * (Math.PI / 2)));
const FALL = RISE.slice().reverse();
const url = (mood) => `${import.meta.env.BASE_URL}music/${mood}.mp3`;

export function createMusic(audio) {
  const { ctx } = audio;
  const files = new Map(); // mood -> promise of the file, kept for the whole game
  const decoded = new Map(); // mood -> promise of its sound, large, so only for the moods in reach
  const voices = new Map(); // mood -> { gain, sources, nextStart, end }
  let mood = null;
  let waiting = null; // the mood that is being loaded
  let retry = 0; // no new attempt before this time, after a failed one

  async function fetchFile(name) {
    const response = await fetch(url(name));
    if (!response.ok) throw new Error(`${response.status} for ${response.url}`);
    return response.arrayBuffer();
  }

  function load(name) {
    if (!files.has(name)) files.set(name, fetchFile(name));
    // Decoding empties the buffer it is given, hence the copy.
    if (!decoded.has(name)) decoded.set(name, files.get(name).then((file) => ctx.decodeAudioData(file.slice(0))));
    const sound = decoded.get(name);
    sound.catch(() => {
      // A lost connection must not silence this mood for good.
      files.delete(name);
      if (decoded.get(name) === sound) decoded.delete(name);
    });
    return sound;
  }

  /** Lets go of what cannot be heard soon. A minute of sound takes about 20 MB. */
  function tidy() {
    const keep = new Set([mood, ...MOODS[mood].next, ...voices.keys()]);
    for (const name of decoded.keys()) if (!keep.has(name)) decoded.delete(name);
  }

  function startRound(voice, buffer, { loop, lap = 0 }) {
    const at = Math.max(voice.nextStart, ctx.currentTime);
    const source = new AudioBufferSourceNode(ctx, { buffer });
    const length = loop ?? buffer.duration - lap; // without the lap
    let out = source;
    if (lap) {
      out = source.connect(ctx.createGain());
      if (voice.rounds) out.gain.setValueCurveAtTime(RISE, at, lap);
      out.gain.setValueCurveAtTime(FALL, at + length, lap);
    }
    out.connect(voice.gain);
    source.start(at);
    voice.sources.add(source);
    source.onended = () => {
      voice.sources.delete(source);
      out.disconnect();
    };
    voice.rounds++;
    voice.nextStart = at + length;
  }

  function fadeTo(voice, level, seconds) {
    const { gain } = voice.gain;
    const now = ctx.currentTime;
    // Starts from what is heard right now, also in the middle of another blend.
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(gain.value, now);
    gain.setTargetAtTime(level, now, seconds / 4);
    voice.end = level ? Infinity : now + seconds * 1.6;
  }

  function stop(name) {
    const voice = voices.get(name);
    for (const source of voice.sources) source.stop();
    voice.gain.disconnect();
    voices.delete(name);
  }

  function begin(name, buffer) {
    const { fade } = MOODS[name];
    for (const [other, voice] of voices) if (other !== name && voice.end === Infinity) fadeTo(voice, 0, fade);
    let voice = voices.get(name);
    if (!voice) {
      voice = { gain: new GainNode(ctx, { gain: 0 }), sources: new Set(), rounds: 0, nextStart: 0, end: Infinity, buffer };
      voice.gain.connect(audio.music);
      voices.set(name, voice);
    }
    fadeTo(voice, 1, fade);
  }

  return {
    get mood() {
      return mood;
    },
    /** Moves on to "calm", "frost", "fight" or "warm". Fine to call every frame. */
    play(name) {
      if (name === mood) return;
      if (!MOODS[name]) throw new Error(`Unknown mood ${name}`);
      mood = name;
    },
    /** Once per frame. */
    update() {
      if (!mood || ctx.state !== "running") return;
      const now = ctx.currentTime;
      if (voices.get(mood)?.end !== Infinity && waiting !== mood && now >= retry) {
        const wanted = (waiting = mood);
        load(wanted)
          .then((buffer) => {
            if (mood !== wanted) return; // the story was faster
            begin(wanted, buffer);
            MOODS[wanted].next.forEach((name) => load(name).catch(() => {})); // tried again when it is needed
            tidy();
          })
          .catch((err) => {
            console.warn(`No music for ${wanted}`, err);
            retry = ctx.currentTime + 10;
          })
          .finally(() => {
            if (waiting === wanted) waiting = null;
          });
      }
      for (const [name, voice] of voices) {
        if (now > voice.end) stop(name);
        else if (now > voice.nextStart - AHEAD) startRound(voice, voice.buffer, MOODS[name]);
      }
    },
  };
}
