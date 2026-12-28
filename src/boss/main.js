// The final boss fight: what is its own. The game itself is in src/core/, what happens in story.js, how it is meant in docs/final-boss.md.
import { firstOf } from "../progress.js";
import { createBelt } from "../items/belt.js";
import { createPlay } from "../core/play.js";
import { createStage, open, SOON } from "../core/stage.js";
import { loadSolids } from "../core/walk.js";
import { address } from "./address.js";
import { loadCast } from "./cast.js";
import { createDragon } from "./dragon.js";
import { createGolem } from "./golem.js";
import { PIECES } from "./pieces.js";
import { createPlace } from "./place.js";
import { createRival } from "./rival.js";
import { createSound } from "./sound.js";
import { SCENERY, createStory } from "./story.js";

const stage = createStage({ script: import.meta.url, light: { half: 11, far: 50, soft: 0.03, place: { middle: [0, 2, -2], half: 36 } } });
const { stock } = stage;

/** What only one part of the fight needs, by file. */
const SETS = Object.fromEntries(
  Object.entries({
    [SOON]: [...["body", "band", "tunic", "trousers", "boots"].map((part) => `characters/heroine-ice-${part}.webp`), "characters/fox-ice.webp", ...PIECES.filter((name) => name !== "frost-puff").map((name) => `effects/${name}`), "temple/spike", "temple/icicle", "items/arrow"],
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
const load = async (path) => (loaded[path] = await stage.load(address(`${path}.glb`), SETS[path]));

const THINGS = ["bow", "arrow", "quiver", "hammer", "lantern", "rune", "pedestal"]; // what she carries, and the stones of the menu
const TIGHT = 1130 * 1024 * 1024; // bytes on the graphics card above which the open menu makes room for itself

async function start() {
  const [layout, times] = await Promise.all([stage.json("temple/layout.json"), stage.json("characters/clips.json")]);
  const names = [...new Set([...layout.pieces.map((p) => p.file), "gate-leaf", "fire-bowl", "icicle", "spike"])];
  const pictures = layout.textures ?? ["floor-court", "floor-court-normal", "floor-hall", "floor-hall-normal", "floor-snow", "floor-snow-normal", "backdrop", "sky-evening", "sky-morning", "emblem", "emblem-glow"];
  const begins = firstOf("fight"); // null: she comes here for the first time
  const first = begins ?? "golem";
  const seen = SCENERY[first].filter((set) => set !== "fox"); // the story asks for all of them, but she arrives on two legs
  stock.expect(seen);
  const sound = createSound(stage.camera, stage.sky.ctx);
  const pieces = {};
  const textures = {};
  const things = Object.fromEntries(THINGS.map((name) => [name, load(`items/${name}`)]));
  /** The room can do without a piece of decoration, the fight cannot do without its ice. */
  const piece = async (folder, name) => {
    const model = await load(`${folder}/${name}`).catch((error) => (console.warn(`No ${name}:`, error.message), null));
    if (model) pieces[name] = model;
  };
  const [cast, solids] = await Promise.all([
    loadCast({ stage, items: things, load: (file) => load(`characters/${file}`), texture: (path) => stage.skin(address(path), SETS[path]), times }),
    loadSolids(stage.scene),
    ...names.map((name) => piece("temple", name)),
    ...PIECES.map((name) => piece("effects", name)),
    ...Object.values(things),
    ...pictures.map(async (name) => (textures[name] = await stage.surface(address(`temple/${name}.webp`), SETS[`temple/${name}.webp`]))),
  ]);
  sound.start(); // comes when it comes

  const place = createPlace(stage, { pieces, layout, textures, solids });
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
      for (const one of Object.values(foes)) if (one.actor.seen) one.update(dt);
      game.fx.trail(cast.rival.edge);
    },
    after(real) {
      warm = player.cold < 2 ? warm + real : 0;
      if (warm > 4) stock.drop("frozen");
    },
    fires: () => place.bowls,
    wind: () => (place.inside ? 0.1 : 0.3),
    rests: () => (stock.bytes > TIGHT ? ["throne"] : []), // nobody sees it behind the menu
  });

  await stage.unpack(seen);
  await game.open("boss", { high: 0.5, begin: () => story.begin(first, begins !== null) }); // from higher up one would see that nothing lies beyond the walls
  Object.assign(game, { foes });
}

open(start);
