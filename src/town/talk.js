import knock from "./knock.mp3?url";

const takes = import.meta.glob("./voices/*.mp3", { eager: true, import: "default", query: "?url" });

export function createVoice(sound) {
  const durations = new Map();
  let left = 0;
  return {
    async load() {
      await Promise.allSettled([sound.loadLine("town-knock", knock), ...Object.entries(takes).map(async ([path, url]) => {
        const id = path.split("/").pop().slice(0, -4);
        durations.set(id, await sound.loadLine(id, url));
      })]);
    },
    get hasOpening() {
      return [1, 2, 3, 4].every((n) => durations.has(`pro-${n}`));
    },
    get speaking() {
      return left > 0;
    },
    say({ id, text, who }) {
      // Keep the same pace when the browser has suspended audio.
      if (durations.has(id)) left = sound.say(id, who) || durations.get(id);
      else left = 0.7 + text.replace(/\(.*?\)/g, "").trim().length * 0.065;
    },
    stop() {
      left = 0;
      sound.quiet();
    },
    update(dt) {
      left -= dt;
    },
  };
}
