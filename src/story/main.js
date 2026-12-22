// The guide at /story and /story/<chapter>: a book on a lectern of ice, in the frozen clearing of chapter one.
// The view flies up the path to it, the book opens, and its pages can be turned.
import * as THREE from "three";
import "../shadowEdge.js";
import { createAudio } from "../audio.js";
import { ember } from "../crystal.js";
import { createGamepad } from "../gamepad.js";
import { SHRINE } from "../layout.js";
import "../loading.css";
import { createLoading, placeCrystal } from "../loading.js";
import { ARROW, key } from "../keys.js";
import { createMusic } from "../music.js";
import { placeLeft } from "../place.js";
import { loadProps, PROPS } from "../props.js";
import { ITEMS, loadScenery } from "../scenery.js";
import { createSky } from "../sky.js";
import { createTerrain } from "../terrain.js";
import { blow } from "../trees.js";
import { createAir, winter } from "../winter.js";
import { BOARD, createBook, PAGE } from "./book.js";
import { createBinding } from "./cover.js";
import { createLectern } from "./lectern.js";
import { createPages, PAGES, sectionOf, SECTIONS, wordsOf } from "./pages.js";
import { createSounds } from "./sounds.js";

const { clamp, lerp, smoothstep, smootherstep } = THREE.MathUtils;
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

const HERE = new THREE.Vector3(SHRINE.x + 0.15, 0, SHRINE.z + 5.6); // the lectern, on the path into the clearing
const APPROACH = calm ? 0.01 : 7.5; // s
const OPENS_AT = calm ? 0 : 6.1; // s into the approach
const OPENING = calm ? 0.01 : 1.9;
const FOV = 36;
const ZOOM = 2.1;

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;
document.body.prepend(renderer.domElement);
const canvas = renderer.domElement;

const loading = createLoading(placeCrystal(document.body));

// --- addresses -----------------------------------------------------------------------

const spreadOf = (page) => Math.floor(page / 2);

/** The section an address names: /story is the first one, /story/2 chapter two. */
function sectionAt(path) {
  const nr = Number(path.match(/\/story\/(\d+)/)?.[1] ?? 0);
  return SECTIONS.find((s) => s.first !== null && s.chapter === nr) ?? SECTIONS[0];
}
const addressOf = (section) => (section?.chapter ? `/story/${section.chapter}` : "/story");

// --- the world -----------------------------------------------------------------------

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 200);
const lightWorld = createSky(scene);
const moveAir = createAir(scene);
winter.frost = 78; // it lies everywhere
ember.power = 1;

const pages = await createPages(renderer, { width: Math.min(1536, renderer.capabilities.maxTextureSize) });
const start = sectionAt(location.pathname);
const startSpread = spreadOf(start.first);
await loading.fetch(["./world.glb", "./trees.glb", "./plants.glb", "./props/lantern.glb", "./props/crystal.glb", "./props/guide.glb"]);
const props = loadProps(scene, [], PROPS.filter((p) => !p.url.includes("cottage")));
const [terrain, scenery] = await Promise.all([
  createTerrain(scene, ITEMS),
  loadScenery(scene),
  props.ready,
  pages.ready([1, startSpread * 2, startSpread * 2 + 1].filter((n) => n > 0)),
]);
loading.step(0.5);

const lectern = await createLectern();
lectern.root.position.copy(HERE);
scene.add(lectern.root);

const audio = createAudio();
const music = createMusic(audio);
music.play("story");
const sounds = createSounds(audio);

const book = createBook({ pages, count: PAGES.length, art: await createBinding(), onLift: () => sounds.page() });
const desk = new THREE.Group(); // lies on the lectern; the book moves in it while it opens
desk.position.copy(lectern.rest.position);
desk.rotation.x = lectern.rest.tilt;
desk.translateY(BOARD.thick + BOARD.relief);
desk.add(book.root);
lectern.root.add(desk);
lectern.root.updateMatrixWorld(true);

