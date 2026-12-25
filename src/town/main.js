// The opening: the woods, the town, its people. What is its own; the game itself is in src/core/. How it is meant: docs/town.md.
import * as THREE from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { address } from "../boss/address.js";
import { loadCast } from "../boss/cast.js";
import { PIECES } from "../boss/pieces.js";
import { createSound } from "../boss/sound.js";
import { createPlay } from "../core/play.js";
import { createStage, open } from "../core/stage.js";
import { createBelt } from "../items/belt.js";
import { firstOf } from "../progress.js";
import "./town.css";
import { openKit } from "./kit.js";
import lines from "./lines.json";
import { createPeople, openPeople } from "./people.js";
import { createPlace } from "./place.js";
import { RIDGE } from "./plan.js";
import { createStory } from "./story.js";
import { createVoice } from "./talk.js";
import { createWolves } from "./wolves.js";

const stage = createStage({ script: import.meta.url, sees: 600, bloom: [0.3, 0.5, 0.9] });
const { scene, camera, stock, step } = stage;
const town = (path) => `${import.meta.env.BASE_URL}town/${path}`;
const CROWD = ["people-1", "people-2", "people-3", "korbi", "ferenc"];
/** The sheets with the pieces of the town, and what they belong to on the graphics card. */
const SHEETS = {
  "house-1": "rooms", "house-2": "town", plants: "town", trees: "town", indoors: "town", outdoors: "town", rooms: "rooms",
  "gorge-inn": "gorge", "gorge-hall": "gorge", "gorge-mill": "gorge", "gorge-rocks": "gorge", "gorge-bridge": "gorge", "gorge-floor": "gorge", "gorge-things": "gorge",
};

/** A fresh tab may need a gesture before the first whispered line: the loading picture waits for one. */
async function firstTouch(sound) {
  const { loading } = stage;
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
      const pads = navigator.getGamepads?.() ?? [];
      if (sound.ctx.state === "running" ||
          Array.from(pads).some((pad) => pad?.buttons.some((b) => b.pressed))) resolve();
      else requestAnimationFrame(check);
    }
    check();
  });
  gestures.abort();
  await Promise.race([sound.ctx.resume().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 750))]);
  loading.classList.remove("ready");
  loading.tabIndex = -1;
  stage.renderer.domElement.focus({ preventScroll: true });
  loading.setAttribute("aria-hidden", "true");
}

