// The start screen: the heroine in the temple's court, the dragon behind her and the evening over the mountains. All of it comes from the final fight.
// Start and Continue open the next page, which gives a phone all its memory back.
import { address } from "../boss/address.js";
import { loadCast } from "../boss/cast.js";
import { createPlace } from "../boss/place.js";
import { createSound } from "../boss/sound.js";
import { PointLight, Vector3 } from "../core/babylon.js";
import { clamp, colour, go as towards, rad, smoothstep } from "../core/numbers.js";
import { createStage, open } from "../core/stage.js";
import { createGamepad } from "../gamepad.js";
import { progress } from "../progress.js";
import "./title.css";

const $ = (id) => document.getElementById(id);
const still = new URLSearchParams(location.search).has("still"); // for tools/title/: the clock is turned by hand
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

const stage = createStage({ script: import.meta.url, light: { half: 11, far: 50, soft: 0.03, place: { middle: [0, 2, -2], half: 36 } } });
const { scene, camera, step } = stage;

// ---- Who stands where, and from where one looks: beside the words on a wide screen, between them on a high one
const HERO = { x: -1.62, z: 8.75, turn: Math.PI + 0.25 };
const DRAGON = { x: -1.75, z: 12.9, turn: Math.PI - 0.12 };
const VIEWS = {
  wide: { from: [-0.15, 0.95, 5], at: [0.2, 2.35, 20], fov: rad(40) },
  high: { from: [-1.45, 1.25, 2.6], at: [-1.75, 1.9, 20], fov: rad(50) },
};

// ---- Start and Continue
const title = $("title");
const buttons = [...title.querySelectorAll("button")];
const kept = progress();
buttons[0].hidden = !kept;
const choices = buttons.filter((b) => !b.hidden);
let chosen = 0;
let gone = false;
let sound = null;
function choose(i, quietly = false) {
  const next = clamp(i, 0, choices.length - 1);
  if (next !== chosen && !quietly) sound?.play("step-stone", { volume: 0.35, rate: 1.5 });
  chosen = next;
  choices.forEach((b, k) => b.classList.toggle("chosen", k === chosen));
}
choose(0, true);
let onGo = null; // the dragon answers
function go(button) {
  if (gone) return;
  gone = true;
  // What was kept stays until she is awake: a Start by mistake costs nothing
  const next = button.dataset.do === "continue" ? `${kept.page}/` : "town/?at=wake";
  title.inert = true;
  title.classList.add("gone");
  onGo?.();
  setTimeout(() => (location.href = import.meta.env.BASE_URL + next), 1900);
}
choices.forEach((b, i) => {
  b.addEventListener("pointerenter", () => choose(i));
  b.addEventListener("focus", () => choose(i));
  b.addEventListener("click", () => go(b));
});
addEventListener("keydown", (e) => {
  if (title.inert || e.metaKey || e.ctrlKey || e.altKey) return;
  const way = { ArrowUp: -1, KeyW: -1, ArrowDown: 1, KeyS: 1 }[e.code];
  if (way) {
    e.preventDefault();
    choose(chosen + way);
    choices[chosen].focus({ preventScroll: true });
  } else if ((e.code === "Enter" || e.code === "Space") && !buttons.includes(document.activeElement)) {
    e.preventDefault();
    go(choices[chosen]);
  }
});
// The browser's back button may bring this page back as it was left: dark
addEventListener("pageshow", (e) => e.persisted && location.reload());

// ---- Loading
const PICTURES = ["floor-court", "floor-court-normal", "floor-snow", "floor-snow-normal", "backdrop", "sky-evening", "sky-morning", "emblem", "emblem-glow"];
const BEHIND = 3; // m: what stands nearer to the gate than that is behind the camera, and is not even fetched