// The crystal behind the lectern lights the top of the book; a little cold light keeps the ice alive from below.
const glow = new THREE.PointLight(0x6fc4ff, 0.7, 3.2, 2);
glow.position.set(HERE.x, 0.3, HERE.z + 0.95);
scene.add(glow);

// --- where the view goes ----------------------------------------------------------------

const across = new THREE.Vector3(1, 0, 0);
const up = new THREE.Vector3(0, 1, 0).applyQuaternion(desk.quaternion); // out of the pages
const down = new THREE.Vector3(0, 0, 1).applyQuaternion(desk.quaternion); // to the lower edge of the pages
const middle = desk.getWorldPosition(new THREE.Vector3()).addScaledVector(up, 0.05);

const PATH = new THREE.CatmullRomCurve3([
  new THREE.Vector3(-0.9, 1.75, -11.5),
  new THREE.Vector3(-1.25, 1.7, -17.5),
  new THREE.Vector3(-1.9, 1.5, -25),
  new THREE.Vector3(HERE.x + 0.75, 1.42, HERE.z + 4.6),
  new THREE.Vector3(HERE.x + 0.12, 1.62, HERE.z + 1.75),
]);

const reading = { x: 0, z: 0, zoom: 1 }; // the point on the open book in the middle of the view, and how close
const seen = { x: 0, z: 0, zoom: 1, d: 1 };
let side = -1; // on narrow screens one page fills the view: -1 left, 1 right
let single = false;
const lean = new THREE.Vector2(); // the view gives way a little to the pointer
const leanTo = new THREE.Vector2();

/** How far the eye must be to see the page or the spread. */
function readingDistance() {
  const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const w = (single ? PAGE.w * 1.07 : PAGE.w * 2.34) / 2;
  const h = (PAGE.h * 1.16) / 2;
  return Math.max(w / (tan * camera.aspect), h / tan);
}

function resize() {
  camera.aspect = innerWidth / innerHeight;
  single = camera.aspect < 0.95;
  camera.fov = FOV;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
}
addEventListener("resize", resize);
resize();

let approach = 0; // s
let opened = 0; // s since the book began to open
let begun = false;
let haste = 1;

const eye = new THREE.Vector3();
const aim = new THREE.Vector3();
const pathEye = new THREE.Vector3();
const pathAim = new THREE.Vector3();

function limits() {
  // Zoomed in, the view may wander over the pages but not off them.
  const free = 1 - 1 / reading.zoom;
  const w = single ? PAGE.w * 0.55 : PAGE.w * 1.05;
  reading.x = clamp(reading.x, -w * free, w * free);
  reading.z = clamp(reading.z, -PAGE.h * 0.55 * free, PAGE.h * 0.55 * free);
}

function moveCamera(dt) {
  const t = clamp(approach / APPROACH, 0, 1);
  // Along the path at an even walk that settles in front of the book ...
  const way = 1 - (1 - t) ** 2.1;
  PATH.getPointAt(clamp(way, 0, 1), pathEye);
  pathAim.set(lerp(-1.6, middle.x, smoothstep(t, 0, 0.55)), lerp(1.9, middle.y, smoothstep(t, 0.05, 0.75)), middle.z);
  if (!calm) pathEye.y += Math.sin(approach * 5.2) * 0.012 * (1 - t);

  // ... and then over it.
  limits();
  const k = 1 - Math.exp(-dt * 7);
  const centre = book.middle;
  seen.x += (reading.x + centre + (single && book.open > 0.5 ? (side * PAGE.w) / 2 : 0) - seen.x) * k;
  seen.z += (reading.z - seen.z) * k;
  seen.zoom += (reading.zoom - seen.zoom) * k;
  lean.lerp(leanTo, 1 - Math.exp(-dt * 3));
  const d = readingDistance() / seen.zoom;
  seen.d = d;
  aim.copy(middle).addScaledVector(across, seen.x).addScaledVector(down, seen.z);
  const slant = 0.2 / seen.zoom;
  eye.copy(aim).addScaledVector(up, d * Math.cos(slant)).addScaledVector(down, d * Math.sin(slant));
  eye.addScaledVector(across, lean.x * 0.035 * d).addScaledVector(down, lean.y * 0.03 * d);

  const over = smootherstep(t, 0.62, 1);
  camera.position.lerpVectors(pathEye, eye, over);
  pathAim.lerp(aim, over);
  camera.lookAt(pathAim);
}

