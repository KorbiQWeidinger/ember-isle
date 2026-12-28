// The opening: the woods, the town, its people. What is its own; the game itself is in src/core/. How it is meant: docs/town.md.
import { createActor } from "../boss/actor.js";
import { address } from "../boss/address.js";
import { loadCast } from "../boss/cast.js";
import { PIECES } from "../boss/pieces.js";
import { createSound } from "../boss/sound.js";
import { CreateGround, CreatePlane } from "../core/babylon.js";
import { clamp, colour, flat } from "../core/numbers.js";
import { createPlay } from "../core/play.js";
import { surface, twin } from "../core/shade.js";
import { find } from "../core/space.js";
import { createCinema } from "../core/cinema.js";
import { createStage, open, SOON } from "../core/stage.js";
import { createVoice } from "../core/voice.js";
import { loadSolids } from "../core/walk.js";
import { createWords } from "../core/words.js";
import { createBelt } from "../items/belt.js";
import { firstOf, marks, otherOf } from "../progress.js";
import { ascend } from "../sky/sky.js";
import { openKit, pattern } from "./kit.js";
import lines from "./lines.json";
import { floorAt } from "./levels.js";
import { createCats } from "./cats.js";
import { createDawn, loadDawn } from "./dawn.js";
import { createFirst } from "./first.js";
import knock from "./knock.mp3?url";
import { smiling } from "./smile.js";
import { createMorning } from "./morning.js";
import { createPeople } from "./people.js";
import { createPlace } from "./place.js";
import { RIDGE } from "./plan.js";
import { SC001 } from "./SC001.js";
import { SC002 } from "./SC002.js";
import { SC003 } from "./SC003.js";
import { createStory } from "./story.js";
import { createWolves } from "./wolves.js";

const stage = createStage({ script: import.meta.url, light: { half: 15, far: 60, soft: 0.035, place: { middle: [0, 2, 0], half: 36 } }, sees: 600, bloom: [1.1, 0.9] });
const { scene, camera, stock } = stage;
const town = (path) => `${import.meta.env.BASE_URL}town/${path}`;
const NIGHT = "night"; // the pictures of her nightclothes, "props": what is not needed before somebody plays, see stock.js
const CROWD = ["people-1", "people-2", "people-3", "korbi", "ferenc"];
/** The sheets with the pieces of the town, and what they belong to on the graphics card. */
const SHEETS = {
  "house-1": "rooms", "house-2": "town", plants: "town", trees: "town", indoors: "town", outdoors: "town", rooms: "rooms",
  "gorge-inn": "gorge", "gorge-hall": "gorge", "gorge-mill": "gorge", "gorge-rocks": "gorge", "gorge-bridge": "gorge", "gorge-floor": "gorge", "gorge-things": "gorge", "bell-gate": "town",
  "healer-props": "props", "morning-props": "props", "bedroom-props": "props", "cottage-props": "props",
};

/** What Ylvi has on her wall and in the frame: flat pictures, in m. The portrait lies in Meshy's frame, which leans back. */
const PAPERS = {
  map: { size: [0.93, 0.8] },
  drawing: { size: [0.45, 0.6] },
  portrait: { size: [0.182, 0.288], at: [0, 0.18, 0.031], lean: -0.473 },
};

/** The spoken lines by name, and what else is heard in the sequences. */
const VOICES = Object.fromEntries(Object.entries(import.meta.glob(["./voices/*.mp3", "./SC003/SC003_*.mp3"], { eager: true, import: "default", query: "?url" })).map(([file, url]) => [file.split("/").pop().slice(0, -4), url]));
const SOUNDS = import.meta.glob(["./SC00*/*.mp3", "!./SC003/SC003_*.mp3"], { eager: true, import: "default", query: "?url" });
const HOUSE = /SC003|mortar|room/; // of those, what one hears in Oruun's house on any day
/** What of all this one may hear as soon as a chapter begins: that is waited for. The rest comes while somebody plays. */
const HEARD = { dawn: /SC001/, first: /SC003|mortar|room/, wake: /^(wake|pro|town-knock)/, town: /^(home|item)/, feast: /^feast/, attack: /^att/, doors: /^(att|safe)/, ember: /^(att|safe|fox)/, morning: /^morn/ };
/** Shut during these chapters, for the wolves need the space. The opening does not see the rooms either: they come when it is over. */
const SHUT = ["dawn", "feast", "attack", "doors", "ember"];
/** Which pictures a chapter begins with. The memory at the inn fetches Korbi and Sabri itself, who returns after the last fight. */
const SCENERY = { dawn: ["dawn", "above"], first: ["props"], wake: ["props"], town: [], morning: ["fox-ice"] };
const sceneryOf = (chapter) => SCENERY[chapter] ?? ["wolves", "frozen", "fox-ice"];

