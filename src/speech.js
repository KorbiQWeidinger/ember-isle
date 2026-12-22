// Spoken lines from public/voices/: plays one after the other and tells how loud it is right now, for the speaker's mouth.
import { listen } from "./voice.js";

/** audio: from createAudio(). Returns { load(url), say(url), stop(), speaking, level() }. */
export function createSpeech({ ctx, effects }) {
  const out = ctx.createGain();
  out.connect(effects);
  const loudness = listen(out);
  const lines = new Map(); // url -> its sound, or the promise of it
  let source = null;

  async function load(url) {
    if (!lines.has(url)) {
      const loading = fetch(url).then((r) => {
        if (!r.ok) throw new Error(`${r.status} for ${url}`);
        return r.arrayBuffer();
      });
      lines.set(url, loading.then((data) => ctx.decodeAudioData(data)).then((sound) => (lines.set(url, sound), sound)));
      lines.get(url).catch((err) => {
        lines.delete(url);
        console.error("A spoken line is missing", err);
      });
    }
    return lines.get(url);
  }
  function stop() {
    source?.stop();
    source = null;
  }

  return {
    load,
    stop,
    /** Starts a line that is loaded. Returns the s it takes, or 0 when it isn't there yet. */
    say(url) {
      const sound = lines.get(url);
      if (!(sound instanceof AudioBuffer)) return 0;
      stop();
      const mine = (source = new AudioBufferSourceNode(ctx, { buffer: sound }));
      mine.onended = () => source === mine && (source = null);
      mine.connect(out);
      mine.start();
      return sound.duration;
    },
    get speaking() {
      return source !== null;
    },
    /** 0 to 1 */
    level: () => (source ? loudness() : 0),
  };
}
