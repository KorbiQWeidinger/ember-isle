// Preserve the scene timing while ElevenLabs recordings are pending.
/** sound: from src/boss/sound.js, or null. recorded: the names of the lines that exist as files. */
export function createVoice(sound = null, recorded = new Set()) {
  let left = 0; // s, if nothing tells us when a line is over
  return {
    get speaking() {
      return left > 0;
    },
    say({ id, text }) {
      if (recorded.has(id)) {
        left = Math.max(sound.say(id), 1);
        return;
      }
      const words = text.replace(/\(.*?\)/g, "").trim();
      left = 0.7 + words.length * 0.065;
    },
    stop() {
      left = 0;
      sound?.quiet();
    },
    update(dt) {
      left -= dt;
    },
  };
}
