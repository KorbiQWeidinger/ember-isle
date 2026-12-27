// The first morning (SC003.js): what she can look at in her room, the call from downstairs, getting dressed, and Oruun at his work.
// The routine tells what comes after what; everything else goes on beside it, for she may do all of it in any order.
import { Vector3 } from "../core/babylon.js";
import { clamp, flat, lerp, near, rad, smoothstep, wrap } from "../core/numbers.js";
import { seenFrom, whereIs } from "../core/space.js";
import { marks } from "../progress.js";
import { figureOf } from "./figure.js";
import { NEST } from "./plan.js";
import { SC003 } from "./SC003.js";

const CALLS = 9.5; // s of quiet before Oruun calls
const STAIRS = 1.25; // m from which she is on her way down
const BETWEEN = 0.35; // s between two lines of a conversation
const AGAIN = 20; // s in which she does not think the same thing twice
const LOST = 80; // s without a step ahead until she is reminded, each time twice as long
const DARK = 0.32; // s, half of the moment in which she changes
const MOTES = 7; // specks of dust in a second

export function createFirst(game) {
  const { player, cam, place, crowd, voice, words, sound, spots, cast, fx, camera, clothes } = game;
  const { houses } = place;
  const [loft, home] = ["loft", "home"].map((id) => houses.find(id));
  const oruun = crowd.find("halvard");
  const old = figureOf(oruun.actor, { thick: 0.025 });
  const her = figureOf(cast.hero.actor, { thick: 0.02 });
  const line = (id) => ({ id, ...SC003.lines[id] });
  const up = ([x, y, z]) => loft.toWorld(x, z, y);
  const stairs = loft.toWorld(...SC003.stairs);
  const [spot, ear] = [new Vector3(), new Vector3()];
  const bowl = home.toWorld(...SC003.oruun.bowl, 0.95);

  let playing = false; // the chapter runs
  let time = 0;
  let calling = false; // the conversation goes on
  let looks = null; // { sight, x, z }: a closer look
  let after = null; // what she thinks as soon as nobody speaks: { id, sight }
  let shows = 0; // s the clothes still shine
  let changing = -1; // s since she began to change
  let refused = false; // she has been told at the stairs, and has not gone away since
  let quiet = 0; // s since the last step ahead
  let patience = LOST;
  let gaze = null; // where she looks, a Vector3
  let looking = 0; // how much
  let smile = 0;
  let grinds = 1; // how busy he is
  let ground = 0; // s he has worked
  let notices = 0; // how much he looks at her
  let parted = 0; // the curtains
  const sees = new Vector3();
  let hinted = 0;
  const thought = new Map(); // line -> when she last had it
  const wears = SC003.clothes.on.find((piece) => houses.has(piece));

  // ---- What she thinks
  const heard = () => marks.get("thoughts") ?? [];
  /** Returns whether she does. Somebody who speaks goes first. */
  function think(id) {
    if (!voice.say(line(id))) return false;
    thought.set(id, time);
    if (!heard().includes(id)) marks.set("thoughts", [...heard(), id]);
    return true;
  }
  const sights = SC003.sights.filter(({ piece }) => houses.has(piece)).map((sight) => ({
    ...sight,
    at: up(sight.at),
    stand: sight.stand && loft.toWorld(...sight.stand),
    lit: ["view"].includes(sight.piece) ? undefined : (k) => houses.lit(sight.piece, k),
    off: () => houses.inside !== loft || looks?.sight.thought === sight.thought,
    use() {
      looks = { sight: this, x: player.pos.x, z: player.pos.z, time: 0 };
      if (time - (thought.get(sight.thought) ?? -Infinity) > AGAIN) after = { id: sight.thought, sight: this };
    },
  }));
  const rack = {
    ...SC003.clothes, at: up(SC003.clothes.at),
    lit: (k) => houses.lit(wears, k),
    off: () => houses.inside !== loft || clothes.worn || changing >= 0,
    use: () => game.pause("clothes"),
  };
  // The materials that can shine are made while the page loads
  for (const one of [...sights, rack]) one.lit?.(0);

  // ---- Getting dressed
  function wear(on) {
    game.dress(on ? "day" : "night");
    const { off } = SC003.clothes;
    if (houses.has(off)) {
      houses.hide(wears, on);
      houses.hide(off, !on);
    }
  }
  clothes.put = () => {
    if (changing >= 0) return;
    changing = 0;
    sound.play("SC003/dressing", { volume: 0.9, vary: 0, gap: 0 });
  };
  function change(dt) {
    if (changing < 0) return;
    const before = changing;
    changing += dt;
    if (before < DARK && changing >= DARK) {
      wear(true);
      marks.set("dressed");
      marks.set("taught");
      ahead();
      if (marks.get("called") || calling) after = { id: SC003.dressed };
      if (marks.get("called")) task();
    }
    if (changing > DARK * 2.4) changing = -1;
  }

  // ---- What she is to do
  function task(again = false) {
    const text = marks.get("arrived") ? "" : clothes.worn ? SC003.tasks.go : SC003.tasks.dress;
    marks.set("task", text);
    words.task(text, again);
  }
  function ahead() {
    quiet = 0;
    patience = LOST;
  }
  /** Whoever seems lost sees once more what there is to do, and where. */
  function remind(dt) {
    if (!marks.get("called") || marks.get("arrived") || voice.speaking) return;
    quiet += dt;
    if (quiet < patience) return;
    quiet = 0;
    patience *= 2;
    task(true);
    if (!clothes.worn) shows = 3;
  }
  /** How to walk and how to look around, only for somebody who does neither. */
  let walked = false;
  let turned = false;
  function hint(dt, wishes) {
    if (marks.get("called") && walked) return words.hint(null);
    walked ||= Math.hypot(wishes.x, wishes.y) > 0.3;
    turned ||= Math.abs(wishes.turn) > 0.004;
    hinted = (walked && !turned && hinted < 100) ? hinted + 100 : hinted + dt;
    const wants = !walked && hinted > 5 ? "move" : walked && !turned && hinted > 112 && hinted < 118 ? "look" : null;
    words.hint(wants, game.input.device);
  }

  // ---- The call
  /** Oruun's voice comes up the stairs and through the floor: quieter and duller the further she is from them. */
  const through = () => {
    if (houses.inside === home) return heardFrom(whereIs(old.head, spot), 1);
    const far = flat(stairs, player.pos);
    seenFrom(camera, stairs.x, 0, stairs.z, ear);
    return { loud: lerp(1, 0.5, smoothstep(far, 0.5, 5)), side: clamp((ear.x / Math.max(ear.length(), 1)) * 0.9, -0.7, 0.7), clear: lerp(3400, 1500, smoothstep(far, 0.5, 5)) };
  };
  /** Something in the room where she is. */
  const heardFrom = (at, much) => {
    seenFrom(camera, at.x, at.y, at.z, ear);
    return { loud: much * clamp(3 / Math.max(flat(at, player.pos), 1), 0.35, 1), side: clamp((ear.x / Math.max(ear.length(), 1)) * 0.8, -0.6, 0.6), clear: 20000 };
  };
  function* call(tell) {
    calling = true;
    gaze = up([SC003.stairs[0], 1, SC003.stairs[1]]);
    for (const id of SC003.call) {
      const one = line(id);
      voice.say(one, one.who === "hero" ? null : through);
      while (voice.speaking) yield;
      yield* tell.wait(BETWEEN);
    }
    calling = false;
    gaze = null;
    marks.set("called");
    ahead();
    task();
  }

  // ---- What is heard of the house. Upstairs the birds outside, and from below, dull, how he works; on the way down it turns round
  function listen() {
    const inside = playing || marks.get("arrived") ? houses.inside : null;
    const [here, below] = [inside === loft, inside === home];
    const works = !oruun.led ? 0 : here ? 0.22 * through().loud : below ? 1 : 0;
    const at = here ? { ...through(), clear: 700 } : below ? heardFrom(bowl, 1) : {};
    const { loud = 1, ...way } = at;
    sound.loop("SC002/mortar", works * (below ? 0.85 * loud * grinds : 1), way);
    sound.loop("SC003/bottles", works * (below ? 0.8 * loud : 0.7), way);
    sound.loop("SC002/room", here ? 0.9 : below ? 0.35 : 0, { clear: here ? 20000 : 2600 });
  }

  /** Specks of dust in the light that falls in at the window. */
  function dust(dt) {
    if (houses.inside !== loft || Math.random() > dt * MOTES) return;
    const k = Math.random();
    const aside = () => (Math.random() - 0.5) * lerp(0.9, 1.5, k);
    const p = up([-1.25 + 2.1 * k + aside(), 1.75 - 1.35 * k + aside() * 0.6, -2.2 + 3 * k + aside() * 0.5]);
    fx.mote(p, { x: 0.02 + 0.03 * Math.random(), y: -0.012, z: 0.03 * (Math.random() - 0.3) }, 0.006 + 0.005 * Math.random(), 7);
  }

  // ---- Oruun at his table
  function healer(dt) {
    if (!oruun.led) return;
    const { root } = old;
    const { at, turn, hears, smiles } = SC003.oruun;
    root.position.copyFrom(home.toWorld(...at));
    oruun.pos.copyFrom(root.position);
    const seen = houses.inside === home;
    old.actor.seen = seen;
    if (!seen) return;
    const far = flat(player.pos, root.position);
    notices += (1 - smoothstep(far, hears, hears + 1) - notices) * near(3, dt);
    grinds += ((notices > 0.5 && !marks.get("greeted") ? 0 : 1) - grinds) * near(3, dt);
    const to = Math.atan2(player.pos.x - root.position.x, player.pos.z - root.position.z);
    const aside = clamp(wrap(to - rad(turn)), -0.25, 0.25) * notices;
    root.rotation.y += wrap(rad(turn) + aside - root.rotation.y) * near(3, dt);
    old.actor.update(dt, 0);
    old.bend(lerp(0.12, 0.27, grinds));
    ground += dt * lerp(0.05, 1, grinds);
    old.works(ground, { x: 0.13, y: 0.96, z: 0.5, pace: 2.6, wide: 0.05, curl: 1, lift: 0.06 });
    old.nod(0.3 * (1 - notices));
    whereIs(her.head, spot).y += 0.05;
    old.look(spot, notices * 0.95);
    smile += ((far < smiles ? 1 : 0.25 * notices) - smile) * near(2.2, dt);
    game.smile?.(smile);
  }

  const first = {
    /** She stands in her room, or below if she has been there: a new beginning, or what was kept. */
    begin() {
      playing = true;
      const worn = Boolean(marks.get("dressed"));
      wear(worn);
      place.dawn = 1;
      const below = marks.get("down") && worn;
      const room = below ? home : loft;
      const at = below ? home.toWorld(2.9, -0.75) : loft.toWorld(...NEST.stand);
      houses.enter(room);
      player.rest = null;
      player.place(at.x, at.z, rad(below ? -60 : NEST.turn));
      houses.arrive(player.pos);
      cam.place(player, 0);
      first.settle();
    },
    /** Oruun is at his work, and says nothing until his next lines are written. */
    settle() {
      Object.assign(oruun, { led: true, gone: false, lines: [], again: undefined });
      old.root.rotation.y = rad(SC003.oruun.turn);
      old.actor.stop?.(0);
    },
    *run(tell) {
      crowd.quiet = true;
      marks.set("control");
      ahead();
      spots.list = [...sights, rack];
      if (marks.get("called")) task(true);
      let calm = 0;
      while (!marks.get("arrived")) {
        const down = houses.inside === home;
        if (!marks.get("called")) {
          calm += tell.dt;
          const hurries = flat(stairs, player.pos) < STAIRS;
          // A thought may end first, unless she is already on her way down
          if (hurries || (calm > CALLS && !voice.speaking && !after && changing < 0)) {
            if (!hurries) yield* tell.wait(0.5);
            if (!voice.speaking || hurries) yield* call(tell);
          }
        }
        if (down) {
          marks.set("down");
          if (flat(player.pos, old.root.position) < SC003.oruun.smiles && !voice.speaking) marks.set("arrived");
        }
        yield;
      }
      words.task("");
      marks.set("task", "");
      // He has looked up and smiles: the camera goes a little nearer to see it, while she may walk on. Here the story goes on with the next assignment
      cam.show({ from: home.toWorld(-0.95, 1.95, 1.62), at: home.toWorld(-1.5, 0.27, 1.3), rate: 1.1 });
      yield* tell.wait(4);
      cam.show(null);
      marks.set("greeted");
      spots.list = sights;
      playing = false;
      crowd.quiet = false;
    },
    /** May she go through this door? */
    lets(door) {
      if (!playing) return true;
      if (door.to === home) {
        if (clothes.worn && marks.get("called") && !calling) return true;
        if (clothes.worn || !marks.get("called") || refused) return false;
        refused = true;
        shows = 2.6;
        if (time - (thought.get(SC003.undressed) ?? -Infinity) > AGAIN) after = { id: SC003.undressed };
        return false;
      }
      return door.to === loft || Boolean(marks.get("arrived"));
    },
    /** How much something shines by itself. */
    shines: (one) => (one === rack && shows > 0 ? 0.55 + 0.45 * Math.sin(time * 5) : 0),
    /** Darkness while she changes, 0 to 1. */
    get dark() {
      return changing < 0 ? 0 : changing < DARK ? changing / DARK : clamp(1 - (changing - DARK * 1.3) / DARK, 0, 1);
    },
    /** After everybody has moved. */
    update(dt, wishes) {
      time += dt;
      listen();
      dust(dt);
      healer(dt);
      if (playing || looks) {
        change(dt);
        shows -= dt;
        if (playing) {
          remind(dt);
          hint(dt, wishes);
        }
        if (flat(stairs, player.pos) > STAIRS + 0.3) refused = false;
        // A thought waits until nobody speaks, and is forgotten if she has gone on
        if (after && (!after.sight || looks?.sight === after.sight)) {
          if (!calling && changing < 0 && think(after.id)) after = null;
        } else after = null;
      } else if (after && think(after.id)) after = null;
      // The closer look ends when she walks, or when there is no more to think
      if (looks) {
        looks.time += dt;
        const { look } = looks.sight;
        const stays = Math.hypot(player.pos.x - looks.x, player.pos.z - looks.z) < 0.25 && houses.inside === loft && (looks.time < 2.5 || voice.speaking || after);
        if (look && !looks.shown) {
          looks.shown = true;
          cam.show({ from: up(look.from), at: up(look.at), rate: 1.7 });
        }
        if (!stays) {
          if (looks.shown) cam.show(null);
          looks = null;
        }
      }
      const parts = looks?.sight.look?.parts ?? 0;
      parted += (parts - parted) * near(2, dt);
      if (!game.cinema.running) houses.parted = parted;
      // Her eyes: at what she looks at, or towards the voice
      const to = looks?.sight.at ?? gaze;
      if (to) sees.copyFrom(to);
      looking += ((to ? 0.75 : 0) - looking) * near(3, dt);
      if (looking > 0.01 && player.form === "hero") her.look(sees, looking * (1 - 0.6 * clamp(player.speed / 2, 0, 1)));
    },
  };
  return first;
}
