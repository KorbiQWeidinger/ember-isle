// The game itself, the same in the town and in the final fight: the heroine and what she carries, her blows, the camera, the effects, the
// menu, and what happens in one moment. What only one part has, its people, enemies and story, comes from that part: see `part`.
import * as THREE from "three";
import { createEffects } from "../boss/effects.js";
import { createHazards } from "../boss/foe.js";
import { land } from "../boss/hit.js";
import { createInput } from "../boss/input.js";
import { createPlayer } from "../boss/player.js";
import { SLOW } from "../items/ring.js";
import { createMenu } from "../menu/menu.js";
import { layMenu } from "../menu/page.js";
import { keeper } from "../progress.js";
import { createCamera } from "./camera.js";
import { crackle } from "./crackle.js";
import { createThings } from "./things.js";

const $ = (id) => document.getElementById(id);
const { clamp, degToRad } = THREE.MathUtils;
layMenu();

/**
 * name: of this part, see progress.js. cast: from loadCast(). pieces: name -> model of the effects. models(file): a loaded model, for
 * the menu. belt: what she has. armed: with all four things and not only the sword. dark: how dark it is at first, 0 to 1.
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
 *   rests(): sets of pictures that may go while the menu is open
 */
export function createPlay(stage, { name, cast, place, pieces, sound, models, belt, armed = false, dark = 0, onCold }) {
  const { renderer, scene, camera, world, over, stock } = stage;
  const inspect = new URLSearchParams(location.search).has("inspect");
  const fx = createEffects(scene, pieces);
  if (place.floor) fx.pieces.floor = (x, z) => place.floor(x, z);
  const keep = inspect ? null : keeper(name);
  const veil = { dark, shown: -1 };
  let standstill = 0; // s of near standstill at the moment of a hit
  const part = {
    foe: () => null, foes: () => [], solid: () => undefined, partner: () => null, yaw: () => undefined, before() {}, update() {}, after() {}, shade: () => 0,
    may: (wishes) => (part.story.watching ? { x: 0, y: 0 } : wishes), free: () => !part.story.watching, fires: () => [], wind: () => 0, rests: () => [],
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
  const input = createInput(renderer.domElement, { ring, her: () => (chooses() ? whereSheIs() : null) });
  const { rumble } = input;
  const cam = createCamera(camera, place);
  const shake = (power, at) => cam.shake(power, at);
  const player = createPlayer({ ...cast, arrows: things?.arrows, view: (into) => camera.getWorldDirection(into), place, fx, sound, rumble, onCold });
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
      const at = new THREE.Vector3(near.x + x * near.r * 0.8, player.pos.y + high, near.z + z * near.r * 0.8);
      if (blow.staggers && !foe.open) foe.stagger?.();
      const damage = (player.form === "fox" && foe.melts) || blow.damage;
      const through = foe.hurt(damage * (foe.open ? 1 : (blow.breaks ?? 1)), at);
      standstill = land({ fx, sound, shake, rumble }, { at, away: { x, z }, through, damage: blow.damage });
    }
  }

  // ---- The menu
  const middle = new THREE.Vector3();
  /** Where she is on the screen, or null while she is not herself or cannot move. */
  function whereSheIs() {
    if (menu.open || part.story.watching || player.frozen || player.down || player.form !== "hero") return null;
    middle.set(player.pos.x, player.ground + player.pos.y + 0.7, player.pos.z).project(camera);
    const high = (1.5 * innerHeight) / (2 * Math.tan(degToRad(camera.fov / 2)) * camera.position.distanceTo(player.pos));
    return { x: (middle.x + 1) * 0.5 * innerWidth, y: (1 - middle.y) * 0.5 * innerHeight, r: clamp(high * 0.42, 34, 90) };
  }
  const menu = createMenu({
    renderer, belt, models, here, sound,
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
      world.scene = scene;
      world.camera = camera;
      sound.hush(false);
      $("ember").hidden = false;
    },
  });
  stage.onResize(() => menu.arrange());
  function pause() {
    if (menu.open) return;
    if (ring.open) ring.cancel();
    sound.hush(true);
    $("ember").hidden = true;
    menu.show(scene, camera);
    for (const set of part.rests()) stock.rest(set);
    stock.borrow("menu");
    world.scene = menu.scene;
    world.camera = menu.camera;
    document.exitPointerLock?.();
  }
  $("ember").addEventListener("click", pause);
  document.addEventListener("visibilitychange", () => document.hidden && !inspect && pause());

  const game = {
    // For the parts, and for tools/ as window.boss and window.town
    THREE, renderer, scene, camera, composer: stage.composer, stock, cast, place, fx, sound, belt, input, cam, rumble, shake, player, hazards, menu, veil, pause, part, inspect,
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
      if (menu.open) return menu.update(real, wishes);
      if (wishes.pause) return pause();
      things?.update(real, wishes, { player, foe, able: () => Boolean(whereSheIs()) });
      $("ember").classList.toggle("on", input.device === "touch");
      $("ember").classList.toggle("fight", Boolean(foe?.alive) || ring.open);
      const dt = real * (standstill > 0 ? 0.07 : 1) * (ring.open ? SLOW : 1);
      standstill -= real;
      part.before(real);
      story.update(dt, wishes);
      keep?.(story.chapter);
      for (const who in cast) if ("voice" in cast[who]) cast[who].voice = sound.voiceOf(who); // their lips
      const now = part.foe();
      player.update(dt, part.may(wishes), part.yaw() ?? cam.yaw, { foe: now, solid: part.solid(), free: part.free(), onLand });
      part.update(dt, real);
      things?.arrows.update(dt, now);
      hazards.update(dt);
      fx.update(dt);
      cam.update(real, { player, foes: part.foes(), partner: part.partner(), input: wishes });
      part.after(real);
      place.update(dt, camera, player.pos, fx.pieces);
      fx.pieces.flush(dt);
      sound.loop("fire", crackle(player.pos, part.fires()));
      sound.loop("wind", part.wind());
      sound.update();
    },
    draw() {
      const now = Math.max(veil.dark, part.shade());
      if (now !== veil.shown) $("veil").style.opacity = veil.shown = now;
      over.enabled = ring.visible && !menu.open;
      stage.composer.render();
    },
    /** The first moment, with everything that comes later already on the graphics card. Then the clock runs, or tools/ turn it. */
    async open(window_, ready = async () => {}) {
      await stage.warm(async () => {
        await menu.warm();
        game.step(1 / 60);
      }, game.draw);
      game.draw();
      if (!inspect) await ready();
      stage.show(inspect);
      if (inspect) window[window_] = Object.assign(game, { story: part.story });
      else stage.run(game.step, game.draw);
    },
  };
  return game;
}
