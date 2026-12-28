// The start screen: the flight above the clouds (src/sky/). When all of it is loaded, the page she will most likely want loads behind it, and only
// when that is ready the words appear. So the choice is answered by the bird itself: it dives, and there is no other loading.
// Whoever is in the final fight may want either of two pages. A phone has no room for both, so there the choice comes first, and the bird flies on while it loads.
import { clamp } from "../core/numbers.js";
import { createGamepad } from "../gamepad.js";
import { choose as beginAt, progress } from "../progress.js";
import { sky } from "../sky/sky.js";
import "../boss/boss.css";
import "./title.css";

const base = import.meta.env.BASE_URL;
const PAGES = { town: () => import("../town/main.js"), fight: () => import("../boss/main.js") };
const START = { page: "town", chapter: "dawn" };

const title = document.getElementById("title");
const kept = progress();
const next = kept ?? START; // what loads behind the words
const early = next.page === START.page; // both words lead to the same page, so it can load before the choice
const choices = [...title.querySelectorAll("button")].filter((b) => !(b.hidden = b.dataset.do === "continue" && !kept));
let chosen = 0;
let gone = true; // nothing to choose yet

function choose(i) {
  chosen = clamp(i, 0, choices.length - 1);
  choices.forEach((b, k) => b.classList.toggle("chosen", k === chosen));
  carve();
}
/** The words stand in the picture, where the buttons are. */
function carve() {
  if (gone) return;
  const { clientWidth: w, clientHeight: h } = document.documentElement;
  sky.words(choices.map((b, k) => {
    const { left, right, top, bottom } = b.firstElementChild.getBoundingClientRect();
    return { text: b.textContent.toUpperCase(), x: (left + right) / w - 1, y: 1 - (top + bottom) / h, high: (bottom - top) / h, chosen: k === chosen };
  }));
}
new ResizeObserver(carve).observe(title);
choose(0);

let leave;
sky.until(new Promise((resolve) => (leave = resolve)));
function go(button) {
  if (gone) return;
  gone = true;
  title.classList.add("gone");
  title.querySelector("nav").inert = true;
  // What was kept stays until she is awake: a Start by mistake costs nothing
  const to = button.dataset.do === "start" ? START : next;
  const anew = to === START && kept ? `?at=${START.chapter}` : "";
  beginAt(to.page, to.chapter);
  if (early) sky.fall(to === START ? "opening" : "home");
  else {
    sky.unname();
    load(to.page);
  }
  history.replaceState(null, "", `${base}${to.page}/${anew}`); // loading the page again leads to where she is
  setTimeout(() => title.remove(), 1500);
  document.getElementById("view").focus({ preventScroll: true });
  leave();
}

choices.forEach((b, i) => {
  b.addEventListener("pointerenter", () => choose(i));
  b.addEventListener("focus", () => choose(i));
  b.addEventListener("click", () => go(b));
});
addEventListener("keydown", (e) => {
  if (gone || e.metaKey || e.ctrlKey || e.altKey) return;
  const way = { ArrowUp: -1, KeyW: -1, ArrowLeft: -1, KeyA: -1, ArrowDown: 1, KeyS: 1, ArrowRight: 1, KeyD: 1 }[e.code];
  if (way) {
    e.preventDefault();
    choose(chosen + way);
    choices[chosen].focus({ preventScroll: true });
  } else if ((e.code === "Enter" || e.code === "Space") && !choices.includes(document.activeElement)) {
    e.preventDefault();
    go(choices[chosen]);
  }
});
const pad = createGamepad();
let last = 0;
let nudged = false;
function listen(now) {
  if (gone) return;
  const p = pad.read((now - last) / 1000);
  last = now;
  const stick = Math.abs(p.x) > Math.abs(p.y) ? p.x : p.y;
  const push = Math.abs(stick) > (nudged ? 0.35 : 0.6);
  const back = p.pressed.has("Up") || p.pressed.has("Left");
  if (back || p.pressed.has("Down") || p.pressed.has("Right")) choose(chosen + (back ? -1 : 1));
  else if (push && !nudged) choose(chosen + Math.sign(stick));
  nudged = push;
  if (p.pressed.has("A") || p.pressed.has("Menu")) go(choices[chosen]);
  requestAnimationFrame(listen);
}

function load(page) {
  PAGES[page]().catch((error) => {
    console.error(error);
    document.getElementById("trouble").hidden = false;
  });
}
if (early) {
  // With a saved game in the town both ways lead there. It is loaded once and can begin with either
  beginAt(next.page, next.chapter, kept ? START.chapter : null);
  sky.full.then(() => load(next.page));
}
Promise.all([early ? sky.ready : sky.full, sky.flown]).then(() => {
  title.inert = gone = false;
  carve();
  requestAnimationFrame((now) => listen((last = now)));
});