async function start() {
  const [layout, times] = await Promise.all([stage.json("temple/layout.json"), stage.json("characters/clips.json")]);
  layout.pieces = layout.pieces.filter((p) => p.at[2] > BEHIND);
  const names = [...new Set(layout.pieces.map((p) => p.file))];
  const load = (path) => stage.load(address(`${path}.glb`));
  stage.expect(names.length + PICTURES.length + 3 + 60);
  const pieces = {};
  const textures = {};
  const [cast] = await Promise.all([
    // Neither of them changes here, so their second pictures stay on the server
    loadCast({ stage, load: (file) => load(`characters/${file}`), texture: () => Promise.reject(new Error("not needed")), times, ready: step, who: ["hero", "dragon"] }),
    ...names.map(async (name) => step((pieces[name] = await load(`temple/${name}`)))),
    load("effects/frost-puff").then((puff) => step((pieces["frost-puff"] = puff))),
    ...PICTURES.map(async (name) => step((textures[name] = await stage.surface(address(`temple/${name}.webp`))))),
  ]);
  await stage.unpack([]);

  const place = createPlace(stage, { pieces, layout, textures });
  place.show("hall", false);
  const { hero, dragon } = cast;
  const put = ({ actor }, { x, z, turn }) => {
    actor.root.position.set(x, 0, z);
    actor.root.rotation.y = turn;
  };
  const warmth = new PointLight("warmth", new Vector3(HERO.x + 1.1, 1.5, HERO.z - 1.5), scene); // the ember in her: the sun stands behind her
  warmth.diffuse = warmth.specular = colour(0xff9a50);
  Object.assign(warmth, { intensity: 6, range: 5 });
  put(hero, HERO);
  put(dragon, DRAGON);

  sound = createSound(camera);
  sound.start(["wind", "dragon-roar", "step-stone"]).then(() => (sound.music = "music-court"));
  const pad = createGamepad();
  let time = 0;
  let leaving = 0; // s since the choice
  let nudged = false;
  onGo = () => {
    dragon.actor.play("roar", { fade: 0.25 });
    sound.ctx.resume().then(() => sound.play("dragon-roar", { volume: 0.8 })).catch(() => {}); // this may be the very first click
    sound.music = null;
  };
  const [from, at] = [new Vector3(), new Vector3()];
  function step1(dt) {
    time += dt;
    const p = pad.read(dt);
    if (!title.inert) {
      const way = p.pressed.has("Up") ? -1 : p.pressed.has("Down") ? 1 : 0;
      const push = Math.abs(p.y) > (nudged ? 0.35 : 0.6);
      if (way) choose(chosen + way);
      else if (push && !nudged) choose(chosen + Math.sign(p.y));
      nudged = push;
      if (p.pressed.has("A") || p.pressed.has("Menu")) go(choices[chosen]);
    }
    if (gone) leaving += dt;
    hero.update(dt, 0, null);
    dragon.look = gone ? null : { yaw: Math.sin(time * 0.31) * 0.16, pitch: 0.04 + Math.sin(time * 0.47) * 0.05 };
    dragon.update(dt, 0);
    // The camera breathes a little, and goes towards them at the end
    const view = VIEWS[innerWidth < innerHeight ? "high" : "wide"];
    from.set(...view.from);
    at.set(...view.at);
    if (!calm) {
      from.x += Math.sin(time * 0.17) * 0.12;
      from.y += Math.sin(time * 0.23) * 0.07;
      towards(from, at, 0.12 * smoothstep(leaving, 0, 2.6));
    }
    camera.position.copyFrom(from);
    camera.setTarget(at);
    camera.fov = view.fov;
    place.update(dt, camera, hero.actor.root.position, null);
    sound.loop("wind", 0.3);
    sound.update();
  }
  const draw = () => scene.render();

  await stage.warm(() => step1(1 / 60), draw);
  draw();
  stage.show(still);
  title.inert = false;
  if (still) window.title = { canvas: stage.canvas, engine: stage.engine, scene, camera, cast, place, warmth, stock: stage.stock, sound, VIEWS, HERO, DRAGON, put, step: step1, draw };
  else stage.run(step1, draw);
}

open(start);
