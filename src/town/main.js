// The opening: the woods, the town, its people. How it is meant: docs/town.md.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { address } from "../boss/address.js";
import { loadCast } from "../boss/cast.js";
import { createEffects } from "../boss/effects.js";
import { createHazards } from "../boss/foe.js";
import { land } from "../boss/hit.js";
import { createInput } from "../boss/input.js";
import { startOver, takeNewest } from "../boss/keep.js";
import { PIECES } from "../boss/pieces.js";
import { createPlayer } from "../boss/player.js";
import { createSound } from "../boss/sound.js";
import { createStock } from "../boss/stock.js";
import { createBelt } from "../items/belt.js";
import { createMenu } from "../menu/menu.js";
import { layMenu } from "../menu/page.js";
import { firstOf, keeper } from "../progress.js";
import "../boss/boss.css";
import "./town.css";
import { createCamera } from "./camera.js";
import { openKit } from "./kit.js";
import lines from "./lines.json";
import { createPeople, openPeople } from "./people.js";
import { createPlace } from "./place.js";
import { RIDGE } from "./plan.js";
import { createStory } from "./story.js";
import { createVoice } from "./talk.js";
import { createWolves } from "./wolves.js";

const $ = (id) => document.getElementById(id);
layMenu();
const params = new URLSearchParams(location.search);
const inspect = params.has("inspect");
takeNewest(import.meta.url);

const renderer = new THREE.WebGLRenderer({ canvas: $("view"), powerPreference: "high-performance" });
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
startOver(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 600);
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
const world = new RenderPass(scene, camera);
composer.addPass(world);
composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.3, 0.5, 0.9));
composer.addPass(new OutputPass());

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

const town = (path) => `${import.meta.env.BASE_URL}town/${path}`;
const stock = createStock(renderer);
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).register(stock.plugin);
let done = 0;
let all = 1;
const step = (x) => {
  done++;
  $("loading").style.setProperty("--fire", `${(100 * Math.min(1, done / all)).toFixed(1)}%`);
  return x;
};

