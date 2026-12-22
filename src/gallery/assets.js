// Brings in what catalogue.js lists. Every kind of entry has a loader here, which returns
//   { root,       what to look at, standing on the ground at the middle, front towards +Z
//     box,        its bounds in metres
//     update(dt, now, eye),  moves it (optional). eye: where the camera is, or null on a card
//     moves }     its movements, listed at the side of its page (optional); the first one is how it is on a card
// A move is { name, unused, speed, start(), tick(dt), fire(), stop() }, all but the name optional.
// speed: m/s it walks on the spot. fire(): does it once and returns the s until it is done again.
// unused: the game does not use it yet.
import * as THREE from "three";
import { createAudio } from "../audio.js";
import { ember } from "../crystal.js";
import { loadElder } from "../elder.js";
import { loadElf } from "../elf.js";
import { loadFox } from "../fox.js";
import { loadGolem } from "../golem.js";
import { loadInnkeeper } from "../innkeeper.js";
import { LINES, lineFile } from "../innkeeper-lines.js";
import { loadProp, PROPS } from "../props.js";
import { loadPieces } from "../scenery.js";
import { loadShards } from "../slam.js";
import { createSpeech } from "../speech.js";
import { loadStaff } from "../staff.js";
import { createBlade, HILT, LENGTH } from "../sword.js";
import { tuftGeometry, tuftMaterial } from "../blades.js";
import { loadPlants, plantMaterial, TINT } from "../terrain.js";
import { CATALOGUE } from "./catalogue.js";

let audio; // made with the first voice
const PAUSE = 0.7; // s between two rounds of the same movement
const { clamp } = THREE.MathUtils;

/** Adds pick(i) and runs the picked move. step(dt, speed, now, eye) moves the model itself. */
function performer(asset, moves, step) {
  let move = moves[0];
  let wait = 0;
  return {
    ...asset,
    moves,
    pick(i) {
      if (moves[i] === move) return;
      move.stop?.();
      move = moves[i];
      wait = 0;
      move.start?.();
    },
    update(dt, now, eye) {
      wait -= dt;
      if (move.fire && wait <= 0) wait = move.fire();
      move.tick?.(dt);
      step(dt, move.speed ?? 0, now, eye);
    },
  };
}

/** voice(): the loudness of what they are saying, or null while they say nothing (only for who can speak). */
function character(form, moves, voice) {
  const root = new THREE.Group();
  root.add(form.root);
  form.update(0, 0);
  const clip = ([name, label], unused = false) => ({ name: label, unused, start: () => form.show(name), stop: () => form.show(null) });
  return performer({ root, box: new THREE.Box3().setFromObject(root) }, moves(clip), (dt, speed) => form.update(dt, speed, voice && { voice: voice() }));
}

async function hero() {
  const form = await loadElf();
  let blow = 0;
  return character(form, (clip) => [
    { name: "Stand" },
    clip(["look", "Look around"]),
    { name: "Walk", speed: form.walkSpeed },
    { name: "Run", speed: form.runSpeed },
    clip(["jump", "Jump"]),
    clip(["runjump", "Jump while running"]),
    clip(["leap", "Leap into the fox"]),
    {
      name: "Sword strikes",
      start: () => (blow = 0),
      fire() {
        const { next, length } = form.attack(blow);
        blow = (blow + 1) % 4;
        return blow ? next : length + 1;
      },
    },
    { name: "Knocked down", fire: () => form.knockDown(false) + PAUSE, stop: () => form.standUp() },
    ...[
      ["block", "Block"], ["guard", "On guard"], ["backstep", "Step back"], ["backflip", "Backflip"], ["sneakright", "Sneak"], ["cheer", "Cheer"], ["pushup", "Push-up"],
      ["fall", "Fall"], ["dead", "Die"], ["climbup", "Climb up"], ["climbdown", "Climb down"], ["climbleft", "Climb left"], ["climbright", "Climb right"], ["ladder", "Ladder"], ["rope", "Rope"],
    ].map((c) => clip(c, true)),
  ]);
}

async function fox() {
  const form = await loadFox();
  return character(form, (clip) => [
    { name: "Stand" },
    ...[["look", "Look around"], ["sniff", "Sniff"], ["stretch", "Stretch"], ["sit", "Sit"], ["alert", "Listen"]].map((c) => clip(c)),
    { name: "Walk", speed: 0.59 },
    { name: "Trot", speed: 1 },
    { name: "Run", speed: form.runSpeed },
    clip(["leap", "Leap"]),
    { name: "Bite", fire: () => form.attack().length + PAUSE },
    { name: "Knocked down", fire: () => form.knockDown(false) + PAUSE, stop: () => form.standUp() },
    clip(["eat", "Eat"], true),
    clip(["sprint", "Sprint"], true),
  ]);
}

