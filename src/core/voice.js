// Everybody who speaks, and what the heroine thinks. One voice at a time: what matters more is never talked over by what matters less.
// Every line is recorded beforehand and has a name of its own that stays. How the kinds sound is in src/boss/sound.js.

/**
 * What a line can be. rank: who goes before whom. lips: they move with it. thought: heard close by and in the middle, wherever the camera is,
 * and written in another hand. More kinds, such as an old memory or a vision, get a line here when the story needs them.
 */
export const KINDS = {
  SPOKEN_DIALOGUE: { rank: 2, lips: true },
  ENVIRONMENTAL_VOICE: { rank: 1 },
  INNER_THOUGHT: { rank: 0, thought: true },
};

/** takes: name of a recording -> its address. words: from words.js. */
export function createVoice(sound, takes, words) {
  const durations = new Map();
  let left = 0;
  let now = null; // the line
  const kindOf = (line) => KINDS[line.type ?? "SPOKEN_DIALOGUE"];
  const voice = {
    /** which(name): only these. */
    async load(which = () => true) {
      await Promise.allSettled(Object.entries(takes).filter(([id]) => which(id)).map(async ([id, url]) => {
        const long = await sound.loadLine(id, url);
        if (long) durations.set(id, long); // else the text itself says how long it takes
      }));
    },
    get speaking() {
      return left > 0;
    },
    /** The line that is heard, or null. */
    get line() {
      return left > 0 ? now : null;
    },
    /** May such a line begin now, or would it talk over something that matters more? */
    free: (line) => left <= 0 || kindOf(now).rank <= kindOf(line).rank,
    /** line: { id, text, who, type }, a type of KINDS. from(): how it gets here from somewhere else, see say() in sound.js. Returns whether it is said. */
    say(line, from = null) {
      if (!voice.free(line)) return false;
      const { lips, thought = false } = kindOf(line);
      now = line;
      // Keep the same pace when the browser has suspended audio.
      if (durations.has(line.id)) left = sound.say(line.id, lips ? line.who : null, { thought, from }) || durations.get(line.id);
      else left = 0.7 + line.text.replace(/\(.*?\)/g, "").trim().length * 0.065;
      words.subtitle(line.text, thought);
      return true;
    },
    stop() {
      left = 0;
      sound.quiet();
      words.subtitle("");
    },
    update(dt) {
      if (left <= 0) return;
      left -= dt;
      if (left <= 0) words.subtitle("");
    },
  };
  return voice;
}
