// The game itself, the same in the town and in the final fight: the heroine and what she carries, her blows, the camera, the effects, the
// menu, and what happens in one moment. What only one part has, its people, enemies and story, comes from that part: see `part`.
import { createEffects } from "../boss/effects.js";
import { createHazards } from "../boss/foe.js";
import { land } from "../boss/hit.js";
import { createInput } from "../boss/input.js";
import { createPlayer } from "../boss/player.js";
import { SLOW } from "../items/ring.js";
import { createClothes } from "../items/clothes.js";
import { createMenu } from "../menu/menu.js";
import { layMenu } from "../menu/page.js";
import { keeper } from "../progress.js";
import { loadArrival } from "./arrival.js";
import { Vector3 } from "./babylon.js";
import { note } from "./page/debug.js";
import { createCamera } from "./camera.js";
import { crackle } from "./crackle.js";
import { clamp } from "./numbers.js";
import { eyeAxis } from "./space.js";
import { createSpots } from "./spots.js";
import { SOON } from "./stage.js";
import { createThings } from "./things.js";
import { createWords } from "./words.js";

const $ = (id) => document.getElementById(id);
layMenu();

/**
 * name: of this part, see progress.js. cast: from loadCast(). pieces: name -> model of the effects. models(file): a loaded model, for
 * the menu. words: from words.js, if somebody needs them earlier. belt: what she has. armed: with all four things and not only the sword. dark: how dark it is at first, 0 to 1.
 *
 * Returns the game. Its `part` is filled by the page before the first step:
 *   story: { chapter, watching, update(dt, wishes) }
 *   foe(): whom she turns to when she strikes, or null       foes(): those she can fight now
 *   solid(): rounds she cannot walk through, or undefined    partner(): whom she talks to, or null
 *   may(wishes): what of it she can do now                   yaw(): where the stick points from, or undefined
 *   free(): she may act                                      before(real): ahead of the story
 *   update(dt, real): everybody else                         after(real): when the camera stands
 *   shade(): darkness on top of the story's, 0 to 1          wind(): how loud, 0 to 1
 *   fires(): audible fires with positions, strengths and ranges, or the fight bowls
 *   focus(): the place that has the light and the most detail, where it is not hers
 *   filming(): a sequence runs, and there is no menu
 *   shines(spot): how much something she can use shines by itself, 0 to 1
 *   rests(): sets of pictures that may go while the menu is open
 */
