// The bar with buttons at the top of a page, and the keys they show for what one plays with.
import { key } from "../controls-screen.js";

const svg = (d) => `<svg viewBox="-8 -8 16 16" aria-hidden="true"><path d="${d}"/></svg>`;
const ICONS = { back: svg("M-6 -6h4.6v4.6h-4.6zM1.4 -6h4.6v4.6h-4.6zM-6 1.4h4.6v4.6h-4.6zM1.4 1.4h4.6v4.6h-4.6z"), previous: svg("M2.5 -5.5L-3 0L2.5 5.5"), next: svg("M-2.5 -5.5L3 0L-2.5 5.5") };
const KEYS = {
  back: { keyboard: "Esc", pad: "B", touch: ICONS.back },
  previous: { keyboard: "Q", pad: "LB", touch: ICONS.previous },
  next: { keyboard: "E", pad: "RB", touch: ICONS.next },
};

/** buttons: { back: { label, act }, previous, next }. Adds the bar to `parent`; device(name) sets the keys. */
export function createBar(parent, buttons) {
  const nav = document.createElement("nav");
  nav.className = "bar";
  const title = document.createElement("h1");
  const caps = {};
  for (const [name, { label, act }] of Object.entries(buttons)) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = name;
    const text = `<span>${label}</span>`;
    button.innerHTML = name === "next" ? text + key("") : key("") + text;
    button.setAttribute("aria-label", label);
    caps[name] = button.querySelector(".key");
    button.addEventListener("click", () => {
      button.blur(); // or Space would press it again instead of jumping
      act();
    });
    nav.append(button);
    if (name === "back") nav.append(title);
  }
  parent.append(nav);
  let shown = null;
  return {
    title,
    device(name) {
      if (name === shown) return;
      shown = nav.dataset.device = name;
      for (const cap in caps) caps[cap].innerHTML = KEYS[cap][name];
    },
  };
}