async function start() {
  const sound = createSound(camera);
  const voice = createVoice(sound);
  const audio = Promise.all([sound.start(), voice.load()]);
  const times = await fetch(address("characters/clips.json")).then((r) => r.json());
  const CROWD = ["people-1", "people-2", "people-3", "korbi", "ferenc"];
  const PICTURES = { meadow: "meadow.webp", earth: "earth.webp", planks: "planks.webp" };
  const SHEETS = ["house-1", "house-2", "plants", "trees", "indoors", "outdoors", "rooms", "gorge-inn", "gorge-hall", "gorge-mill", "gorge-rocks", "gorge-bridge", "gorge-floor", "gorge-things"];
  all = 7 + PIECES.length + SHEETS.length + CROWD.length + 8 + 40;
  const picture = async (url, set) => {
    const t = await stock.picture(url, set);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return step(t);
  };
  const glb = (url) => loader.loadAsync(url).then(step);
  const pieces = {};
  const loaded = {}; // what the menu shows, by file
  const show = async (file, set) => {
    const gltf = await loader.loadAsync(address(`${file}.glb`));
    loaded[file] = gltf.scene;
    if (set) stock.sort(gltf.scene, set);
    return gltf;
  };
  const textures = {};
  const people = {};
  let pole; // Berta's
  const [cast, rival, wolf, ...sheets] = await Promise.all([
    loadCast({ scene, loader, load: (file) => show(`characters/${file}`), texture: async (path) => Object.assign(await stock.picture(address(path), path.includes("-frozen-") || path.endsWith("fox-frozen.webp") ? "frozen" : path.endsWith("fox-ice.webp") ? "fox-ice" : "always"), { colorSpace: THREE.SRGBColorSpace }), times, ready: step, who: ["hero", "fox"] }),
    glb(address("characters/rival.glb")),
    glb(town("wolf.glb")),
    ...SHEETS.map((name) => glb(town(`${name}.glb`))),
    ...PIECES.map(async (name) => (pieces[name] = (await glb(address(`effects/${name}.glb`))).scene)),
    ...["rune", "pedestal"].map((name) => show(`items/${name}`, "menu").then(step)),
    ...["spike", "icicle"].map(async (name) => (pieces[name] = (await glb(address(`temple/${name}.glb`))).scene)),
    ...CROWD.map(async (name) => {
      const sheet = await glb(town(`${name}.glb`));
      if (name === "korbi") stock.sort(sheet.scene, "memory");
      Object.assign(people, openPeople(sheet));
      pole ??= sheet.scene.getObjectByName("pole_0");
    }),
    ...Object.entries(PICTURES).map(async ([name, file]) => (textures[name] = await picture(town(file)))),
    picture(address("temple/backdrop.webp")).then((t) => (textures.sky = t)),
    picture(town("wolf-white.webp"), "wolves").then((t) => {
      t.flipY = false;
      textures.white = t;
    }),
    picture(address("characters/rival-ember.webp"), "memory").then((t) => {
      t.flipY = false;
      textures.ember = t;
    }),
  ]);
  loaded["effects/ice-cluster"] = pieces["ice-cluster"];
  sheets.slice(0, SHEETS.length).forEach((sheet, i) => stock.sort(sheet.scene, SHEETS[i].startsWith("gorge-") ? "gorge" : ["house-1", "rooms"].includes(SHEETS[i]) ? "rooms" : "town"));
  stock.keep("town");
  stock.keep("gorge"); // away only while the memory at the inn table plays
  stock.sort(rival.scene, "sabri");
  stock.sort(wolf.scene, "wolves");
  // Sabri as she was before the ice, for the memory
  const red = clone(rival.scene);
  red.traverse((o) => {
    if (!o.isMesh) return;
    o.material = o.material.clone();
    o.material.map = textures.ember;
  });
  people.sabri = { scene: red, animations: rival.animations };
  textures.sky.wrapT = THREE.ClampToEdgeWrapping;


  const kit = openKit(sheets.slice(0, SHEETS.length).map((s) => s.scene));
  kit.floor = [{ geometry: new THREE.PlaneGeometry(2.5, 2.5).rotateX(-Math.PI / 2), material: new THREE.MeshStandardMaterial({ map: textures.planks, roughness: 0.85 }) }];
  for (const piece of ["wall-window", "hearth", "lamp"]) kit[piece][0].material.emissive.set(0xffb070); // firelight
  const place = createPlace(renderer, scene, { kit, flake: pieces["frost-puff"], textures });
  const fx = createEffects(scene, pieces);
  fx.pieces.floor = (x, z) => place.floor(x, z);
  const input = createInput(renderer.domElement, { ring: { open: false }, her: () => null });
  const cam = createCamera(camera, place);
  const player = createPlayer({ hero: cast.hero, fox: cast.fox, place, fx, sound, rumble: input.rumble });
  const scenes = Object.fromEntries([...new Set(lines.map((l) => l.id.split("-")[0]))].map((name) => [name, lines.filter((l) => l.id.startsWith(`${name}-`))]));
  cast.hero.lend(place.inHand);
  const crowd = createPeople(scene, { models: people, scenes, houses: place.houses, voice, pole });
  const walk = place.keepInside;
  place.keepInside = (pos, room) => (crowd.keepApart(pos, room), walk(pos, room));

  const can = { sword: false, fox: false }; // both come in the course of the story
  const veil = { dark: 0, shown: -1 };
  const shake = (power, at) => cam.shake(power, at);
  const hazards = createHazards({ player, fx, sound, shake });
  const wolves = createWolves({ player, place, fx, sound, hazards, shake }, scene, wolf, textures.white);
  const sabri = rival.scene;
  const sabriMoves = new THREE.AnimationMixer(sabri);
  sabriMoves.clipAction(THREE.AnimationClip.findByName(rival.animations, "stand") ?? rival.animations[0]).play();
  sabri.position.set(RIDGE.x, RIDGE.y, RIDGE.z);
  sabri.visible = false;
  scene.add(sabri);
  const game = {
    player, cam, place, fx, sound, hazards, crowd, wolves, voice, lines, shake, veil, can, stock,
    sabri: { show: (on) => (sabri.visible = on) },
    lamp: false, // she carries the last lantern
    become: false, // she turns into the fox without being asked
  };
  const story = createStory(game, () => (location.href = `${import.meta.env.BASE_URL}fight/`));
  const keep = inspect ? null : keeper("town");
  let standstill = 0;
  function onLand(blow) {
    for (const hit of wolves.strike(blow)) standstill = land({ fx, sound, shake, rumble: input.rumble }, hit);
  }

  // Through a door: dark, the other side, light again
  const DOOR = 0.24; // s for each half
  let passage = null; // { house, to, time, there }
  let held = null; // { yaw, x, y }: the stick still means what it meant before the door, until it is let go
  function pass(dt) {
    const { houses } = place;
    if (!passage && !story.watching && !houses.shut) {
      const door = houses.crossing(player.pos, player.heading);
      if (door && player.speed > 0.4) {
        passage = { ...door, time: 0, there: false };
        sound.play("gate-open", { volume: 0.18, rate: 1.9 });
      }
    }
    if (!passage) return 0;
    passage.time += dt;
    if (!passage.there && passage.time >= DOOR) {
      passage.there = true;
      const { house, to } = passage;
      houses.enter(to);
      const at = to ? house.hall : house.out;
      player.place(at.x, at.z, to ? Math.PI : house.turn);
      houses.arrive(player.pos);
      held = { yaw: cam.yaw, x: 0, y: 0 };
      cam.place(player, to ? 0 : undefined);
    }
    const dark = passage.there ? 1 - (passage.time - DOOR * 1.4) / DOOR : passage.time / DOOR;
    if (passage.there && dark <= 0) passage = null;
    return THREE.MathUtils.clamp(dark, 0, 1);
  }

  // ---- The same menu as in the final fight. What she has not been given yet lies there in ice
  const belt = createBelt({ key: null, found: {} });
  menu = createMenu({
    renderer, belt, sound,
    models: (file) => loaded[file],
    ready: () => stock.has("menu"),
    here: () => true,
    device: () => input.device,
    leave() {
      if (!stock.resting) return true;
      stock.giveBack("menu");
      stock.wake();
      return !stock.missing;
    },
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
    sound.hush(true);
    $("ember").hidden = true;
    menu.show(scene, camera);
    stock.rest("town");
    stock.rest("gorge");
    stock.rest("rooms"); // nobody sees it behind the menu, and a phone needs the room
    stock.borrow("menu");
    world.scene = menu.scene;
    world.camera = menu.camera;
    document.exitPointerLock?.();
  }
  $("ember").addEventListener("click", pause);
  document.addEventListener("visibilitychange", () => document.hidden && !inspect && pause());

  /** One moment of the world. */
  function step1(real) {
    const wishes = input.read(real);
    if (can.sword && !belt.strength("sword")) belt.find("sword", 2);
    if (menu.open) return menu.update(real, wishes);
    if (wishes.pause) return pause();
    $("ember").classList.toggle("on", input.device === "touch");
    $("ember").classList.toggle("fight", Boolean(wolves.nearest()));
    // What she cannot do yet
    const dt = standstill > 0 ? real * 0.07 : real;
    standstill -= real;
    voice.update(real);
    story.update(dt, wishes);
    keep?.(story.chapter);
    const { watching } = story;
    const act = watching || passage ? { x: 0, y: 0 } : { ...wishes };
    if (held && !passage) {
      const push = Math.hypot(act.x, act.y);
      if (push < 0.2) held = null;
      else if (!held.x && !held.y) [held.x, held.y] = [act.x / push, act.y / push];
      else if ((act.x * held.x + act.y * held.y) / push < 0.7) held = null;
    }
    cast.hero.armed = can.sword;
    const hand = game.lamp ? "lantern" : "sword";
    cast.hero.hold(hand);
    player.hold(hand, 1);
    cast.hero.voice = sound.voiceOf("hero"); // her lips
    if (!can.sword) act.strike = false;
    if (!can.sword && !game.lamp) act.shield = false; // the same button lifts a lantern
    if (!can.fox) {
      act.change = false;
      if (player.airborne) act.jump = false;
    }
    if (game.become) act.change = true;
    player.update(dt, act, held?.yaw ?? cam.yaw, { foe: wolves.nearest(), free: !watching || game.become, onLand });
    game.become = false;
    const door = pass(real);
    wolves.update(dt);
    hazards.update(dt);
    crowd.update(dt, player, place.houses, place);
    if (sabri.visible) sabriMoves.update(dt);
    fx.update(dt);
    cam.update(real, { player, input: wishes, partner: crowd.partner, wolves: can.sword && !watching ? wolves.alive : [] });
    crowd.clear(real, camera, player, watching);
    place.update(dt, camera, player.pos, fx.pieces);
    fx.pieces.flush(dt);
    const veiled = Math.max(veil.dark, door);
    if (veiled !== veil.shown) $("veil").style.opacity = veil.shown = veiled;
    sound.loop("fire", [...place.fires.values()].some((k) => k > 0.1) ? 0.3 : 0);
    sound.loop("wind", place.houses.inside ? 0.05 : 0.16);
    sound.update();
  }
  const draw = () => composer.render();

  // The memory at the inn fetches Korbi and Sabri itself. Sabri returns after the last fight.
  const first = firstOf("town") ?? "wake";
  if (!["feast", "attack", "doors", "ember"].includes(first)) stock.keep("rooms"); // shut during the attack
  const coming = stock.want(first === "wake" || first === "town" ? [] :
    first === "morning" ? ["fox-ice"] : ["wolves", "frozen", "fox-ice"], step);
  all = done + stock.missing;
  await Promise.all([coming, audio]);
  story.begin(first);
  step1(1 / 60);
  // What comes later is compiled now, so that nothing stutters when it first comes into view
  const hidden = [];
  scene.traverse((o) => !o.visible && hidden.push(o));
  for (const o of hidden) o.visible = true;
  await renderer.compileAsync(scene, camera);
  for (const o of hidden) o.visible = false;
  await menu.warm();
  draw();
  // A fresh tab may need a gesture before the first whispered line.
  if (!inspect && first === "wake" && voice.hasOpening && sound.ctx.state !== "running") {
    const loading = $("loading");
    loading.setAttribute("role", "button");
    loading.setAttribute("aria-label", "Start Ember Isle");
    loading.tabIndex = 0;
    loading.classList.add("ready");
    loading.focus({ preventScroll: true });
    const gestures = new AbortController();
    await new Promise((resolve) => {
      for (const type of ["click", "touchend", "keydown", "pointerup"]) {
        addEventListener(type, (event) => {
          if (type === "keydown" && ["Tab", "Shift", "Control", "Alt", "Meta"].includes(event.key)) return;
          resolve();
        }, { signal: gestures.signal });
      }
      function check() {
        if (gestures.signal.aborted) return;
        const input = navigator.getGamepads?.() ?? [];
        if (sound.ctx.state === "running" ||
            Array.from(input).some((pad) => pad?.buttons.some((b) => b.pressed))) resolve();
        else requestAnimationFrame(check);
      }
      check();
    });
    gestures.abort();
    await Promise.race([sound.ctx.resume().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 750))]);
    loading.classList.remove("ready");
    loading.tabIndex = -1;
    $("view").focus({ preventScroll: true });
    loading.setAttribute("aria-hidden", "true");
  }
  $("loading").classList.add("done");
  setTimeout(() => $("loading").remove(), inspect ? 0 : 2300);
  if (inspect) {
    // For tools/town/: the clock is turned by hand.
    window.town = { menu, belt, pause, story, wolves, can, veil, sound, hazards, THREE, scene, camera, renderer, player, cam, place, crowd, fx, input, cast, stock, voice, step: step1, draw };
    return;
  }
  stock.calm();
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