// --- turning pages -----------------------------------------------------------------------

const words = document.getElementById("words");

function arrive(push = true) {
  // The address follows the pages; the contents in front belong to /story.
  const section = sectionOf(book.spread * 2) ?? SECTIONS[0];
  const address = addressOf(section);
  document.title = `${section.chapter ? `${section.title} · ` : ""}The guide to Ember Isle`;
  if (push && sectionAt(location.pathname) !== section) history.pushState(null, "", address);
  words.textContent = [book.spread * 2, book.spread * 2 + 1].filter((n) => !PAGES[n].blank).map(wordsOf).join(" ");
}

function goTo(spread, { which = -1, push = true } = {}) {
  side = which;
  reading.x = reading.z = 0;
  book.turnTo(spread);
  arrive(push);
}

/** One step on or back: a page on narrow screens, a spread on wide ones. */
function step(direction) {
  if (book.open < 1) return hurryUp();
  const next = book.spread + direction;
  if (single && side !== direction && !(book.spread === 0 && direction < 0)) {
    side = direction;
    reading.x = reading.z = 0;
    return;
  }
  if (next < 0 || next >= book.spreads) return;
  goTo(next, { which: next === 0 ? 1 : -direction });
}

function jump(direction) {
  const starts = [0, ...SECTIONS.filter((s) => s.first !== null).map((s) => spreadOf(s.first))];
  const to = direction > 0 ? starts.find((s) => s > book.spread) : starts.findLast((s) => s < book.spread);
  if (to !== undefined) goTo(to, { which: to === 0 ? 1 : -1 });
}

function hurryUp() {
  haste = 3.5;
}

function zoom(to, x = null, z = null) {
  reading.zoom = clamp(to, 1, ZOOM);
  if (x !== null) [reading.x, reading.z] = [x, z];
  limits();
}

addEventListener("popstate", () => {
  const section = sectionAt(location.pathname);
  goTo(spreadOf(section.first), { push: false });
});

// --- the way back to the game ---------------------------------------------------------------

const back = document.getElementById("back");
const BACK_KEY = { keyboard: "Esc", pad: "B", touch: ARROW.left };
let device = null;

function playedWith(name) {
  if (name === device) return;
  device = back.dataset.device = name;
  back.innerHTML = `${key(BACK_KEY[name])}<span>Back to the game</span>`;
}
playedWith(matchMedia("(pointer: coarse)").matches ? "touch" : "keyboard");
addEventListener("pointerdown", (e) => playedWith(e.pointerType === "mouse" ? "keyboard" : "touch"), true);

/** One step out: from a page seen close up to the whole book, and from there to the game. */
function leave() {
  if (reading.zoom > 1) zoom(1);
  else location.href = placeLeft();
}
back.addEventListener("click", () => (location.href = placeLeft()));

// --- pointer, touch, keyboard, controller ----------------------------------------------------

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const plane = new THREE.Plane();
const point = new THREE.Vector3();

/** Where a point of the screen lies on the open book, in metres from its middle. */
function onBook(e) {
  pointer.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
  raycaster.setFromCamera(pointer, camera);
  plane.setFromNormalAndCoplanarPoint(up, middle);
  if (!raycaster.ray.intersectPlane(plane, point)) return { x: 0, z: 0 };
  point.sub(middle);
  return { x: point.dot(across), z: point.dot(down) };
}

const fingers = new Map();
let press = null; // { x, y, t, at, mode: "undecided" | "turn" | "pan" | "pinch" }
let lastTap = { t: -1e9, x: 0, y: 0 };