async function start() {
  const first = firstOf("town") ?? "wake";
  const other = otherOf("town");
  const base = import.meta.env.BASE_URL;
  const sound = createSound(camera, stage.sky.ctx);
  const words = createWords();
  const voice = createVoice(sound, { ...VOICES, "town-knock": knock }, words);
  const opening = [first, other].includes("dawn") && loadDawn(stage, base); // only who begins sees it
  const asleep = opening || (first === "first" && !marks.get("dressed")); // then she still wears her nightclothes
  const heard = Object.entries(SOUNDS).filter(([file]) => opening || HOUSE.test(file)).map(([file, url]) => [file.slice(2, -4), url]);
  /** Fetches what one may hear at the beginning, or all the rest. */
  const hear = (soon) => {
    const now = (id) => [first, other].some((chapter) => HEARD[chapter]?.test(id)) === soon;
    return Promise.all([voice.load(now), ...heard.filter(([id]) => now(id)).map(([id, url]) => sound.loadLine(id, url))]);
  };
  stock.expect(["town", "gorge", ...(SHUT.includes(first) ? [] : ["rooms"]), ...sceneryOf(first), ...(asleep && first === "first" ? [NIGHT] : [])]);
  const audio = hear(true).then(() => first === "dawn" && sound.unpack("SC001/")); // the other sequences follow while it plays
  const times = await stage.json("characters/clips.json");
  const loaded = {}; // what the menu shows, by file
  const show = async (file, set) => (loaded[file] = await stage.load(address(`${file}.glb`), set));
  // How she and the fox look in the cold: until the attack nobody sees that
  const setOf = (path) => (/-frozen/.test(path) ? "frozen" : /(fox|heroine)-ice/.test(path) ? "fox-ice" : "always");
  const pieces = {};
  const people = {}; // name -> the sheet they are on
  let pole; // Berta's
  const [cast, solids, rival, wolf, cat, sheets, meadow, earth, planks, morning, ...late] = await Promise.all([
    loadCast({ stage, load: (file) => show(`characters/${file}`), texture: (path) => stage.skin(address(path), setOf(path)), times, who: ["hero", "fox"], night: asleep ? NIGHT : null }),
    loadSolids(scene),
    stage.load(address("characters/rival.glb"), "sabri"),
    stage.load(town("wolf.glb"), "wolves"),
    stage.load(town("cat.glb"), "props"),
    Promise.all(Object.entries(SHEETS).map(([name, set]) => stage.load(town(`${name}.glb`), set))),
    ...["meadow", "earth", "planks"].map((name) => stage.surface(town(`${name}.webp`))),
    ...["morning", ...Object.keys(PAPERS)].map((name) => stage.surface(town(`${name}.webp`), "props")),
    stage.surface(address("temple/backdrop.webp")),
    stage.skin(town("wolf-white.webp"), "wolves"),
    stage.skin(address("characters/rival-ember.webp"), "memory"),
    ...PIECES.map(async (name) => (pieces[name] = await stage.load(address(`effects/${name}.glb`), /^ice/.test(name) ? SOON : undefined))),
    ...["rune", "pedestal"].map((name) => show(`items/${name}`, "menu")),
    ...["spike", "icicle"].map(async (name) => (pieces[name] = await stage.load(address(`temple/${name}.glb`), SOON))),
    ...CROWD.map(async (name) => {
      const sheet = await stage.load(town(`${name}.glb`), name === "korbi" ? "memory" : undefined);
      for (const move of sheet.moves) people[move.name.split("|")[0]] = sheet;
      pole ??= find(sheet.root, "pole_0");
    }),
  ]);
  const rest = Promise.all([sound.start(), audio.then(() => hear(false))]); // comes when it comes
  loaded["effects/ice-cluster"] = pieces["ice-cluster"];
  stock.keep("town");
  stock.keep("gorge"); // away only while the memory at the inn table plays
  /** One more body. Sabri as she was before the ice, for the memory, is the rival in other colours. */
  function make(id) {
    if (id !== "sabri") return people[id].copy(id);
    const red = rival.copy();
    for (const mesh of red.meshes) (mesh.material = twin(mesh.material, "sabri")).albedoTexture = ember;
    return red;
  }

  const papers = late.splice(0, Object.keys(PAPERS).length);
  const [sky, white, ember] = late;
  await stage.rest();
  const kit = openKit(sheets);
  const boards = CreateGround("floor", { width: 2.5, height: 2.5 }, scene);
  boards.material = surface("planks", scene, { picture: planks, rough: 0.85 });
  kit.floor = [pattern(boards)];
  const view = CreatePlane("view", { width: 2, height: 1.65 }, scene); // what one sees out of her window: the town itself, on the morning of the opening
  view.material = surface("view", scene, { picture: morning, unlit: true, backFaceCulling: false, fogEnabled: false });
  kit.view = [pattern(view)];
  for (const [i, [name, { size: [width, height], at = [0, 0, 0], lean = 0 }]] of Object.entries(PAPERS).entries()) {
    const paper = CreatePlane(name, { width, height }, scene);
    paper.material = surface(name, scene, { picture: papers[i], rough: 0.95, backFaceCulling: false });
    paper.position.set(...at);
    paper.rotation.x = lean;
    kit[name] = [pattern(paper)];
  }
  for (const piece of ["wall-window", "hearth", "lamp"]) kit[piece][0].material.emissiveColor = colour(0xffb070); // firelight
  const place = await createPlace(stage, { kit, flake: pieces["frost-puff"], textures: { meadow, earth, sky }, solids });
  // The belt of the final fight, still empty: in the menu what she has not been given yet lies in ice
  const belt = createBelt({ key: null, found: {} });
  const game = createPlay(stage, { name: "town", cast, place, pieces, sound, words, belt, models: (file) => loaded[file] });
  const { player, cam, input, part } = game;
  const scenes = Object.fromEntries([...new Set(lines.map((l) => l.id.split("-")[0]))].map((name) => [name, lines.filter((l) => l.id.startsWith(`${name}-`))]));
  cast.hero.lend(place.inHand);
  await stage.rest();
  const crowd = createPeople(stage, { make, scenes, place, voice, pole });
  await stage.rest();
  const cats = createCats(stage, () => cat.copy());
  const wolves = createWolves(game, stage, () => wolf.copy(), white);
  const { root, meshes, moves } = rival.copy();
  const sabri = createActor(root, moves);
  stage.light.shade(meshes);
  sabri.root.position.set(RIDGE.x, RIDGE.y, RIDGE.z);
  sabri.seen = false;
  const can = { sword: false, fox: false }; // both come in the course of the story
  Object.assign(game, {
    crowd, cats, wolves, voice, lines, can,
    sabri: { show: (on) => (sabri.seen = on) },
    become: false, // she turns into the fox without being asked
    /** What she wears: day or night. */
    dress(name) {
      stock[name === "night" ? "keep" : "drop"](NIGHT);
      cast.hero.dress(name);
      hang(name === "day");
    },
  });
  /** Her day clothes are on her or on their rack. */
  function hang(worn) {
    game.clothes.worn = worn;
    place.houses.hide(SC003.clothes.on, worn, "worn");
    place.houses.hide(SC003.clothes.off, !worn, "worn");
  }
  hang(true);
  const cinema = createCinema(camera, cam, { sound, say: (line) => voice.say(line), hush: () => voice.stop() });
  await stage.rest();
  const dawn = opening && createDawn(stage, Object.assign(game, { crowd }), await opening, make("jory"), SC001);
  Object.assign(game, { cinema, dawn });
  game.morning = dawn && createMorning(stage, game, kit, SC002);
  game.smile = smiling(crowd.find("halvard").actor.model);
  game.first = createFirst(game);
  const story = createStory(game, () => ascend(`${import.meta.env.BASE_URL}fight/`));

  // Through a door: dark, the other side, light again
  const DOOR = 0.24; // s for each half
  let passage = null; // { to, at, turn, time, there }
  let held = null; // { yaw, x, y }: the stick still means what it meant before the door, until it is let go
  function pass(dt) {
    const { houses } = place;
    if (!passage && !story.watching && !houses.shut) {
      const door = houses.crossing(player.pos, player.heading);
      if (door && player.speed > 0.4 && game.first.lets(door)) {
        passage = { ...door, time: 0, there: false };
        sound.play("gate-open", { volume: 0.18, rate: 1.9 });
      }
    }
    if (!passage) return 0;
    passage.time += dt;
    if (!passage.there && passage.time >= DOOR) {
      passage.there = true;
      const { to, at, turn } = passage;
      houses.enter(to);
      player.place(at.x, at.z, turn);
      houses.arrive(player.pos);
      held = { yaw: cam.yaw, x: 0, y: 0 };
      cam.place(player, to ? 0 : undefined);
    }
    const dark = passage.there ? 1 - (passage.time - DOOR * 1.4) / DOOR : passage.time / DOOR;
    if (passage.there && dark <= 0) passage = null;
    return clamp(dark, 0, 1);
  }

  // Somewhere in the rocks she may get stuck. Whoever pushes and gets nowhere for a while is put back where she last stood on a path
  const caught = { x: 0, z: 0, time: 0, path: null };
  function free(dt) {
    const { x, z } = player.pos;
    const wild = !place.houses.inside && Math.abs(player.ground - floorAt(x, z)) > 0.3;
    if (!wild) caught.path = { x, z };
    if (!wild || story.watching || flat(caught, player.pos) > 1.5) Object.assign(caught, { x, z, time: 0 });
    else if (player.speed > 0.4) caught.time += dt;
    if (caught.time < 5 || !caught.path) return;
    player.place(caught.path.x, caught.path.z, player.heading);
    cam.place(player);
  }

  let heeds = { x: 0, y: 0, turn: 0 }; // what the player wants right now
  let door = 0; // how dark it is on the way through one
  Object.assign(part, {
    story,
    foe: () => wolves.nearest(),
    foes: () => (can.sword && !story.watching ? wolves.alive : []),
    solid: () => [...crowd.solid, ...cats.solid],
    partner: () => crowd.partner,
    before(real) {
      if (can.sword && !belt.strength("sword")) belt.find("sword", 2);
      voice.update(real);
    },
    /** What she cannot do yet, she does not do. */
    may(wishes) {
      heeds = wishes;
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
      free(dt);
      wolves.update(dt);
      if (!place.furnished && stock.has("props")) place.furnish();
      if (place.furnished) cats.update(dt, cinema.focus ?? player.pos);
      if (place.houses.inside) place.houses.breathe(dt);
      if (story.chapter === "first" || story.chapter === "town") game.first.update(dt, heeds);
      crowd.update(dt, cinema.focus ? { pos: cinema.focus, ground: 0 } : player);
      if (cinema.running) (cinema.running === SC002 ? game.morning : game.dawn)?.update(dt, cinema.time);
      if (sabri.seen) sabri.update(dt, 0);
    },
    after: (real) => crowd.clear(real, camera, player, story.watching),
    shade: () => Math.max(door, game.first.dark),
    shines: (spot) => game.first.shines(spot),
    focus: () => (place.houses.inside ? null : cinema.focus) ?? player.pos,
    filming: () => Boolean(cinema.running),
    fires: () => place.crackles,
    wind: () => (place.houses.inside ? 0.05 : 0.16),
    rests: () => ["town", "gorge", "rooms"], // nobody sees them behind the menu, and a phone needs the room
  });

  function unpack(chapter) {
    stock[SHUT.includes(chapter) ? "drop" : "keep"]("rooms");
    return stage.unpack([...sceneryOf(chapter), ...(asleep && chapter === "first" ? [NIGHT] : [])]);
  }
  await Promise.all([unpack(first), audio]);
  await game.open("town", {
    lands: first !== "dawn", asks: other !== null,
    async begin() {
      const now = firstOf("town") ?? "wake";
      if (now !== first) await unpack(now);
      if (now !== "dawn" && game.dawn) game.dawn = game.dawn.end() ?? null;
      if (now === "dawn") for (const there of [audio, rest]) there.then(() => sound.unpack("SC00"));
      story.begin(now);
      return now === "dawn" && { dive: "opening", begins: (lead) => cinema.cue(SC001, lead) };
    },
  });
  if (!game.dawn) stock.keep("props"); // only now that the start screen has given back its room, the opening fetches them itself
}

open(start);