async function golem() {
  const root = new THREE.Group();
  const here = new THREE.Vector3();
  const him = await loadGolem(root, { home: { x: 0, z: 0, heading: 0 }, kneels: true, onShake() {}, onHit() {} });
  him.drive(0, here, 0, 0);
  const once = (name, label, unused = false) => ({
    name: label,
    unused,
    fire() {
      if (him.acting) return 0.1;
      him.act(name);
      return PAUSE;
    },
    stop: () => him.act(null),
  });
  const moves = [
    { name: "Stand" },
    { name: "Walk", speed: 1.6 },
    { name: "Chase", speed: 3.4 },
    once("roar", "Roar"),
    once("slam", "Ground slam"),
    once("fallfront", "Stagger"),
    { name: "Kneel", start: () => him.act("kneel"), stop: () => him.act(null) },
    {
      name: "Freed from the ice",
      start() {
        him.act("kneel");
        him.free();
      },
      stop() {
        him.free(false);
        him.act(null);
      },
    },
    once("kick", "Kick", true),
    once("cast", "Call the ice", true),
    once("fallback", "Fall", true),
    once("rise", "Get up", true),
  ];
  return performer({ root, box: new THREE.Box3().setFromObject(him.root) }, moves, (dt, speed) => him.drive(dt, here, 0, speed));
}

async function elder() {
  const him = await loadElder();
  const root = new THREE.Group();
  root.add(him.root, him.embers);
  him.arm(true);
  him.update(0);
  const box = new THREE.Box3().setFromObject(him.root);
  const armed = () => him.arm(true);
  const talk = (name, label) => ({
    name: label,
    fire() {
      if (him.busy) return 0.1;
      him.talk(name);
      return PAUSE;
    },
    stop: armed,
  });
  let watches = false;
  let t = 0;
  let done = 0;
  const moves = [
    { name: "Stand" },
    talk("idle", "Look around"),
    { name: "Walk", speed: him.walkSpeed },
    talk("talkhands", "Talk with his hands"),
    talk("talkright", "Welcome"),
    talk("talklong", "Tell a story"),
    { name: "Call the staff", fire: () => (him.arm(false), him.summon(), 4.5), stop: armed },
    { name: "Let the staff go", fire: () => (him.arm(true), him.dismiss(), 3), stop: armed },
    {
      // As he meets someone: he looks up, welcomes them, calls his staff and goes on talking with it in his hand.
      name: "Meet someone",
      start() {
        him.arm(false);
        watches = true;
        t = done = 0;
      },
      tick(dt) {
        if (him.busy) return;
        t += dt;
        const [wait, act] = [[2, () => him.talk("talkright")], [1, () => him.summon()], [3, () => him.talk("talkhands")], [5, () => him.talk("talklong")]][Math.min(done, 2 + (done % 2))];
        if (t < wait) return;
        act();
        done++;
        t = 0;
      },
      stop() {
        watches = false;
        armed();
      },
    },
  ];
  return performer({ root, box }, moves, (dt, speed, now, eye) => him.update(dt, speed, { watch: watches ? eye : null }));
}

async function innkeeper() {
  const him = await loadInnkeeper();
  let blow = 0;
  const strikes = (tool, label) => ({
    name: label,
    start() {
      him.take(tool);
      blow = 0;
    },
    fire() {
      const { next, length } = him.attack(blow);
      blow = (blow + 1) % 3;
      return blow ? next : length + 1;
    },
    stop: () => him.take(null),
  });
  const speech = createSpeech((audio ??= createAudio()));
  let talks = false;
  const says = ({ id, name, gesture }) => ({
    name,
    start() {
      talks = true;
      speech.load(lineFile(id)).catch(() => {});
    },
    fire() {
      const length = speech.say(lineFile(id));
      if (!length) return 0.1;
      him.play(gesture);
      return length + 2;
    },
    stop() {
      talks = false;
      speech.stop();
      him.show(null);
    },
  });
  const moves = (clip) => [
    { name: "Stand" },
    ...LINES.map(says),
    { name: "Walk", speed: him.walkSpeed },
    { name: "Run", speed: him.runSpeed },
    strikes("hammer", "Hammer"),
    strikes("spoon", "Fighting spoon"),
    strikes("ladle", "Ladle"),
    ...[
      ["wave", "Wave"], ["talkhands", "Talk with his hands"], ["talkright", "Welcome"], ["talklong", "Tell a story"], ["shrug", "Shrug"], ["drink", "Drink"], ["dance", "Dance"],
      ["cheer", "Cheer"], ["bow", "Bow"], ["taunt", "Taunt"], ["block", "Block"], ["guard", "On guard"], ["hit", "Take a hit"],
    ].map((c) => clip(c)),
    { name: "Knocked down", fire: () => him.knockDown(false) + PAUSE, stop: () => him.standUp() },
  ];
  return character(him, moves, () => (talks ? speech.level() : null));
}