canvas.addEventListener("pointerdown", (e) => {
  if (e.button) return;
  canvas.setPointerCapture(e.pointerId);
  fingers.set(e.pointerId, e);
  if (fingers.size === 2) {
    if (press?.mode === "turn") book.drop();
    const [a, b] = [...fingers.values()];
    press = { mode: "pinch", span: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), zoom: reading.zoom };
    return;
  }
  press = { x: e.clientX, y: e.clientY, t: e.timeStamp, at: onBook(e), mode: "undecided", from: { ...reading }, vx: 0, lastX: e.clientX, lastT: e.timeStamp };
});

canvas.addEventListener("pointermove", (e) => {
  if (e.pointerType === "mouse") leanTo.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
  if (!fingers.has(e.pointerId)) {
    if (e.pointerType === "mouse") canvas.style.cursor = book.open < 1 ? "default" : reading.zoom > 1.01 ? "grab" : "pointer";
    return;
  }
  fingers.set(e.pointerId, e);
  if (!press || book.open < 1) return;
  if (press.mode === "pinch") {
    if (fingers.size < 2) return;
    const [a, b] = [...fingers.values()];
    zoom(press.zoom * (Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / press.span));
    return;
  }
  const dx = e.clientX - press.x;
  if (press.mode === "undecided" && Math.hypot(dx, e.clientY - press.y) > 9) {
    if (reading.zoom > 1.01) press.mode = "pan";
    else {
      // Pulling to the left lifts the right page, and the other way round.
      press.direction = dx < 0 ? 1 : -1;
      const pans = single && side !== press.direction && !(book.spread === 0 && press.direction < 0);
      press.mode = !pans && book.grab(press.direction) ? "turn" : "swipe";
    }
  }
  if (e.timeStamp > press.lastT) press.vx = (e.clientX - press.lastX) / (e.timeStamp - press.lastT);
  press.lastX = e.clientX;
  press.lastT = e.timeStamp;
  if (press.mode === "turn") {
    // The outer edge of the page stays under the finger.
    const whole = innerWidth * (single ? 0.9 : 0.62);
    const share = clamp(Math.abs(dx) / whole, 0, 1) * (Math.sign(dx) === -press.direction ? 1 : 0);
    book.hold(press.direction > 0 ? share : 1 - share);
  } else if (press.mode === "pan") {
    const scale = (2 * seen.d * Math.tan(THREE.MathUtils.degToRad(FOV / 2))) / innerHeight;
    reading.x = press.from.x - dx * scale;
    reading.z = press.from.z - (e.clientY - press.y) * scale;
  }
});

function release(e) {
  if (!fingers.delete(e.pointerId) || !press) return;
  const p = press;
  if (p.mode === "pinch") {
    if (!fingers.size) press = null;
    return;
  }
  press = null;
  if (p.mode === "turn") {
    const before = book.spread;
    const flick = Math.abs(p.vx) > 0.35 ? Math.sign(p.vx) : 0;
    book.drop(flick);
    if (book.spread !== before) {
      side = book.spread === 0 ? 1 : -p.direction;
      reading.x = reading.z = 0;
      arrive();
    }
  } else if (p.mode === "swipe" && Math.abs(e.clientX - p.x) > 30) step(p.direction);
  else if (p.mode === "undecided" && e.type === "pointerup") tap(e);
}
canvas.addEventListener("pointerup", release);
canvas.addEventListener("pointercancel", release);

