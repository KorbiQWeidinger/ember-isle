// Everything you can hear: public/boss/audio/. Browsers stay silent until the player has clicked, tapped or pressed a key.
import { Vector3 } from "../core/babylon.js";
import { fetchFile } from "../core/files.js";
import { clamp, smoothstep } from "../core/numbers.js";
import { seenFrom } from "../core/space.js";

import { address } from "./address.js";
const RISE = Float32Array.from({ length: 33 }, (_, i) => Math.sin((i / 32) * (Math.PI / 2)));
const FALL = RISE.slice().reverse();

const RATES = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]; // thousand bits a second, by the number in an MP3's head
/** s an MP3 takes, from its first head: all of ours have the same rate from beginning to end. */
function lengthOf(data) {
  const all = new Uint8Array(data);
  let at = 0;
  if (all[0] === 0x49 && all[1] === 0x44 && all[2] === 0x33) at = 10 + ((all[6] << 21) | (all[7] << 14) | (all[8] << 7) | all[9]); // notes about it come first
  while (at < all.length - 2 && !(all[at] === 0xff && (all[at + 1] & 0xe0) === 0xe0)) at++;
  return ((all.length - at) * 8) / ((RATES[all[at + 2] >> 4] || 128) * 1000);
}

/** camera: whose ears they are. ctx: an output that is already in use. */
export function createSound(camera, ctx = new AudioContext()) {
  if (navigator.audioSession) navigator.audioSession.type = "playback"; // otherwise iPhones are silent in silent mode
  const master = new DynamicsCompressorNode(ctx, { threshold: -10, ratio: 6 });
  master.connect(ctx.destination);
  const tone = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 20000, Q: 0.4 });
  const music = new GainNode(ctx, { gain: 0.6 });
  music.connect(tone).connect(master);
  const voices = new GainNode(ctx, { gain: 1.25 });
  voices.connect(master);
  const ear = new AnalyserNode(ctx, { fftSize: 1024 }); // hears the one who speaks, for the mouths
  const heard = new Float32Array(1024);
  const effects = new GainNode(ctx, { gain: 0.8 });
  effects.connect(master);

  let list = { music: {}, loops: {}, sounds: {}, lines: {} }; // public/boss/audio/audio.json
  const buffers = new Map(); // file -> AudioBuffer or the promise of it
  const packed = new Map(); // file -> what came from the server. Unpacked it takes twenty times the room, so lines and sequences are unpacked when they are needed
  const last = new Map(); // name -> when it last began
  const ears = new Vector3();
  let hushed = false;
  let mood = null;
  let coming = null; // the piece that was asked for ahead of time
  let round = null; // { gain, next, name, sources }
  let speaking = null;
  let asked = 0; // counts the lines, so that one that is still being unpacked knows whether another has come
  let speaker = null; // "hero", "rival" ...: from the name of the line
  const voice = { loud: 0, high: 0 };
  const loops = new Map();

  const wake = () => ctx.state !== "running" && !document.hidden && ctx.resume().catch(() => {});
  for (const type of ["pointerup", "touchend", "click", "keydown"]) addEventListener(type, wake, true);
  addEventListener("gamepadconnected", wake);
  document.addEventListener("visibilitychange", () => (document.hidden ? ctx.suspend().catch(() => {}) : wake()));

  const entry = (name) => list.sounds[name] ?? list.music[name] ?? list.loops[name] ?? list.lines[name];
  const files = (name) => entry(name)?.files ?? [entry(name)?.file ?? `${name}.mp3`];
  const bytes = (url) => fetchFile(url).then((r) => r.arrayBuffer());
  function load(file, url = address(`audio/${file}`)) {
    if (buffers.has(file)) return Promise.resolve(buffers.get(file));
    const loading = (packed.has(file) ? Promise.resolve(packed.get(file).slice(0)) : bytes(url)).then((data) => ctx.decodeAudioData(data))
      .then((buffer) => (buffers.set(file, buffer), buffer));
    loading.catch((error) => {
      console.warn("A sound is missing:", file, error.message);
      buffers.delete(file);
    });
    buffers.set(file, loading);
    return loading;
  }
  /** Returns the s it takes, or 0 if it does not come: nobody waits for a sound that is not there, least of all the whole game. */
  async function keepPacked(file, url = address(`audio/${file}`)) {
    try {
      packed.set(file, await bytes(url));
      return lengthOf(packed.get(file));
    } catch (error) {
      console.warn("A sound is missing:", file, error.message);
      return 0;
    }
  }
  /** One of the takes of a sound, if it is loaded. */
  function ready(name) {
    const takes = files(name);
    const file = takes[Math.floor(Math.random() * takes.length)];
    if (buffers.get(file) instanceof AudioBuffer) return buffers.get(file);
    load(file).catch(() => {});
    return null;
  }

  function fade(gain, to, seconds) {
    const now = ctx.currentTime;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(gain.value, now);
    gain.setTargetAtTime(to, now, seconds / 4);
  }

  function musicRound(voice) {
    const buffer = buffers.get(files(voice.name)[0]);
    const { start = 0, end = buffer.duration, blend = 0.4 } = list.music[voice.name] ?? {};
    const at = Math.max(voice.next, ctx.currentTime + 0.02);
    const from = voice.rounds ? start : 0;
    const long = end - from; // the lap comes after it
    const lap = Math.min(blend, long / 4);
    const source = new AudioBufferSourceNode(ctx, { buffer });
    const out = new GainNode(ctx);
    if (voice.rounds) out.gain.setValueCurveAtTime(RISE, at, lap);
    out.gain.setValueCurveAtTime(FALL, at + long, lap);
    source.connect(out).connect(voice.gain);
    source.start(at, from);
    source.stop(at + long + lap + 0.05);
    voice.sources.add(source);
    source.onended = () => (voice.sources.delete(source), out.disconnect());
    voice.rounds++;
    voice.next = at + long;
  }

  return {
    ctx,
    /** Reads what there is and loads the short sounds, or only those named. */
    async start(only = null) {
      try {
        list = { ...list, ...(await (await fetchFile(address("audio/audio.json"))).json()) };
      } catch (error) {
        console.warn("No list of sounds", error);
      }
      const of = (part) => Object.keys(part).filter((name) => !only || only.includes(name)).flatMap(files);
      await Promise.allSettled([...[list.sounds, list.loops].flatMap(of).map((file) => load(file)), ...of(list.lines).map((file) => keepPacked(file))]);
    },
    /**
     * What only the town has, its dialogue and its sequences: the fight never fetches it. It stays packed until it is needed, and then comes some
     * hundredths of a second late; unpack() ahead of it where that matters. Returns the s it takes.
     */
    loadLine: (id, url) => keepPacked(`${id}.mp3`, url),
    /** Unpacks all of these now. which: matches the beginning of their names. */
    unpack: (which) => Promise.allSettled([...packed.keys()].filter((file) => file.startsWith(which)).map((file) => load(file))),
    /** They are not needed for now. What still plays goes on. */
    pack(which) {
      for (const file of packed.keys()) if (file.startsWith(which)) buffers.delete(file);
    },
    /** Loads a piece of music before it is needed. */
    fetch: (name) => load(files((coming = name))[0]).catch(() => {}),
    /** at: where in the world; without it, everywhere. gap: s in which the same sound does not begin again. */
    play(name, { at = null, volume = 1, rate = 1, gap = 0.05, vary = 0.06 } = {}) {
      const buffer = ready(name);
      const [file] = files(name);
      if (!buffer && packed.has(file) && ctx.state === "running") load(file).then(() => this.play(name, { at, volume, rate, gap, vary }), () => {});
      if (!buffer || ctx.state !== "running" || ctx.currentTime - (last.get(name) ?? -9) < gap) return;
      last.set(name, ctx.currentTime);
      const source = new AudioBufferSourceNode(ctx, { buffer, playbackRate: rate * (1 + (Math.random() - 0.5) * 2 * vary) });
      const gain = new GainNode(ctx, { gain: volume * (list.sounds[name]?.volume ?? 1) });
      const pan = new StereoPannerNode(ctx);
      if (at) {
        seenFrom(camera, at.x, at.y ?? 0, at.z, ears);
        const far = ears.length();
        gain.gain.value *= Math.min(1, 7 / Math.max(far, 1));
        pan.pan.value = clamp((ears.x / Math.max(far, 1)) * 0.8, -0.8, 0.8);
      }
      source.connect(gain).connect(pan).connect(effects);
      source.start();
    },
    /** One piece of music from this second on, for a sequence that is cut to it. Returns { time, fade(seconds) }, time being where it is, or null while nothing can be heard. */
    cue(name, from = 0, volume = 1) {
      const buffer = ready(name);
      if (!buffer || ctx.state !== "running" || from >= buffer.duration) return null;
      const source = new AudioBufferSourceNode(ctx, { buffer });
      const gain = new GainNode(ctx, { gain: 0 });
      source.connect(gain).connect(tone);
      const begun = ctx.currentTime - from;
      gain.gain.setTargetAtTime(volume, ctx.currentTime, from > 0.5 ? 0.15 : 0.01);
      source.start(0, Math.max(0, from));
      return {
        get time() {
          return ctx.currentTime - begun;
        },
        fade(seconds) {
          fade(gain.gain, 0, seconds);
          source.stop(ctx.currentTime + seconds * 1.5);
        },
      };
    },
    /** A spoken line. Returns the s it takes; the music steps back for it. */
    say(name, who = name.split("-")[1]) {
      const [file] = files(name);
      const buffer = ready(name);
      const mine = ++asked;
      speaking?.stop();
      speaking = null;
      if (ctx.state !== "running") return 0;
      if (!buffer && packed.has(file)) {
        load(file).then(() => (mine === asked ? this.say(...arguments) : buffers.delete(file)), () => {});
        return lengthOf(packed.get(file));
      }
      if (!buffer) return 0;
      if (packed.has(file)) buffers.delete(file); // it is said only once
      const source = (speaking = new AudioBufferSourceNode(ctx, { buffer }));
      source.connect(voices);
      source.connect(ear);
      speaker = who;
      source.onended = () => speaking === source && (speaking = null);
      source.start();
      return buffer.duration;
    },
    /** How `who` sounds right now: { loud, high }, or null if they are silent. */
    voiceOf(who) {
      return speaking && speaker === who ? voice : null;
    },
    quiet() {
      asked++;
      speaking?.stop();
      speaking = null;
    },
    /** Something that goes on, like wind. */
    loop(name, volume) {
      const buffer = ready(name);
      if (!buffer || ctx.state !== "running") return;
      let voice = loops.get(name);
      if (!voice) {
        if (!volume) return;
        const source = new AudioBufferSourceNode(ctx, { buffer, loop: true, loopStart: list.loops[name]?.start ?? 0, loopEnd: list.loops[name]?.end ?? buffer.duration });
        voice = new GainNode(ctx, { gain: 0 });
        source.connect(voice).connect(effects);
        source.start();
        loops.set(name, voice);
      }
      voice.gain.setTargetAtTime(volume, ctx.currentTime, 0.4);
    },
    /** The piece that plays from now on, or null. */
    set music(name) {
      mood = name;
    },
    get music() {
      return mood;
    },
    hush(on) {
      if (on === hushed) return;
      hushed = on;
      tone.frequency.setTargetAtTime(on ? 600 : 20000, ctx.currentTime, 0.12);
      fade(music.gain, on ? 0.3 : 0.6, 0.5);
    },
    update() {
      if (ctx.state !== "running") return;
      if (speaking) {
        ear.getFloatTimeDomainData(heard);
        let sum = 0;
        let turns = 0;
        for (let i = 1; i < heard.length; i++) {
          sum += heard[i] * heard[i];
          if (heard[i] > 0 !== heard[i - 1] > 0) turns++;
        }
        voice.loud = Math.sqrt(sum / heard.length);
        // How often it crosses zero: about 400 times a second in an "oh", 3,000 and more in an "ee" or "s"
        const often = (turns * ctx.sampleRate) / heard.length;
        voice.high += (smoothstep(often, 600, 3200) - voice.high) * 0.35;
      }
      if (!hushed) music.gain.setTargetAtTime(speaking ? 0.32 : 0.6, ctx.currentTime, 0.25);
      if (mood !== (round?.name ?? null)) {
        if (mood && !ready(mood)) return;
        if (round) {
          const old = round;
          fade(old.gain.gain, 0, list.music[mood]?.fade ?? 1.6);
          setTimeout(() => {
            for (const source of old.sources) source.stop();
            old.gain.disconnect();
            // An unpacked song takes 40 MB: only the one that plays and the one that comes next stay
            for (const name of Object.keys(list.music)) if (name !== mood && name !== coming && name !== round?.name) buffers.delete(files(name)[0]);
          }, 4000);
        }
        round = null;
        if (mood) {
          round = { name: mood, gain: new GainNode(ctx, { gain: 0 }), next: 0, rounds: 0, sources: new Set() };
          round.gain.connect(music);
          fade(round.gain.gain, list.music[mood]?.volume ?? 1, 0.8);
        }
      }
      if (round && ctx.currentTime > round.next - 2) musicRound(round);
    },
  };
}
