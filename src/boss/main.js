// The final boss fight. What happens is in story.js, how it is meant is in docs/final-boss.md.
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
import { createLoadingMusic } from "./loading-music.js";
import { createSound } from "./sound.js";
import { createStock } from "./stock.js";
import { SCENERY, createStory } from "./story.js";
import { createArrows } from "../items/arrows.js";
import { createBelt } from "../items/belt.js";
import { createReach } from "../items/reach.js";
import { createRing, SLOW } from "../items/ring.js";
import { createMenu } from "../menu/menu.js";
import { layMenu } from "../menu/page.js";
import { firstOf, keeper } from "../progress.js";
import "./boss.css";
import { address } from "./address.js";

const $ = (id) => document.getElementById(id);
layMenu();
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
const world = new RenderPass(scene, camera);
composer.addPass(world);
const over = new RenderPass(scene, camera); // what floats in front of the world
over.clear = false;
over.clearDepth = true;
over.enabled = false;
composer.addPass(over);
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.42, 0.55, 0.86);
composer.addPass(bloom);
const output = new OutputPass();
output.needsSwap = false; // so the scene is always drawn into the second buffer, and only that one needs smooth edges and depth
composer.addPass(output);
composer.renderTarget1.samples = 0;
composer.renderTarget1.depthBuffer = false;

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
  menu?.arrange();
}
let menu = null;
addEventListener("resize", resize);
resize();