function tap(e) {
  if (book.open < 1) return hurryUp();
  const twice = e.timeStamp - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30;
  lastTap = { t: e.timeStamp, x: e.clientX, y: e.clientY };
  const at = onBook(e);
  if (reading.zoom > 1.01) {
    if (twice) zoom(1);
    return;
  }
  const hit = book.pick(raycaster);
  const link = hit && pages.link(hit.page, hit.x, hit.y);
  if (link !== null && link !== undefined && link !== false) return goTo(spreadOf(link));
  // Near the outer edges a tap turns the page; in the middle of a page two taps bring it closer.
  const reach = single ? (e.clientX / innerWidth) * 2 - 1 : at.x / PAGE.w;
  if (Math.abs(reach) > 0.62) step(Math.sign(reach));
  else if (twice) zoom(ZOOM, single ? at.x - (side * PAGE.w) / 2 : at.x, at.z);
}

canvas.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    if (book.open < 1) return;
    const at = onBook(e);
    const before = reading.zoom;
    zoom(before * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0022)));
    // The spot under the pointer stays where it is.
    const share = 1 - before / reading.zoom;
    const off = single ? (side * PAGE.w) / 2 : 0;
    reading.x += (at.x - off - reading.x) * share;
    reading.z += (at.z - reading.z) * share;
  },
  { passive: false },
);

addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const act = {
    ArrowRight: () => step(1), ArrowLeft: () => step(-1), PageDown: () => step(1), PageUp: () => step(-1), " ": () => step(e.shiftKey ? -1 : 1),
    d: () => step(1), a: () => step(-1), ArrowDown: () => jump(1), ArrowUp: () => jump(-1), Home: () => goTo(0, { which: 1 }),
    End: () => goTo(book.spreads - 1), Enter: () => zoom(reading.zoom > 1 ? 1 : ZOOM), Escape: leave,
  }[e.key.length === 1 ? e.key.toLowerCase() : e.key];
  if (!act || (e.target === back && (e.key === "Enter" || e.key === " "))) return;
  playedWith("keyboard");
  e.preventDefault();
  act();
});

const gamepad = createGamepad();
let stick = 0;

function readPad(dt) {
  const pad = gamepad.read(dt);
  if (!pad.used) return void (stick = 0);
  const p = pad.pressed;
  playedWith("pad");
  if (p.size) audio.wake();
  if (p.has("A") || p.has("RB") || p.has("RT") || p.has("Right")) step(1);
  if (p.has("LB") || p.has("LT") || p.has("Left")) step(-1);
  if (p.has("B") || p.has("Menu")) leave();
  if (p.has("Down")) jump(1);
  if (p.has("Up")) jump(-1);
  if (p.has("Y") || p.has("RS")) zoom(reading.zoom > 1 ? 1 : ZOOM);
  if (reading.zoom > 1) {
    reading.x += pad.x * dt * 0.5;
    reading.z += pad.y * dt * 0.5;
  } else {
    const to = Math.abs(pad.x) > 0.6 ? Math.sign(pad.x) : Math.abs(pad.x) < 0.3 ? 0 : stick;
    if (to && to !== stick) step(to);
    stick = to;
  }
}

// --- the loop ----------------------------------------------------------------------------

const clock = new THREE.Clock();

function frame() {
  const dt = clamp(clock.getDelta(), 1 / 240, 1 / 20);
  const time = clock.elapsedTime;
  readPad(dt);
  music.update();

  approach += dt * haste;
  if (approach >= OPENS_AT) {
    if (!begun) sounds.open();
    begun = true;
    opened += dt * haste;
    book.open = smootherstep(opened / OPENING, 0, 1);
    if (book.open === 1 && haste !== 0) {
      if (book.spread === 0 && startSpread && !arrived) goTo(startSpread, { push: false });
      arrived = true;
      haste = 1;
    }
  }
  book.root.position.x = -book.middle;
  book.light = smoothstep(approach / APPROACH, 0.5, 0.95);
  book.update(dt, time);
  moveCamera(dt);

  props.update(dt, time);
  lightWorld(camera, HERE, 1);
  moveAir(dt, time, camera, 1);
  terrain.update(time, camera);
  blow(time);
  scenery.update(camera, HERE);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
let arrived = false;

if (startSpread === 0) arrive(false);
await renderer.compileAsync(scene, camera);
clock.getDelta();
frame();
loading.finish();
