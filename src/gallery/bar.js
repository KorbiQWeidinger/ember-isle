// The bar with buttons at the top of a page, and the keys they show for what one plays with.
import { ARROW, GRID, key } from "../keys.js";

const KEYS = {
  back: { keyboard: "Esc", pad: "B", touch: GRID },
  previous: { keyboard: "Q", pad: "LB", touch: ARROW.left },
  next: { keyboard: "E", pad: "RB", touch: ARROW.right },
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
