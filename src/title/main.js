// The start screen: the heroine in the temple's court, the dragon behind her and the evening over the mountains. All of it comes from the final fight.
// Start and Continue open the next page, which gives a phone all its memory back.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { address } from "../boss/address.js";
import { loadCast } from "../boss/cast.js";
import { createPlace } from "../boss/place.js";
import { createSound } from "../boss/sound.js";
import { createStock } from "../boss/stock.js";
import { createGamepad } from "../gamepad.js";
import { progress } from "../progress.js";
import "../boss/boss.css";
import "./title.css";

const $ = (id) => document.getElementById(id);
const still = new URLSearchParams(location.search).has("still"); // for tools/title/: the clock is turned by hand
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

const renderer = new THREE.WebGLRenderer({ canvas: $("view"), powerPreference: "high-performance" });
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 320);
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.42, 0.55, 0.86));
composer.addPass(new OutputPass());

let ratio = Math.min(devicePixelRatio, 2);
function resize() {
  renderer.setPixelRatio(ratio);
  renderer.setSize(innerWidth, innerHeight, false);
  composer.setPixelRatio(ratio);
  composer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();

// ---- Who stands where, and from where one looks: beside the words on a wide screen, between them on a high one
const HERO = { x: -1.62, z: 8.75, turn: Math.PI + 0.25 };
const DRAGON = { x: -1.75, z: 12.9, turn: Math.PI - 0.12 };
const VIEWS = {
  wide: { from: [-0.15, 0.95, 5], at: [0.2, 2.35, 20], fov: 40 },
  high: { from: [-1.45, 1.25, 2.6], at: [-1.75, 1.9, 20], fov: 50 },
};

// ---- Start and Continue
const title = $("title");
const buttons = [...title.querySelectorAll("button")];
const kept = progress();
buttons[0].hidden = !kept;
const open = buttons.filter((b) => !b.hidden);
let chosen = 0;
let gone = false;
let sound = null;
function choose(i, quietly = false) {
  const next = THREE.MathUtils.clamp(i, 0, open.length - 1);
  if (next !== chosen && !quietly) sound?.play("step-stone", { volume: 0.35, rate: 1.5 });
  chosen = next;
  open.forEach((b, k) => b.classList.toggle("chosen", k === chosen));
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
open.forEach((b, i) => {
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
    open[chosen].focus({ preventScroll: true });
  } else if ((e.code === "Enter" || e.code === "Space") && !buttons.includes(document.activeElement)) {
    e.preventDefault();
    go(open[chosen]);
  }
});
// The browser's back button may bring this page back as it was left: dark
addEventListener("pageshow", (e) => e.persisted && location.reload());

// ---- Loading
let done = 0;
let all = 1;
const step = (x) => {
  done++;
  $("loading").style.setProperty("--fire", `${(100 * Math.min(1, done / all)).toFixed(1)}%`);
  return x;
};
const PICTURES = ["floor-court", "floor-court-normal", "floor-snow", "floor-snow-normal", "backdrop", "sky-evening", "sky-morning", "emblem", "emblem-glow"];
const BEHIND = 3; // m: what stands nearer to the gate than that is behind the camera, and is not even fetched

async function start() {
  const json = (path) => fetch(address(path)).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${path}: ${r.status}`))));
  const [layout, times] = await Promise.all([json("temple/layout.json"), json("characters/clips.json")]);
  layout.pieces = layout.pieces.filter((p) => p.at[2] > BEHIND);
  const names = [...new Set(layout.pieces.map((p) => p.file))];
  const stock = createStock(renderer);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).register(stock.plugin);
  const load = (path) => loader.loadAsync(address(`${path}.glb`));
  all = names.length + PICTURES.length + 3 + 60;
  const pieces = { "fire-bowl": new THREE.Group(), "gate-leaf": new THREE.Group() };
  const textures = {};
  const [cast] = await Promise.all([
    // Neither of them changes here, so their second pictures stay on the server
    loadCast({ scene, loader, load: (file) => load(`characters/${file}`), texture: () => Promise.reject(new Error("not needed")), times, ready: step, who: ["hero", "dragon"] }),
    ...names.map(async (name) => step((pieces[name] = (await load(`temple/${name}`)).scene))),
    load("effects/frost-puff").then((puff) => step((pieces["frost-puff"] = puff.scene))),
    ...PICTURES.map(async (name) => {
      const t = await stock.picture(address(`temple/${name}.webp`));
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 8;
      if (!/-(normal|glow)$/.test(name)) t.colorSpace = THREE.SRGBColorSpace;
      step((textures[name] = t));
    }),
  ]);
  const coming = stock.want([], step);
  all = done + stock.missing;
  await coming;

  const place = createPlace(renderer, scene, { pieces, layout, textures });
  place.show("hall", false);
  const { hero, dragon } = cast;
  const put = ({ actor }, { x, z, turn }) => {
    actor.root.position.set(x, 0, z);
    actor.root.rotation.y = turn;
  };
  const warmth = new THREE.PointLight(0xff9a50, 6, 5, 1.6); // the ember in her: the sun stands behind her
  warmth.position.set(HERO.x + 1.1, 1.5, HERO.z - 1.5);
  scene.add(warmth);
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
  const [from, at] = [new THREE.Vector3(), new THREE.Vector3()];
  function step1(dt) {
    time += dt;
    const p = pad.read(dt);
    if (!title.inert) {
      const way = p.pressed.has("Up") ? -1 : p.pressed.has("Down") ? 1 : 0;
      const push = Math.abs(p.y) > (nudged ? 0.35 : 0.6);
      if (way) choose(chosen + way);
      else if (push && !nudged) choose(chosen + Math.sign(p.y));
      nudged = push;
      if (p.pressed.has("A") || p.pressed.has("Menu")) go(open[chosen]);
    }
    if (gone) leaving += dt;
    hero.update(dt, 0, null);
    dragon.look = gone ? null : { yaw: Math.sin(time * 0.31) * 0.16, pitch: 0.04 + Math.sin(time * 0.47) * 0.05 };
    dragon.update(dt, 0);
    // The camera breathes a little, and goes towards them at the end
    const view = VIEWS[camera.aspect < 1 ? "high" : "wide"];
    from.fromArray(view.from);
    at.fromArray(view.at);
    if (!calm) {
      from.x += Math.sin(time * 0.17) * 0.12;
      from.y += Math.sin(time * 0.23) * 0.07;
      from.lerp(at, 0.12 * THREE.MathUtils.smoothstep(leaving, 0, 2.6));
    }
    camera.position.copy(from);
    camera.lookAt(at);
    if (camera.fov !== view.fov) {
      camera.fov = view.fov;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
    place.update(dt, camera, hero.actor.root.position, null);
    sound.loop("wind", 0.3);
    sound.update();
  }
  const draw = () => composer.render();

  step1(1 / 60);
  await renderer.compileAsync(scene, camera);
  draw();
  $("loading").classList.add("done");
  setTimeout(() => $("loading").remove(), still ? 0 : 2300);
  title.inert = false;
  if (still) {
    window.title = { THREE, renderer, scene, camera, cast, place, warmth, stock, sound, VIEWS, HERO, DRAGON, put, step: step1, draw };
    return;
  }
  const clock = new THREE.Clock();
  let slow = 0;
  renderer.setAnimationLoop(() => {
    const real = clock.getDelta();
    slow = THREE.MathUtils.clamp(slow + (real > 1 / 42 ? real : -real * 0.5), 0, 2);
    if (slow === 2 && ratio > 0.8) {
      ratio = Math.max(0.75, ratio * 0.82);
      slow = 0;
      resize();
    }
    step1(Math.min(real, 1 / 20));
    draw();
  });
}

start().catch((error) => {
  console.error(error);
  $("trouble").hidden = false;
});
