// The final boss fight, the site's start page. What happens is in story.js, how it is meant is in docs/final-boss.md.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { createCamera } from "./camera.js";
import { loadCast } from "./cast.js";
import { createDragon } from "./dragon.js";
import { PIECES } from "./pieces.js";
import { createEffects, FIRE } from "./effects.js";
import { createHazards } from "./foe.js";
import { createGolem } from "./golem.js";
import { createInput } from "./input.js";
import { createPlace } from "./place.js";
import { createPlayer } from "./player.js";
import { createRival } from "./rival.js";
import { createSound } from "./sound.js";
import { createStory } from "./story.js";
import "./boss.css";
import { address } from "./address.js";

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);

// A browser may keep an old page for ten minutes. If the site has a newer one, take that before anything big is loaded.
if (import.meta.env.PROD) {
  const mine = new URL(import.meta.url).pathname.split("/").pop();
  fetch(location.href, { cache: "no-cache" })
    .then((r) => (r.ok ? r.text() : mine))
    .then((page) => {
      const newer = !page.includes(mine) && sessionStorage.getItem("left") !== mine;
      sessionStorage.setItem("left", newer ? mine : "");
      if (newer) location.reload();
    })
    .catch(() => {});
}

const renderer = new THREE.WebGLRenderer({ canvas: $("view"), powerPreference: "high-performance" });
renderer.toneMapping = THREE.NeutralToneMapping; // keeps the painted colours as they are and only bends the brightest
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 320);

