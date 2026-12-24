// Voices. A recorded line is played; until the lines are recorded, the browser reads them out as a stand-in.
const VOICES = { // pitch and pace of the stand-in
  hero: [1.35, 1.05], jory: [1.1, 1.1], children: [1.8, 1], child: [1.8, 1.05], ferenc: [0.8, 1.1], maja: [1.2, 0.95],
  kol: [0.45, 0.9], berta: [1.05, 0.75], halvard: [0.55, 0.85], sabri: [1.0, 0.85],
};

/** sound: from src/boss/sound.js, or null. recorded: the names of the lines that exist as files. */
export function createVoice(sound = null, recorded = new Set()) {
  const synth = window.speechSynthesis ?? null;
  let left = 0; // s, if nothing tells us when a line is over
  let utterance = null;
  return {
    get speaking() {
      return left > 0;
    },
    say({ id, who, text }) {
      if (recorded.has(id)) {
        left = Math.max(sound.say(id), 1);
        return;
      }
      const words = text.replace(/\(.*?\)/g, "").trim();
      left = 0.7 + words.length * 0.065;
      if (!synth) return;
      synth.cancel();
      const mine = (utterance = new SpeechSynthesisUtterance(words));
      const english = synth.getVoices().filter((v) => v.lang.startsWith("en"));
      mine.voice = english[[...who].reduce((n, c) => n + c.charCodeAt(0), 0) % Math.max(1, Math.min(english.length, 6))] ?? null;
      mine.lang = "en";
      [mine.pitch, mine.rate] = VOICES[who] ?? [1, 1];
      mine.onstart = () => mine === utterance && (left = 25);
      mine.onend = () => mine === utterance && (left = 0);
      synth.speak(mine);
    },
    stop() {
      left = 0;
      utterance = null;
      synth?.cancel();
      sound?.quiet();
    },
    update(dt) {
      left -= dt;
    },
  };
}