async function staff() {
  const it = await loadStaff();
  const root = new THREE.Group();
  root.add(it.root, it.embers);
  let t = 0;
  const moves = [
    { name: "Stand" },
    {
      name: "Grow out of the embers",
      start: () => (t = 0),
      tick(dt) {
        t = (t + dt) % 6;
        if (t < 1.1) it.gather(dt, clamp(t * 2, 0, 1));
        it.grow(t < 4 ? clamp((t - 0.7) / 0.8, 0, 1) : clamp(1 - (t - 4) / 1.3, 0, 0.999));
      },
      stop: () => it.grow(1),
    },
  ];
  return performer({ root, box: new THREE.Box3().setFromObject(it.root) }, moves, (dt) => it.update(dt));
}

async function prop({ file }) {
  const { model, box, update } = await loadProp(PROPS.find((p) => p.url.endsWith(`/${file}.glb`)));
  const root = new THREE.Group();
  root.add(model);
  if (file !== "crystal") return { root, box, update };
  const moves = [{ name: "Burning" }, { name: "Gone out", start: () => (ember.power = 0), stop: () => (ember.power = 1) }];
  return performer({ root, box }, moves, (dt, speed, now) => update(dt, now));
}

async function blade() {
  const uniforms = { time: { value: 0 }, lit: { value: 1 } };
  const sword = await createBlade(uniforms);
  sword.traverse((o) => (o.castShadow = true));
  // Stuck in the ground.
  sword.rotation.set(0.1, 0, Math.PI - 0.12);
  sword.position.y = HILT + LENGTH - 0.12;
  const root = new THREE.Group();
  root.add(sword);
  const box = new THREE.Box3().setFromObject(root);
  box.min.y = 0;
  let t = 0;
  const moves = [
    { name: "Burning" },
    {
      name: "Flare up",
      start: () => (t = 0),
      tick(dt) {
        t = (t + dt) % 2.6;
        uniforms.lit.value = t < 1.6 ? clamp((t - 0.4) / 0.12, 0, 1) : clamp(1 - (t - 1.6) / 0.45, 0, 1);
      },
      stop: () => (uniforms.lit.value = 1),
    },
  ];
  return performer({ root, box }, moves, (dt) => (uniforms.time.value += dt));
}

let pieces; // the file with all of them is unpacked once
function unpackPieces() {
  pieces ??= loadPieces().catch((err) => {
    pieces = null;
    throw err;
  });
  return pieces;
}

async function piece({ file }) {
  const { geometry, material, base } = (await unpackPieces())(`${file}_0`);
  // One copy, because the wind asks where the copy stands.
  const mesh = new THREE.InstancedMesh(geometry, material, 1);
  mesh.setMatrixAt(0, base);
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;
  const root = new THREE.Group();
  root.add(mesh);

  geometry.computeBoundingBox();
  return { root, box: geometry.boundingBox.clone().applyMatrix4(base) };
}

/** A plant of the ground, or a shard of the golem's slam: one plain copy. */
async function single(find, { file }) {
  const { geometry, material, base } = await find(file);
  const mesh = new THREE.InstancedMesh(geometry, material, 1);
  mesh.setMatrixAt(0, base ?? new THREE.Matrix4());
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;
  const root = new THREE.Group();
  root.add(mesh);
  geometry.computeBoundingBox();
  const box = geometry.boundingBox.clone();
  return { root, box: base ? box.applyMatrix4(base) : box };
}

let plants;
async function plant(entry) {
  plants ??= loadPlants().catch((err) => {
    plants = null;
    throw err;
  });
  const find = await plants;
  return single((kind) => {
    const { geometry, material, high } = find(kind);
    if (kind === "grass") return { geometry: tuftGeometry(high), material: plantMaterial(tuftMaterial(), { range: 1000, high, time: { value: 0 } }) };
    return { geometry, material: plantMaterial(material, { range: 1000, high, time: { value: 0 }, tint: TINT[kind] }) };
  }, entry);
}

const shard = (entry) => single(async (name) => (await loadShards())[name === "slam_spike" ? 0 : 1], entry);

// The story guide's own parts are only downloaded by who looks at them.
async function lectern() {
  const { createLectern } = await import("../story/lectern.js");
  const root = new THREE.Group();
  root.add((await createLectern()).root);
  return { root, box: new THREE.Box3().setFromObject(root) };
}