// ---- Loading: an ember that fills with light
let done = 0;
let all = 1;
const tune = createLoadingMusic(`${import.meta.env.BASE_URL}loading/loading.mp3`);
const progress = () => {
  $("loading").style.setProperty("--fire", `${(100 * Math.min(1, done / all)).toFixed(1)}%`);
  tune.warm(done / all);
};
const stock = createStock(renderer);
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).register(stock.plugin);
/** What only one part of the game needs, by file. */
const SETS = Object.fromEntries(
  Object.entries({
    frozen: [...["body", "band", "tunic", "trousers", "boots"].map((part) => `characters/heroine-frozen-${part}.webp`), "characters/fox-frozen.webp"],
    fox: ["characters/fox"],
    golem: ["characters/golem"],
    court: ["temple/statue", "temple/column-broken", "temple/boulder", "temple/cliff", "temple/stairs", "temple/floor-court.webp", "temple/floor-court-normal.webp", "temple/floor-snow.webp", "temple/floor-snow-normal.webp", ..."abcde".split("").map((x) => `temple/drift-${x}`)],
    rival: ["characters/rival", "characters/staff"],
    morning: ["temple/sky-morning.webp"],
    burning: ["characters/rival-ember.webp"],
    throne: ["temple/dais", "temple/throne"],
    hall: ["temple/fire-bowl", "temple/floor-hall.webp", "temple/floor-hall-normal.webp"],
    dragon: ["characters/dragon"],
    menu: ["items/rune", "items/pedestal"],
    bow: ["items/bow", "items/quiver"],
    hammer: ["items/hammer"],
    lantern: ["items/lantern"],
    fire: ["characters/dragon-ember.webp", "characters/dragon-ember-glow.webp"],
  }).flatMap(([set, files]) => files.map((file) => [file, set])),
);
const loaded = {}; // the models by file, for the menu
async function load(path) {
  const gltf = await loader.loadAsync(address(`${path}.glb`));
  loaded[path] = gltf.scene;
  if (SETS[path]) stock.sort(gltf.scene, SETS[path]);
  return gltf;
}
const texture = (path) => stock.picture(address(path), SETS[path]);
const json = (path) => fetch(address(path)).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${path}: ${r.status}`))));

// A phone may take the graphics card away, and the pictures are not kept unpacked: start over, but not again and again
renderer.domElement.addEventListener("webglcontextlost", () => {
  const last = Number(sessionStorage.getItem("lost"));
  sessionStorage.setItem("lost", Date.now());
  if (Date.now() - last > 60000) location.reload();
  else $("trouble").hidden = false;
});

const THINGS = ["bow", "arrow", "quiver", "hammer", "lantern", "rune", "pedestal"]; // what she carries, and the stones of the menu

const TIGHT = 1130 * 1024 * 1024; // bytes on the graphics card above which the open menu makes room for itself

async function start() {
  const [layout, times] = await Promise.all([json("temple/layout.json"), json("characters/clips.json")]);
  const names = [...new Set([...layout.pieces.map((p) => p.file), "gate-leaf", "fire-bowl", "icicle", "spike"])];
  const pictures = layout.textures ?? ["floor-court", "floor-court-normal", "floor-hall", "floor-hall-normal", "floor-snow", "floor-snow-normal", "backdrop", "sky-evening", "sky-morning", "emblem", "emblem-glow"];
  all = names.length + PIECES.length + THINGS.length + pictures.length + 5 + 140; // and about 140 pictures to unpack
  const step = (x) => (done++, progress(), x);
  const sound = createSound(camera, tune.ctx);
  const pieces = {};
  const textures = {};
  const things = Object.fromEntries(THINGS.map((name) => [name, load(`items/${name}`)]));
  const [cast] = await Promise.all([
    loadCast({ scene, loader, items: things, load: (file) => load(`characters/${file}`), texture: async (path) => {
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
    ...Object.values(things).map(async (thing) => step(await thing)),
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
  const belt = createBelt(params.has("found") ? { found: { sword: 2 } } : {});
  // Only what she holds takes room on the graphics card, and what she has found while she chooses
  const BIG = ["bow", "hammer", "lantern"];
  const here = (id) => !BIG.includes(id) || stock.has(id);
  let flies = false; // against the dragon the bow is always there, see reach.js
  let carried = "";
  function carry(all) {
    const sets = BIG.filter((id) => (all ? belt.strength(id) : belt.hand === id || (id === "bow" && flies)));
    if (sets.join() !== carried) stock.carry(sets);
    carried = sets.join();
  }
  carry(false);
  const models = (file) => loaded[file];
  const ring = createRing({ belt, models, ready: here });
  over.scene = ring.scene;
  over.camera = ring.camera;
  const input = createInput(renderer.domElement, { ring, her: () => (belt.slots.filter((id) => id && belt.strength(id)).length > 1 ? whereSheIs() : null) });
  const cam = createCamera(camera, place);
  const { rumble } = input;
  const shake = (power, at) => cam.shake(power, at);
  const keep = params.has("inspect") ? null : keeper("fight");
  let standstill = 0; // s of near standstill at the moment of a hit
  const arrows = createArrows({
    scene, model: models("items/arrow"), fx, sound, place,
    onHit(through, at) {
      standstill = through ? 0.05 : 0;
      shake(through ? 0.3 : 0.08, at);
    },
  });
  const player = createPlayer({ ...cast, arrows, view: (into) => camera.getWorldDirection(into), place, fx, sound, rumble, onCold: (cold) => cold >= 2 && stock.keep("frozen") });
  const takeUp = () => {
    player.hold(belt.hand, belt.strength(belt.hand));
    player.bow = belt.slots.includes("bow") && belt.strength("bow") > 0;
    input.aims = belt.hand === "bow";
  };
  belt.watch(takeUp);
  takeUp();
  const hazards = createHazards({ player, fx, sound, shake });
  const veil = {
    dark: 1,
    shown: -1,
  };
  const game = { stock, player, cam, place, fx, sound, hazards, shake, rumble, veil };
  const foes = { golem: createGolem(game, cast.golem, {}), rival: createRival(game, cast.rival, {}), dragon: createDragon(game, cast.dragon, { onDown() {} }) };
  const story = createStory(game, foes);

  const reach = createReach({ scene, camera, belt, models, ready: here, fx, sound });

  function onLand(blow) {
    const foe = story.foe;
    if (!foe?.inReach(player.pos, player.heading, blow.reach)) return;
    const [near] = foe.solid().sort((a, b) => Math.hypot(a.x - player.pos.x, a.z - player.pos.z) - Math.hypot(b.x - player.pos.x, b.z - player.pos.z));
    const dx = player.pos.x - near.x;
    const dz = player.pos.z - near.z;
    const d = Math.hypot(dx, dz) || 1;
    const at = new THREE.Vector3(near.x + (dx / d) * near.r * 0.8, player.pos.y + (player.form === "hero" ? 0.95 : 0.6), near.z + (dz / d) * near.r * 0.8);
    if (blow.staggers && !foe.open) foe.stagger?.();
    const through = foe.hurt(blow.damage * (foe.open ? 1 : (blow.breaks ?? 1)), at);
    fx.scorch(at, { x: dx / d, z: dz / d }, through ? 0.7 + 0.3 * (blow.damage > 1) : 0.25);
    fx.flash(at, FIRE, through ? 1.6 : 0.6);
    sound.play(through ? "sword-hit-full" : "sword-hit", { at });
    standstill = through ? 0.07 + 0.03 * (blow.damage > 1) : 0.03;
    shake(through ? 0.42 : 0.16);
    rumble(through ? 0.7 : 0.3, through ? 130 : 70);
  }

  // ---- The menu and the things she carries
  const middle = new THREE.Vector3();
  function whereSheIs() {
    if (menu.open || story.watching || player.frozen || player.down || player.form !== "hero") return null;
    middle.set(player.pos.x, player.pos.y + 0.7, player.pos.z).project(camera);
    const high = (1.5 * innerHeight) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.distanceTo(player.pos));
    return { x: (middle.x + 1) * 0.5 * innerWidth, y: (1 - middle.y) * 0.5 * innerHeight, r: THREE.MathUtils.clamp(high * 0.42, 34, 90) };
  }
  menu = createMenu({
    ready: () => stock.has("menu"),
    /** May the menu go? First everything of the world has to be back. */
    leave() {
      if (!stock.resting) return true;
      stock.giveBack("menu");
      carry(false);
      stock.wake();
      return !stock.missing;
    },
    here,
    renderer, belt, models, sound,
    device: () => input.device,
    hero() {
      const one = cast[player.form];
      return { root: one.actor.root, rest: () => one.actor.stop(0.05), update: (dt) => one.update(dt, 0, null) };
    },
    onClose() {
      stock.giveBack("menu");
      world.scene = scene;
      world.camera = camera;
      sound.hush(false);
      $("ember").hidden = false;
    },
  });
  function pause() {
    if (menu.open) return;
    ring.cancel();
    sound.hush(true);
    $("ember").hidden = true;
    menu.show(scene, camera);
    if (stock.bytes > TIGHT) stock.rest("throne"); // nobody sees it behind the menu
    stock.borrow("menu");
    world.scene = menu.scene;
    world.camera = menu.camera;
    document.exitPointerLock?.();
  }
  $("ember").addEventListener("click", pause);
  document.addEventListener("visibilitychange", () => document.hidden && !params.has("inspect") && pause());

  /** One moment of the world. */
  function step1(real) {
    const wishes = input.read(real);
    flies = player.bow && story.foe === foes.dragon && foes.dragon.alive;
    if (!menu.leaving) carry(menu.open || ring.open);
    cast.hero.hold(belt.hand, here(belt.hand));
    if (menu.open) return menu.update(real, wishes);
    if (wishes.pause) return pause();
    reach.update(real, { player, foe: story.foe, strike: wishes.strike, able: Boolean(whereSheIs()) && !ring.open });
    if (wishes.item !== null && whereSheIs()) belt.take(wishes.item);
    // Nothing to strike with: she takes the sword and strikes with it
    if (wishes.strike && belt.hand === "lantern" && whereSheIs() && !ring.open && belt.slots.includes("sword")) belt.take(belt.slots.indexOf("sword"));
    if (ring.open && !whereSheIs()) ring.cancel();
    ring.update(real);
    ring.frame(camera);
    $("ember").classList.toggle("on", input.device === "touch");
    $("ember").classList.toggle("fight", Boolean(story.foe?.alive) || ring.open);
    const dt = real * (standstill > 0 ? 0.07 : 1) * (ring.open ? SLOW : 1);
    standstill -= real;
    story.update(dt, wishes);
    keep?.(story.chapter);
    for (const who of ["hero", "rival"]) cast[who].voice = sound.voiceOf(who);
    const { foe, watching } = story;
    player.update(dt, watching ? { x: 0, y: 0 } : wishes, cam.yaw, { foe, solid: story.solid, free: !watching, onLand });
    for (const one of Object.values(foes)) if (one.actor.root.visible) one.update(dt);
    fx.trail(cast.rival.edge);
    arrows.update(dt, story.foe);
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
    thawed(real);
  }
  let warm = 0; // s without any ice on her
  function thawed(dt) {
    warm = player.cold < 2 ? warm + dt : 0;
    if (warm > 4) stock.drop("frozen");
  }
  function draw() {
    if (veil.dark !== veil.shown) $("veil").style.opacity = veil.shown = veil.dark;
    over.enabled = ring.visible && !menu.open;
    composer.render();
  }

  // Everything near goes to the graphics card now, so that nothing stutters when it first comes into view.
  const begins = firstOf("fight"); // null: she comes here for the first time
  const first = begins ?? "golem";
  const coming = stock.want(SCENERY[first], step);
  all = done + stock.missing;
  await coming;
  story.begin(first, begins !== null);
  const hidden = [];
  scene.traverse((o) => !o.visible && hidden.push(o));
  for (const o of hidden) o.visible = true;
  await renderer.compileAsync(scene, camera);
  await menu.warm();
  step1(1 / 60);
  // The first step hides unused effects. Warm their linear shaders and off-camera meshes too.
  const culled = [];
  scene.traverse((o) => {
    if (!o.visible) hidden.push(o);
    if (o.isMesh && o.frustumCulled) culled.push(o);
  });
  for (const o of hidden) o.visible = true;
  for (const o of culled) o.frustumCulled = false;
  composer.render();
  for (const o of culled) o.frustumCulled = true;
  for (const o of hidden) o.visible = false;
  for (const one of Object.values(foes)) one.actor.root.visible = one === story.foe;

  tune.end();
  $("loading").classList.add("done");
  setTimeout(() => $("loading").remove(), params.has("inspect") ? 0 : 2300);
  if (!params.has("inspect")) stock.calm();
  if (params.has("inspect")) {
    // For tools/boss/: the clock is turned by hand.
    window.boss = { menu, ring, belt, arrows, pause, stock, THREE, scene, camera, renderer, composer, player, story, foes, cam, place, fx, hazards, cast, sound, input, veil, step: step1, draw };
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
