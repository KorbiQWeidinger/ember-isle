// The few words that ever lie over the picture, all of them small and only for a moment: what she is to do, which key does something here,
// and subtitles for whoever wants them.
import "./words.css";

const KEY = "aythra-subtitles";
const STAYS = 7; // s that a task is seen
/** What is pressed, by device. A thumb simply taps the ember. */
const USE = { pad: "<kbd>A</kbd>", keyboard: "<kbd>E</kbd>", touch: "<i></i>" };
const HINTS = {
  move: { pad: "<kbd>L</kbd> Walk", keyboard: "<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Walk", touch: "Left thumb: walk" },
  look: { pad: "<kbd>R</kbd> Look around", keyboard: "Mouse: look around", touch: "Right thumb: look around" },
};

export function createWords() {
  const add = (id, tag = "p") => document.body.appendChild(Object.assign(document.createElement(tag), { id }));
  const [subtitle, task, hint, prompt] = [add("subtitle"), add("task"), add("hint"), add("prompt", "button")];
  prompt.type = "button";
  task.setAttribute("role", "status");
  let on = false;
  try {
    on = localStorage.getItem(KEY) === "on";
  } catch {
    // A private window keeps nothing: they stay off
  }
  let seen = 0; // s the task still stays
  let tapped = false;
  let shown = ""; // on the prompt
  prompt.addEventListener("click", () => (tapped = true));
  const fill = (el, html) => {
    if (html) el.innerHTML = html;
    el.classList.toggle("on", Boolean(html));
  };
  return {
    get subtitles() {
      return on;
    },
    set subtitles(wanted) {
      on = wanted;
      if (!on) subtitle.textContent = "";
      try {
        localStorage.setItem(KEY, on ? "on" : "off");
      } catch {
        // See above
      }
    },
    /** What is said right now, from the script. What stands in brackets there is for the one who speaks. */
    subtitle(text, thought = false) {
      subtitle.textContent = on ? text.replace(/\(.*?\)/g, "").trim() : "";
      subtitle.classList.toggle("thought", thought);
    },
    /** What she is to do. It shows itself when it is new, and when it is asked for again; "" for nothing. */
    task(text, again = false) {
      if (task.textContent === text && !again) return;
      task.textContent = text;
      seen = text ? STAYS : 0;
    },
    /** move or look, or null. */
    hint(name, device) {
      fill(hint, name && HINTS[name][device]);
    },
    /** at: where on the screen, in px, or null for none. word: what the key does, if that is not plain to see. */
    prompt(at, word = "", device = "keyboard") {
      const html = at ? `${USE[device]}${word && `<span>${word}</span>`}` : "";
      if (html && html !== shown) {
        prompt.innerHTML = shown = html;
        prompt.setAttribute("aria-label", word || "Look at it");
      }
      prompt.classList.toggle("on", Boolean(at));
      if (at) prompt.style.translate = `${Math.round(at.x)}px ${Math.round(at.y)}px`;
    },
    /** Has the prompt been tapped since the last time somebody asked? */
    tapped() {
      const was = tapped;
      tapped = false;
      return was;
    },
    update(dt, hidden) {
      seen -= dt;
      task.classList.toggle("on", seen > 0 && !hidden);
      for (const el of [task, hint, prompt]) el.hidden = hidden;
    },
  };
}