const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.42, 0.55, 0.86);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// Fewer pixels when the machine cannot keep up
let ratio = Math.min(devicePixelRatio, 2);
function resize() {
  renderer.setPixelRatio(ratio);
  renderer.setSize(innerWidth, innerHeight, false);
  composer.setPixelRatio(ratio);
  composer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.fov = camera.aspect < 1 ? 58 : 46;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();

// ---- Loading: an ember that fills with light
let done = 0;
let all = 1;
const progress = () => $("ember").style.setProperty("--lit", Math.min(1, done / all).toFixed(3));
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const load = (path) => loader.loadAsync(address(`${path}.glb`));
const texture = (path) => new THREE.TextureLoader().loadAsync(address(path));
const json = (path) => fetch(address(path)).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${path}: ${r.status}`))));

async function start() {
  const [layout, times] = await Promise.all([json("temple/layout.json"), json("characters/clips.json")]);
  const names = [...new Set([...layout.pieces.map((p) => p.file), "gate-leaf", "fire-bowl", "icicle", "spike"])];
  const pictures = layout.textures ?? ["floor-court", "floor-court-normal", "floor-hall", "floor-hall-normal", "backdrop", "emblem", "emblem-glow"];
  all = names.length + PIECES.length + pictures.length + 5;
  const step = (x) => (done++, progress(), x);
  const sound = createSound(camera);
  const pieces = {};
  const textures = {};
  const [cast] = await Promise.all([
    loadCast({ scene, loader, load: (file) => load(`characters/${file}`), texture: async (path) => {
      const t = await texture(path);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    }, times, ready: step }),
    ...names.map(async (name) => {
      // The room can do without a piece of decoration, the fight cannot do without its ice.
      const piece = await load(`temple/${name}`).catch((error) => (console.warn(`No ${name}:`, error.message), null));
      step(piece && (pieces[name] = piece.scene));
    }),
    ...PIECES.map(async (name) => {
      const piece = await load(`effects/${name}`).catch((error) => (console.warn(`No ${name}:`, error.message), null));
      step(piece && (pieces[name] = piece.scene));
    }),
    ...pictures.map(async (name) => {
      const t = await texture(`temple/${name}.webp`);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 8;
      if (!/-(normal|glow)$/.test(name)) t.colorSpace = THREE.SRGBColorSpace;
      step((textures[name] = t));
    }),
  ]);
  sound.start(); // comes when it comes

  const place = createPlace(renderer, scene, { pieces, layout, textures });
  const fx = createEffects(scene, pieces);
  const input = createInput(renderer.domElement);
  const cam = createCamera(camera, place);
  const { rumble } = input;
  const player = createPlayer({ ...cast, place, fx, sound, rumble });
  const shake = (power, at) => cam.shake(power, at);
  const hazards = createHazards({ player, fx, sound, shake });
  const veil = {
    dark: 1,
    shown: -1,
  };
  const game = { player, cam, place, fx, sound, hazards, shake, rumble, veil };
  const foes = { golem: createGolem(game, cast.golem, {}), rival: createRival(game, cast.rival, {}), dragon: createDragon(game, cast.dragon, { onDown() {} }) };
  const story = createStory(game, foes);
  let standstill = 0; // s of near standstill at the moment of a hit
  let paused = false;

  function onLand(blow) {
    const foe = story.foe;
    if (!foe?.inReach(player.pos, player.heading, blow.reach)) return;
    const [near] = foe.solid().sort((a, b) => Math.hypot(a.x - player.pos.x, a.z - player.pos.z) - Math.hypot(b.x - player.pos.x, b.z - player.pos.z));
    const dx = player.pos.x - near.x;
    const dz = player.pos.z - near.z;
    const d = Math.hypot(dx, dz) || 1;
    const at = new THREE.Vector3(near.x + (dx / d) * near.r * 0.8, player.pos.y + (player.form === "hero" ? 0.95 : 0.6), near.z + (dz / d) * near.r * 0.8);
    const through = foe.hurt(blow.damage, at);
    fx.scorch(at, { x: dx / d, z: dz / d }, through ? 0.7 + 0.3 * (blow.damage > 1) : 0.15);
    fx.flash(at, FIRE, through ? 8 : 3);
    sound.play(through ? "sword-hit-full" : "sword-hit", { at });
    standstill = through ? 0.07 + 0.03 * (blow.damage > 1) : 0.03;
    shake(through ? 0.42 : 0.16);
    rumble(through ? 0.7 : 0.3, through ? 130 : 70);
  }

  function pause(on) {
    paused = on;
    $("pause").hidden = !on;
    sound.hush(on);
    if (on) document.exitPointerLock?.();
  }
  $("pause").addEventListener("click", () => pause(false));
  document.addEventListener("visibilitychange", () => document.hidden && !params.has("inspect") && pause(true));

  /** One moment of the world. */
  function step1(real) {
    const wishes = input.read(real);
    if (paused) {
      if (wishes.pause || wishes.accept) pause(false);
      return;
    }
    if (wishes.pause) return pause(true);
    const dt = standstill > 0 ? real * 0.07 : real;
    standstill -= real;
    story.update(dt, wishes);
    const { foe, watching } = story;
    player.update(dt, watching ? { x: 0, y: 0 } : wishes, cam.yaw, { foe, free: !watching, onLand });
    for (const one of Object.values(foes)) if (one.actor.root.visible) one.update(dt);
    for (const { edge } of [cast.hero, cast.rival]) fx.trail(edge);
    hazards.update(dt);
    fx.update(dt);
    cam.update(real, { player, foe, input: wishes, fight: Boolean(foe?.alive) });
    place.update(dt, camera, player.pos, fx.pieces);
    fx.pieces.flush(dt);
    // Fire and wind around her
    const near = Math.min(...place.bowls.map((b) => (b.fire > 0.3 ? Math.hypot(b.x - player.pos.x, b.z - player.pos.z) : 99)));
    sound.loop("fire", near < 7 ? 0.35 * (1 - near / 7) : 0);
    sound.loop("wind", place.inside ? 0.1 : 0.3);
    sound.update();
  }
  function draw() {
    if (veil.dark !== veil.shown) $("veil").style.opacity = veil.shown = veil.dark;
    composer.render();
  }

  // Everything goes to the graphics card now, so that nothing stutters when it first comes into view.
  story.begin(params.get("at") ?? "golem", params.has("at"));
  const hidden = [];
  scene.traverse((o) => !o.visible && hidden.push(o));
  for (const o of hidden) o.visible = true;
  await renderer.compileAsync(scene, camera);
  step1(1 / 60);
  for (const o of hidden) o.visible = true;
  composer.render();
  for (const o of hidden) o.visible = false;
  for (const one of Object.values(foes)) one.actor.root.visible = one === story.foe;

  $("ember").classList.add("lit");
  if (params.has("inspect")) {
    // For tools/boss/: the clock is turned by hand.
    window.boss = { THREE, scene, camera, renderer, composer, player, story, foes, cam, place, fx, hazards, cast, sound, input, veil, step: step1, draw };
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