export function createPlay(stage, { name, cast, place, pieces, sound, models, belt, armed = false, dark = 0, onCold, words = createWords() }) {
  const { scene, camera, light, stock } = stage;
  const inspect = new URLSearchParams(location.search).has("inspect");
  const fx = createEffects(scene, pieces, light);
  if (place.floor) fx.pieces.floor = (x, z) => place.floor(x, z);
  const keep = keeper(name);
  const clothes = createClothes();
  const spots = createSpots(camera, words); // what she can look at, see spots.js
  const veil = { dark, tint: "", shown: -1 }; // tint: another colour than the dark one, as CSS writes it
  let standstill = 0; // s of near standstill at the moment of a hit
  const part = {
    foe: () => null, foes: () => [], solid: () => undefined, partner: () => null, yaw: () => undefined, before() {}, update() {}, after() {}, shade: () => 0,
    may: (wishes) => (part.story.watching ? { x: 0, y: 0 } : wishes), free: () => !part.story.watching, fires: () => [], wind: () => 0, rests: () => [], focus: () => player.pos, filming: () => false, shines: () => 0,
  };
  const things = !armed ? null : createThings({
    stage, belt, models, fx, sound, place,
    onHit(through, at) {
      standstill = through ? 0.05 : 0;
      shake(through ? 0.3 : 0.08, at);
    },
  });
  const ring = things ? things.ring : { open: false, visible: false };
  const here = things ? things.here : () => true;
  const chooses = () => things && belt.slots.filter((id) => id && belt.strength(id)).length > 1;
  const input = createInput(stage.canvas, { ring, her: () => (chooses() ? whereSheIs() : null) });
  const { rumble } = input;
  const cam = createCamera(camera, place);
  const shake = (power, at) => cam.shake(power, at);
  const player = createPlayer({ ...cast, arrows: things?.arrows, view: (into) => eyeAxis(camera, 2, into).negateInPlace(), place, fx, sound, rumble, onCold });
  things?.give(player, input);
  const hazards = createHazards({ player, fx, sound, shake });

  /** Her blow comes to its point: whoever is in reach feels it. */
  function onLand(blow) {
    for (const foe of part.foes()) {
      if (!foe.inReach(player.pos, player.heading, blow.reach)) continue;
      const away = ({ x, z }) => Math.hypot(x - player.pos.x, z - player.pos.z);
      const [near] = foe.solid().sort((a, b) => away(a) - away(b));
      const d = away(near) || 1;
      const [x, z] = [(player.pos.x - near.x) / d, (player.pos.z - near.z) / d];
      const high = Math.min(player.form === "hero" ? 0.95 : 0.6, foe.high * 0.75);
      const at = new Vector3(near.x + x * near.r * 0.8, player.pos.y + high, near.z + z * near.r * 0.8);
      if (blow.staggers && !foe.open) foe.stagger?.();
      const damage = (player.form === "fox" && foe.melts) || blow.damage;
      const through = foe.hurt(damage * (foe.open ? 1 : (blow.breaks ?? 1)), at);
      standstill = land({ fx, sound, shake, rumble }, { at, away: { x, z }, through, damage: blow.damage });
    }
  }

  // ---- The menu
  const middle = new Vector3();
  /** Where she is on the screen, or null while she is not herself or cannot move. */
  function whereSheIs() {
    if (menu.open || part.story.watching || player.frozen || player.down || player.form !== "hero") return null;
    middle.set(player.pos.x, player.ground + player.pos.y + 0.7, player.pos.z);
    Vector3.TransformCoordinatesToRef(middle, scene.getTransformMatrix(), middle);
    const high = (1.5 * innerHeight) / (2 * Math.tan(camera.fov / 2) * Vector3.Distance(camera.position, player.pos));
    return { x: (middle.x + 1) * 0.5 * innerWidth, y: (1 - middle.y) * 0.5 * innerHeight, r: clamp(high * 0.42, 34, 90) };
  }
  const menu = createMenu({
    scene, eye: camera, finish: stage.finish, belt, clothes, words, models: (file) => (file.startsWith("clothes/") ? cast.hero.garment(file.slice(8)) : models(file)), here, sound,
    ready: () => stock.has("menu"),
    /** May the menu go? First everything of the world has to be back. */
    leave() {
      if (!stock.resting) return true;
      stock.giveBack("menu");
      things?.carry(false);
      stock.wake();
      return !stock.missing;
    },
    device: () => input.device,
    hero() {
      const one = cast[player.form];
      return { root: one.actor.root, rest: () => one.actor.stop(0.05), update: (dt) => one.update(dt, 0, null) };
    },
    onClose() {
      stock.giveBack("menu");
      sound.hush(false);
      $("ember").hidden = false;
    },
  });
  stage.onResize(() => menu.arrange());
  /** page: items, clothes or controls. */
  function pause(page = "items") {
    if (menu.open) return;
    if (ring.open) ring.cancel();
    sound.hush(true);
    $("ember").hidden = true;
    menu.show(page);
    for (const set of part.rests()) stock.rest(set);
    stock.borrow("menu");
    document.exitPointerLock?.();
  }
  $("ember").addEventListener("click", () => pause());
  let running = false;
  let arrival = null; // while the camera comes down to her, see arrival.js
  /** Nobody looks at the page. While it is still loading, the menu waits until the game is there. */
  const leaves = () => running && document.hidden && !inspect && !part.filming() && pause();
  document.addEventListener("visibilitychange", leaves);

  const game = {
    // For the parts, and for tools/ as window.boss and window.town
    Vector3, canvas: stage.canvas, engine: stage.engine, scene, camera, stock, cast, place, fx, sound, belt, clothes, words, spots, input, cam, rumble, shake, player, hazards, menu, veil, pause, part, inspect,
    ...(things && { ring, arrows: things.arrows }),
    lent: null, // what the story has given her to carry, instead of what is on her belt

    /** One moment of the world. */
    step(real) {
      const { story } = part;
      const wishes = input.read(real);
      const foe = part.foe();
      if (!menu.leaving) things?.carry(menu.open || ring.open, Boolean(player.bow && foe?.alive && foe.canFly));
      const hand = game.lent ?? belt.hand;
      cast.hero.hold(hand, here(hand));
      if (!things) player.hold(hand, Math.max(1, belt.strength(hand)));
      words.update(real, menu.open || part.filming());
      if (menu.open) return menu.update(real, wishes);
      if (wishes.pause && !part.filming()) return pause();
      things?.update(real, wishes, { player, foe, able: () => Boolean(whereSheIs()) });
      $("ember").classList.toggle("on", input.device === "touch" && !part.filming());
      $("ember").classList.toggle("fight", Boolean(foe?.alive) || ring.open);
      const dt = real * (standstill > 0 ? 0.07 : 1) * (ring.open ? SLOW : 1) * (arrival?.pace ?? 1);
      standstill -= real;
      part.before(real);
      story.update(dt, wishes);
      keep?.(story.chapter);
      for (const who in cast) if ("voice" in cast[who]) cast[who].voice = sound.voiceOf(who); // their lips
      const now = part.foe();
      spots.update(real, player, { able: !story.watching && !player.airborne && part.shade() === 0, pressed: wishes.use, more: part.shines });
      const may = part.may(wishes);
      if (spots.chosen) may.jump = may.strike = false; // the same key
      player.update(dt, may, part.yaw() ?? cam.yaw, { foe: now, solid: part.solid(), free: part.free(), onLand });
      part.update(dt, real);
      things?.arrows.update(dt, now);
      hazards.update(dt);
      fx.update(dt);
      cam.update(real, { player, foes: part.foes(), partner: part.partner(), input: wishes });
      if (arrival && !arrival.update(real)) arrival = null;
      part.after(real);
      spots.show(input.device);
      place.update(dt, camera, part.focus(), fx.pieces);
      fx.pieces.flush(dt);
      sound.loop("fire", crackle(player.pos, part.fires()));
      sound.loop("wind", part.wind());
      sound.update();
    },
    draw() {
      const now = Math.max(veil.dark, part.shade());
      if (now !== veil.shown) $("veil").style.opacity = veil.shown = now;
      if ($("veil").style.background !== veil.tint) $("veil").style.background = veil.tint;
      scene.render();
    },
    /**
     * The first moment, with everything that comes later already on the graphics card. Then the clock runs, or tools/ turn it.
     * begin(): sets the chapter up, and says how the bird comes down to it: { dive, begins }, see sky.dive().
     * lands: she may come down as in arrival.js, from so high. asks: which chapter it is one knows only when somebody has chosen.
     */
    async open(window_, { begin, lands = true, high, asks = false }) {
      const down = lands && (!inspect || new URLSearchParams(location.search).has("arrive")) && loadArrival(stage, high);
      let above = null;
      let how = null;
      /** The chapter sets itself up, and is light, before anybody looks. */
      async function set() {
        how = { dive: "home", ...(await begin()) };
        if (how.dive !== "home") above = above?.leave() ?? null;
        game.step(1 / 60);
        if (above) for (let i = 0; i < 90 && !place.houses?.inside && (i < 10 || veil.dark > 0); i++) game.step(1 / 30);
      }
      await stage.warm(async () => {
        await menu.warm();
        above = (await down) || null;
        await (asks ? game.step(1 / 60) : set());
      }, game.draw);
      if (asks) {
        await stage.sky.choice();
        await set();
      }
      if (above) arrival = place.houses?.inside ? (above.leave(), null) : above;
      game.draw();
      note(`drawn once, pictures ${Math.round(stock.bytes / 2 ** 20)} MiB`);
      if (!inspect) await stage.sky.dive(how.dive, how.begins);
      stock.keep(SOON);
      if (inspect) window[window_] = Object.assign(game, { story: part.story });
      else {
        input.read(0); // what was pressed on the start screen is no wish of hers
        stage.run(game.step, game.draw);
      }
      stage.sky.clear(inspect);
      running = true;
      leaves();
    },
  };
  return game;
}
