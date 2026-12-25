// The final boss fight: what is its own. The game itself is in src/core/, what happens in story.js, how it is meant in docs/final-boss.md.
import { firstOf } from "../progress.js";
import { createBelt } from "../items/belt.js";
import { createPlay } from "../core/play.js";
import { createStage, open } from "../core/stage.js";
import { address } from "./address.js";
import { loadCast } from "./cast.js";
import { createDragon } from "./dragon.js";
import { createGolem } from "./golem.js";
import { createLoadingMusic } from "./loading-music.js";
import { PIECES } from "./pieces.js";
import { createPlace } from "./place.js";
import { createRival } from "./rival.js";
import { createSound } from "./sound.js";
import { SCENERY, createStory } from "./story.js";

const tune = createLoadingMusic(`${import.meta.env.BASE_URL}loading/loading.mp3`);
const stage = createStage({ script: import.meta.url, onLoad: tune.warm });
const { scene, stock, step } = stage;

/** What only one part of the fight needs, by file. */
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
  const gltf = await stage.loader.loadAsync(address(`${path}.glb`));
  loaded[path] = gltf.scene;
  if (SETS[path]) stock.sort(gltf.scene, SETS[path]);
  return gltf;
}

const THINGS = ["bow", "arrow", "quiver", "hammer", "lantern", "rune", "pedestal"]; // what she carries, and the stones of the menu
const TIGHT = 1130 * 1024 * 1024; // bytes on the graphics card above which the open menu makes room for itself

async function start() {
  const [layout, times] = await Promise.all([stage.json("temple/layout.json"), stage.json("characters/clips.json")]);
  const names = [...new Set([...layout.pieces.map((p) => p.file), "gate-leaf", "fire-bowl", "icicle", "spike"])];
  const pictures = layout.textures ?? ["floor-court", "floor-court-normal", "floor-hall", "floor-hall-normal", "floor-snow", "floor-snow-normal", "backdrop", "sky-evening", "sky-morning", "emblem", "emblem-glow"];
  stage.expect(names.length + PIECES.length + THINGS.length + pictures.length + 5 + 140); // and about 140 pictures to unpack
  const sound = createSound(stage.camera, tune.ctx);
  const pieces = {};
  const textures = {};
  const things = Object.fromEntries(THINGS.map((name) => [name, load(`items/${name}`)]));
  /** The room can do without a piece of decoration, the fight cannot do without its ice. */
  const piece = async (folder, name) => {
    const gltf = await load(`${folder}/${name}`).catch((error) => (console.warn(`No ${name}:`, error.message), null));
    step(gltf && (pieces[name] = gltf.scene));
  };
  const [cast] = await Promise.all([
    loadCast({ scene, loader: stage.loader, items: things, load: (file) => load(`characters/${file}`), texture: (path) => stage.skin(address(path), SETS[path]), times, ready: step }),
    ...names.map((name) => piece("temple", name)),
    ...PIECES.map((name) => piece("effects", name)),
    ...Object.values(things).map(async (thing) => step(await thing)),
    ...pictures.map(async (name) => step((textures[name] = await stage.surface(address(`temple/${name}.webp`), SETS[`temple/${name}.webp`])))),
  ]);
  sound.start(); // comes when it comes

  const place = createPlace(stage.renderer, scene, { pieces, layout, textures });
  const belt = createBelt(new URLSearchParams(location.search).has("found") ? { found: { sword: 2 } } : {});
  const game = createPlay(stage, {
    name: "fight", cast, place, pieces, sound, belt, armed: true, dark: 1,
    models: (file) => loaded[file],
    onCold: (cold) => cold >= 2 && stock.keep("frozen"),
  });
  const { player, part } = game;
  const foes = { golem: createGolem(game, cast.golem, {}), rival: createRival(game, cast.rival, {}), dragon: createDragon(game, cast.dragon, { onDown() {} }) };
  const story = createStory(game, foes);
  let warm = 0; // s without any ice on her
  Object.assign(part, {
    story,
    foe: () => story.foe,
    foes: () => (story.foe?.alive ? [story.foe] : []),
    solid: () => story.solid,
    update(dt) {
      for (const one of Object.values(foes)) if (one.actor.root.visible) one.update(dt);
      game.fx.trail(cast.rival.edge);
    },
    after(real) {
      warm = player.cold < 2 ? warm + real : 0;
      if (warm > 4) stock.drop("frozen");
    },
    fire() {
      const near = Math.min(...place.bowls.map((b) => (b.fire > 0.3 ? Math.hypot(b.x - player.pos.x, b.z - player.pos.z) : 99)));
      return near < 7 ? 0.35 * (1 - near / 7) : 0;
    },
    wind: () => (place.inside ? 0.1 : 0.3),
    rests: () => (stock.bytes > TIGHT ? ["throne"] : []), // nobody sees it behind the menu
  });

  const begins = firstOf("fight"); // null: she comes here for the first time
  const first = begins ?? "golem";
  await stage.unpack(SCENERY[first]);
  story.begin(first, begins !== null);
  await game.open("boss", async () => tune.end());
  Object.assign(game, { foes });
}

open(start);