async function start() {
  const sound = createSound(camera);
  const voice = createVoice(sound);
  const audio = Promise.all([sound.start(), voice.load()]);
  const times = await stage.json("characters/clips.json");
  stage.expect(7 + PIECES.length + Object.keys(SHEETS).length + CROWD.length + 8 + 40);
  const glb = (url, set) => stage.loader.loadAsync(url).then((gltf) => (set && stock.sort(gltf.scene, set), step(gltf)));
  const surface = (url) => stage.surface(url).then(step);
  const skin = (url, set) => stage.skin(url, set).then(step);
  const loaded = {}; // what the menu shows, by file
  const show = async (file, set) => {
    const gltf = await stage.loader.loadAsync(address(`${file}.glb`));
    loaded[file] = gltf.scene;
    if (set) stock.sort(gltf.scene, set);
    return gltf;
  };
  const setOf = (path) => (/-frozen/.test(path) ? "frozen" : path.endsWith("fox-ice.webp") ? "fox-ice" : "always");
  const pieces = {};
  const people = {};
  let pole; // Berta's
  const [cast, rival, wolf, sheets, meadow, earth, planks, sky, white, ember] = await Promise.all([
    loadCast({ scene, loader: stage.loader, load: (file) => show(`characters/${file}`), texture: (path) => stage.skin(address(path), setOf(path)), times, ready: step, who: ["hero", "fox"] }),
    glb(address("characters/rival.glb"), "sabri"),
    glb(town("wolf.glb"), "wolves"),
    Promise.all(Object.entries(SHEETS).map(([name, set]) => glb(town(`${name}.glb`), set))),
    ...["meadow", "earth", "planks"].map((name) => surface(town(`${name}.webp`))),
    surface(address("temple/backdrop.webp")),
    skin(town("wolf-white.webp"), "wolves"),
    skin(address("characters/rival-ember.webp"), "memory"),
    ...PIECES.map(async (name) => (pieces[name] = (await glb(address(`effects/${name}.glb`))).scene)),
    ...["rune", "pedestal"].map((name) => show(`items/${name}`, "menu").then(step)),
    ...["spike", "icicle"].map(async (name) => (pieces[name] = (await glb(address(`temple/${name}.glb`))).scene)),
    ...CROWD.map(async (name) => {
      const sheet = await glb(town(`${name}.glb`), name === "korbi" ? "memory" : undefined);
      Object.assign(people, openPeople(sheet));
      pole ??= sheet.scene.getObjectByName("pole_0");
    }),
  ]);
  loaded["effects/ice-cluster"] = pieces["ice-cluster"];
  stock.keep("town");
  stock.keep("gorge"); // away only while the memory at the inn table plays
  // Sabri as she was before the ice, for the memory
  const red = clone(rival.scene);
  red.traverse((o) => {
    if (!o.isMesh) return;
    o.material = o.material.clone();
    o.material.map = ember;
  });
  people.sabri = { scene: red, animations: rival.animations };
  sky.wrapT = THREE.ClampToEdgeWrapping;

  const kit = openKit(sheets.map((s) => s.scene));
  kit.floor = [{ geometry: new THREE.PlaneGeometry(2.5, 2.5).rotateX(-Math.PI / 2), material: new THREE.MeshStandardMaterial({ map: planks, roughness: 0.85 }) }];
  for (const piece of ["wall-window", "hearth", "lamp"]) kit[piece][0].material.emissive.set(0xffb070); // firelight
  const place = createPlace(stage.renderer, scene, { kit, flake: pieces["frost-puff"], textures: { meadow, earth, planks, sky } });
  // The belt of the final fight, still empty: in the menu what she has not been given yet lies in ice
  const belt = createBelt({ key: null, found: {} });
  const game = createPlay(stage, { name: "town", cast, place, pieces, sound, belt, models: (file) => loaded[file] });
  const { player, cam, input, part } = game;
  const scenes = Object.fromEntries([...new Set(lines.map((l) => l.id.split("-")[0]))].map((name) => [name, lines.filter((l) => l.id.startsWith(`${name}-`))]));
  cast.hero.lend(place.inHand);
  const crowd = createPeople(scene, { models: people, scenes, houses: place.houses, voice, pole });
  const walk = place.keepInside;
  place.keepInside = (pos, room) => (crowd.keepApart(pos, room), walk(pos, room));
  const wolves = createWolves(game, scene, wolf, white);
  const sabri = rival.scene;
  const sabriMoves = new THREE.AnimationMixer(sabri);
  sabriMoves.clipAction(THREE.AnimationClip.findByName(rival.animations, "stand") ?? rival.animations[0]).play();
  sabri.position.set(RIDGE.x, RIDGE.y, RIDGE.z);
  sabri.visible = false;
  scene.add(sabri);
  const can = { sword: false, fox: false }; // both come in the course of the story
  Object.assign(game, {
    crowd, wolves, voice, lines, can,
    sabri: { show: (on) => (sabri.visible = on) },
    become: false, // she turns into the fox without being asked
  });
  const story = createStory(game, () => (location.href = `${import.meta.env.BASE_URL}fight/`));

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

  let door = 0; // how dark it is on the way through one
  Object.assign(part, {
    story,
    foe: () => wolves.nearest(),
    foes: () => (can.sword && !story.watching ? wolves.alive : []),
    partner: () => crowd.partner,
    before(real) {
      if (can.sword && !belt.strength("sword")) belt.find("sword", 2);
      voice.update(real);
    },
    /** What she cannot do yet, she does not do. */
    may(wishes) {
      const act = story.watching || passage ? { x: 0, y: 0 } : { ...wishes };
      if (held && !passage) {
        const push = Math.hypot(act.x, act.y);
        if (push < 0.2) held = null;
        else if (!held.x && !held.y) [held.x, held.y] = [act.x / push, act.y / push];
        else if ((act.x * held.x + act.y * held.y) / push < 0.7) held = null;
      }
      cast.hero.armed = can.sword;
      if (!can.sword) act.strike = false;
      if (!can.sword && !game.lent) act.shield = false; // the same button lifts a lantern
      if (!can.fox) {
        act.change = false;
        if (player.airborne) act.jump = false;
      }
      if (game.become) act.change = true;
      return act;
    },
    yaw: () => held?.yaw,
    free: () => !story.watching || game.become,
    update(dt, real) {
      game.become = false;
      door = pass(real);
      wolves.update(dt);
      crowd.update(dt, player, place.houses, place);
      if (sabri.visible) sabriMoves.update(dt);
    },
    after: (real) => crowd.clear(real, camera, player, story.watching),
    shade: () => door,
    fire: () => ([...place.fires.values()].some((k) => k > 0.1) ? 0.3 : 0),
    wind: () => (place.houses.inside ? 0.05 : 0.16),
    rests: () => ["town", "gorge", "rooms"], // nobody sees them behind the menu, and a phone needs the room
  });

  // The memory at the inn fetches Korbi and Sabri itself. Sabri returns after the last fight.
  const first = firstOf("town") ?? "wake";
  if (!["feast", "attack", "doors", "ember"].includes(first)) stock.keep("rooms"); // shut during the attack
  await Promise.all([stage.unpack(first === "wake" || first === "town" ? [] : first === "morning" ? ["fox-ice"] : ["wolves", "frozen", "fox-ice"]), audio]);
  story.begin(first);
  await game.open("town", async () => first === "wake" && voice.hasOpening && sound.ctx.state !== "running" && firstTouch(sound));
}

open(start);