async function book(entry, renderer) {
  const [{ BOARD, createBook, PAGE }, { createBinding }, { createPages }, { createSounds }] = await Promise.all([
    import("../story/book.js"),
    import("../story/cover.js"),
    import("../story/pages.js"),
    import("../story/sounds.js"),
  ]);
  const pages = await createPages(renderer, { width: 1024 });
  await pages.ready([1, 2, 3]);
  const sounds = createSounds((audio ??= createAudio()));
  const it = createBook({ pages, count: pages.count, art: await createBinding(), onLift: () => sounds.page() });
  it.light = 1;

  // It hovers a little above the ground and leans back, so that one can read it.
  const LEAN = 1.12;
  const [w, h] = [PAGE.w + BOARD.over, PAGE.h + 2 * BOARD.over];
  const height = (h / 2) * Math.sin(LEAN) + 0.06;
  const desk = new THREE.Group();
  desk.rotation.x = LEAN;
  desk.position.y = height;
  desk.add(it.root);
  const root = new THREE.Group();
  root.add(desk);
  const box = new THREE.Box3(new THREE.Vector3(-w, 0, -0.16), new THREE.Vector3(w, height * 2, 0.16));

  const OPENING = 1.9; // s
  let to = 0; // 0 closed, 1 open
  let at = 0;
  const last = it.spreads - 1;
  const read = (spread) => () => {
    to = 1;
    it.turnTo(spread);
  };
  const close = () => (to = 0);
  const turns = (by, wait) => () => {
    if (at < 1) return 0.1;
    const next = it.spread + by;
    it.turnTo(next > last ? 0 : next < 0 ? last : next);
    return wait;
  };
  const moves = [
    { name: "Closed", start: () => (close(), it.turnTo(0)) },
    {
      name: "Open and close",
      fire() {
        if (to) close();
        else {
          to = 1;
          sounds.open();
        }
        return OPENING + (to ? 2 : 0.8);
      },
    },
    { name: "Turn the pages", start: read(0), fire: turns(1, 3.2) },
    { name: "Turn back", start: read(last), fire: turns(-1, 3.2) },
    { name: "From cover to cover", start: read(0), fire: () => (at < 1 ? 0.1 : (it.turnTo(it.spread ? 0 : last), 5)) },
  ];
  const step = (dt, speed, now = 0) => {
    at = to ? Math.min(1, at + dt / OPENING) : Math.max(0, at - dt / OPENING);
    it.open = THREE.MathUtils.smootherstep(at, 0, 1);
    it.root.position.x = -it.middle;
    desk.position.y = height + 0.012 * Math.sin(now * 1.3);
    it.update(dt, now);
  };
  step(0, 0);
  return performer({ root, box }, moves, step);
}

const KINDS = {
  hero: { file: () => "./elf.glb", load: hero },
  fox: { file: () => "./fox.glb", load: fox },
  golem: { file: () => "./golem.glb", load: golem },
  prop: { file: (entry) => `./props/${entry.file}.glb`, load: prop },
  blade: { file: () => "./props/blade.glb", load: blade },
  elder: { file: () => ["./elder.glb", "./props/staff.glb"], load: elder },
  innkeeper: { file: () => ["./innkeeper.glb", "./props/innkeeper-tools.glb"], load: innkeeper },
  staff: { file: () => "./props/staff.glb", load: staff },
  piece: { file: () => ["./world.glb", "./trees.glb"], load: piece },
  plant: { file: () => "./plants.glb", load: plant },
  shard: { file: () => "./props/slam.glb", load: shard },
  lectern: { file: () => "./props/guide.glb", load: lectern },
  book: { load: book },
};

/** The files number nr needs, for the loading animation. */
export function filesOf(nr) {
  const entry = CATALOGUE[nr - 1];
  const file = KINDS[entry.kind].file?.(entry);
  return file ? [file].flat() : [];
}

const loaded = new Map();

/** Number nr of the catalogue. Loaded once; whoever shows it takes `root` into its own scene. renderer: draws it. */
export function loadAsset(nr, renderer) {
  if (!loaded.has(nr)) {
    const entry = CATALOGUE[nr - 1];
    const asset = Promise.resolve(KINDS[entry.kind].load(entry, renderer));
    loaded.set(nr, asset);
    asset.catch(() => loaded.delete(nr)); // so that it can be tried again
  }
  return loaded.get(nr);
}

/** Sends shaders and textures to the graphics card, so nothing stutters when it is first drawn. */
export async function warmUp(renderer, root, camera, scene) {
  const textures = new Set();
  root.traverse((o) => {
    for (const mat of [o.material].flat()) for (const v of Object.values(mat ?? {})) if (v?.isTexture) textures.add(v);
  });
  for (const t of textures) {
    renderer.initTexture(t);
    await new Promise((next) => setTimeout(next));
  }
  await renderer.compileAsync(root, camera, scene);
}
