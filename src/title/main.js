// The start screen: the flight above the clouds (src/sky/). When all of it is loaded, the page she will most likely want loads behind it, and only
// when that is ready the words appear. So the choice is answered by the bird itself: it dives, and there is no other loading.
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
const choices = [...title.querySelectorAll("button")].filter((b) => !(b.hidden = b.dataset.do === "continue" && !kept));
let chosen = 0;
let gone = true; // nothing to choose yet

function choose(i) {
  chosen = clamp(i, 0, choices.length - 1);
  choices.forEach((b, k) => b.classList.toggle("chosen", k === chosen));
}
choose(0);

let leave;
sky.until(new Promise((resolve) => (leave = resolve)));
function go(button) {
  if (gone) return;
  gone = true;
  title.classList.add("gone");
  title.querySelector("nav").inert = true;
  // What was kept stays until she is awake: a Start by mistake costs nothing
  if (button.dataset.do === "start" && kept) return sky.plunge("opening", `${base}${START.page}/?at=${START.chapter}`);
  sky.fall(next === START ? "opening" : "home");
  history.replaceState(null, "", `${base}${next.page}/`); // loading the page again leads to where she is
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
// The browser's back button may bring this page back as it was left: in the clouds
addEventListener("pageshow", (e) => e.persisted && location.reload());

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

beginAt(next.page, next.chapter);
sky.full.then(PAGES[next.page]).catch((error) => {
  console.error(error);
  document.getElementById("trouble").hidden = false;
});
Promise.all([sky.ready, sky.flown]).then(() => {
  title.inert = gone = false;
  requestAnimationFrame((now) => listen((last = now)));
});
