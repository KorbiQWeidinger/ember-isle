// What happens in the town, from the evening she wakes up to the morning after. Written like the final fight: one routine
// per chapter, each `yield` waits for the next frame. The scenes and lines are described in docs/town.md.
import { Quaternion, Vector3 } from "../core/babylon.js";
import { clamp, lerp, rad, smoothstep } from "../core/numbers.js";
import { show, turnOf, whereIs } from "../core/space.js";
import { createTelling } from "../core/telling.js";
import { FIRE, ICE } from "../boss/effects.js";
import { marks } from "../progress.js";
import { floorAt } from "./levels.js";
import { SC001 } from "./SC001.js";
import { SC002 } from "./SC002.js";
import { BASE, BED, CRYSTAL, GATE, HOOKS, POST, RIDGE } from "./plan.js";

const V = (x, y, z) => new Vector3(x, y, z);
const HOOK = HOOKS.find((h) => h.empty);
const ENOUGH = 5; // conversations until the feast can begin
const MORNING = 90; // s until the light of the opening has become the light of the day
const BURN = ["mill", "workshop"]; // houses that burn in the attack
const FORGE = { x: 9.9, z: -5.6 }; // where Kol stands in front of it

/** game: { player, cam, place, fx, sound, hazards, crowd, wolves, voice, lines, sabri, shake, veil, can }. leave(): on to the final fight. */
export function createStory(game, leave) {
  const { player, cam, place, fx, sound, hazards, crowd, wolves, voice, lines, sabri, shake, veil, can } = game;
  const { houses } = place;
  /** A place for the camera: y from the ground there. */
  const W = (x, y, z) => V(x, y + floorAt(x, z), z);
  /** The same before a house: m to its side and ahead of its front, y from its foot. */
  const before = (house, side, ahead, y = 0) => house.front(side, house.half[1] + ahead, house.y + y);
  const { stock } = game;
  const tell = createTelling(player, () => CHAPTERS.lost());
  const { wait, lookOn } = tell;
  let chapter = "wake";
  const byId = Object.fromEntries(lines.map((l) => [l.id, l]));
  const side = []; // routines that run beside the chapter
  const speech = []; // The chapter and its side routines share one voice.

  /** One line. In a scene a press of A goes on to what follows. */
  function* say(id, by = null) {
    const line = byId[id];
    if (!line) return;
    speech.push(line);
    while (speech[0] !== line || voice.speaking) yield;
    by?.play("talkhands");
    voice.say(line);
    for (let t = 0; voice.speaking; t += tell.dt) {
      if (tell.watching && t > 0.5 && tell.input.accept) voice.stop();
      yield;
    }
    by?.play("stand");
    yield* wait(0.25);
    speech.shift();
  }
  const beside = (what) => side.push(what);
  const far = (x, z) => Math.hypot(player.pos.x - x, player.pos.z - z);
  const who = (id) => crowd.find(id);
  function* knock() {
    // One recording contains all three knocks.
    sound.play("town-knock", { vary: 0 });
    yield* wait(1.26);
  }
  function* dark(k, seconds = 0.6) {
    const from = veil.dark;
    yield* wait(seconds, (t) => (veil.dark = lerp(from, k, t)));
  }
  /** Shows a place and gives the camera back. */
  function* glance(from, at, seconds) {
    lookOn(true);
    cam.show({ from, at, rate: 1.6 });
    yield* wait(seconds);
    cam.show(null);
    lookOn(false);
  }
  const flat = ({ x, z }) => [x, z];
  const looksAt = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);

  const HOME = place.last.home; // where the last lantern belongs

  /** The town on the square, waiting for the last lantern. */
  function gather() {
    crowd.stop();
    crowd.quiet = true;
    const ring = [["halvard", -1.7, -5.3], ["maja", 3.5, -4.9], ["kol", 4.8, -2.1], ["ferenc", -3.5, -4.3], ["town-1", 5.5, 0.2], ["town-2", 3.4, -0.4], ["town-3", -2.6, -2.7], ["town-4", -4.6, -2.4]];
    for (const [id, x, z] of ring) crowd.put(id, x, z, looksAt(x, z, HOOK.x, HOOK.z));
    crowd.put("berta", HOOK.x - 1.2, HOOK.z + 0.9, 0.7);
    crowd.put("jory", GATE.x + 0.9, GATE.z - 3.2, Math.PI);
  }
  /** The first time she comes out of the door: the town lies before her. */
  function* stepOut() {
    while (houses.inside || crowd.partner) yield;
    place.snow = 0.15; // the first flakes
    yield* say("wake-2");
  }
  /** As the attack left it. */
  function burnt() {
    for (const id of BURN) houses.char(houses.find(id), 1);
  }
  const lampsOut = () => place.lamps.forEach((_, i) => place.light(i, false));
  /** People run to the inn and are safe. */
  function flee(id, pace = 3.6) {
    const inn = houses.find("inn");
    const p = who(id);
    if (p.gone || p.lying) return;
    p.house = undefined;
    crowd.send(p, inn.step.x, inn.step.z, pace, () => (p.gone = true));
  }
  function setUpAttack() {
    game.lent = null;
    houses.shut = true;
    crowd.stop();
    crowd.quiet = true;
    place.hour = 1;
    place.gate = 1;
    show(place.last.mesh, true);
    place.last.hang();
    place.last.cold(true);
    lampsOut();
    for (const p of crowd.people) p.gone = true;
    Object.assign(crowd.put("jory", GATE.x + 0.9, GATE.z - 4.6, 0), { lying: 1 });
    crowd.put("kol", FORGE.x, FORGE.z, -1.9);
    for (const id of BURN) place.burn(id, 1);
    burnt();
  }

  const CHAPTERS = {
    /** The opening: the Dawnwing comes down to the town, the bell rings, the gate opens (SC001.js), the village awakens and Ylvi with it (SC002.js). */
    *dawn() {
      const { cinema, dawn, morning } = game;
      lookOn(true);
      const skipped = (yield* cinema.run(SC001, tell, dawn)) || (yield* cinema.run(SC002, tell, morning));
      if (skipped) yield* dark(1, 0.4);
      dawn.end();
      morning.end();
      cinema.end();
      sound.pack("SC00");
      game.dawn = game.morning = null;
      marks.clear();
      marks.set("cinematic");
      game.first.begin();
      stock.keep("rooms");
      while (!stock.has("night", "props", "rooms")) yield;
      chapter = "first";
      if (skipped) yield* dark(0, 0.6);
      lookOn(false);
      yield* CHAPTERS.first();
    },

    /** The first morning: her room, the call from downstairs, and Oruun (SC003.js, told in first.js). After it the town lies open. */
    *first() {
      yield* game.first.run(tell);
      yield* CHAPTERS.town();
    },

    /** Three knocks out of an old evening wake her. The bed beside hers is made, and empty. */
    *wake() {
      const home = houses.find("home");
      const at = (x, z, y = 0) => home.toWorld(x, z, y);
      const [under, bed, floor] = [at(BED.x, -0.53, 0.26), at(BED.x, BED.z, BED.high), at(-2.3, 0.75)];
      crowd.quiet = true;
      lookOn(true);
      player.place(under.x, under.z, 0);
      player.rest = Object.assign(under, { flat: 0.4 }); // on her back, the blanket over her
      cam.place(player, 0);
      cam.show({ from: at(-0.8, -1.05, 1.42), at: at(-1.6, -1.7, 0.88), rate: 0.25 }, true);
      veil.dark = 1;
      veil.tint = "";
      yield* wait(0.65);
      yield* knock();
      for (const id of ["pro-1", "pro-2", "pro-3", "pro-4"]) yield* say(id);
      yield* wait(0.8);
      yield* knock();
      yield* dark(0, 0.5);
      // Awake at once: her face, then she sits up, then she stands at the foot of the bed that was made for somebody else.
      // Cuts between them, no body has to slide over the edge of the bed
      yield* wait(1.5);
      player.rest = bed;
      player.place(bed.x, bed.z, 0);
      player.pose("getup", { from: 0.2, to: 0.42, rate: 0.3, hold: true, fade: 0 });
      cam.show({ from: at(-0.15, 0.75, 1.5), at: at(-1.6, -1, 0.98), rate: 0.25 }, true);
      beside(say("wake-1"));
      yield* wait(2.3);
      player.rest = null;
      const other = at(-3.05, -1.2);
      player.place(floor.x, floor.z, looksAt(floor.x, floor.z, other.x, other.z));
      player.pose("getup", { from: 0.85, rate: 0.6, fade: 0 });
      cam.show({ from: at(0.2, 1.7, 1.7), at: at(-2.9, -1.2, 0.7), rate: 0.9 }, true);
      while (voice.speaking) yield;
      yield* wait(1);
      cam.show(null);
      lookOn(false);
      crowd.quiet = false;
      beside(stepOut());
      yield* CHAPTERS.town();
    },

    /** Free to explore. The evening comes a little further with everyone she has listened to. */
    *town() {
      chapter = "town";
      game.cats.out = true;
      const table = houses.find("inn").toWorld(-3.3, 0.3);
      const keeper = who("ferenc");
      const soup = keeper.lines.findIndex((l) => l.id === "fer-6");
      keeper.lines = keeper.lines.slice(0, soup); // he says it when she has come back from her memory
      let remembered = false;
      crowd.greets = true;
      let patience = 90; // s until it goes on without her having been at the inn
      while (crowd.heard < ENOUGH || crowd.partner || far(HOOK.x, HOOK.z) > 4.5 || houses.inside || !(remembered || patience < 0)) {
        if (crowd.heard >= ENOUGH) patience -= tell.dt;
        if (!remembered && keeper.next >= keeper.lines.length && !crowd.partner && far(table.x, table.z) < 2.6) {
          remembered = true;
          yield* CHAPTERS.memory();
        }
        // First the morning of the opening goes over into the day, then the day into the evening
        if (place.dawn) place.dawn = Math.max(0, place.dawn - tell.dt / MORNING);
        else place.hour += (clamp(crowd.heard / ENOUGH, 0, 1) * 0.85 - place.hour) * Math.min(1, tell.dt * 0.25);
        yield;
      }
      crowd.greets = false;
      yield* CHAPTERS.feast();
    },

    /** At the table set for four: the same evening three years ago, when all four of them sat there. */
    *memory() {
      const inn = houses.find("inn");
      const at = (x, z, y = 0) => inn.toWorld(x, z, y);
      const stand = (id, x, z, tx, tz) => {
        const [p, to] = [at(x, z), at(tx, tz)];
        return Object.assign(crowd.put(id, p.x, p.z, looksAt(p.x, p.z, to.x, to.z)), { house: "inn" });
      };
      const { hour, dawn } = place;
      const music = sound.music;
      const keeper = who("ferenc");
      const home = [keeper.pos.x, keeper.pos.z, keeper.rest];
      crowd.stop();
      crowd.quiet = true;
      lookOn(true);
      yield* dark(1, 0.9);
      // Out of doors makes room for the two who are not there any more
      stock.rest("gorge");
      stock.want(["memory", "sabri"]);
      while (stock.missing) yield;
      place.hour = place.dawn = 0;
      place.golden = 1;
      sound.music = "music-thaw";
      const smith = stand("korbi", -1.95, 0.75, -3.6, 0.4);
      const friend = stand("sabri", -1.95, -0.15, -3.6, 0.5);
      stand("ferenc", -4.75, 0.3, -2, 0.3);
      const seat = at(-3.3, 1.75);
      player.place(seat.x, seat.z, Math.PI);
      cam.show({ from: at(-0.6, 2.35, 1.75), at: at(-3.1, 0.1, 1.15), rate: 0.25 }, true);
      yield* dark(0, 1.2);
      yield* say("mem-1", smith);
      cam.show({ from: at(-3.9, 1.3, 1.6), at: at(-1.9, 0.25, 1.25), rate: 0.3 }, true);
      yield* say("mem-2", keeper);
      yield* say("mem-3", friend);
      yield* say("mem-4", smith);
      yield* wait(0.5);
      cam.show({ from: at(-0.5, 1.9, 1.65), at: at(-2.1, 0.2, 1.35), rate: 0.25 }, true);
      smith.rest = looksAt(smith.pos.x, smith.pos.z, friend.pos.x, friend.pos.z);
      friend.rest = smith.rest + Math.PI;
      yield* say("mem-5", smith);
      yield* say("mem-6", friend);
      smith.rest = looksAt(smith.pos.x, smith.pos.z, player.pos.x, player.pos.z);
      yield* say("mem-7", smith);
      yield* wait(0.6);
      yield* dark(1, 1.2);
      // The chairs are empty again
      smith.gone = friend.gone = true;
      stock.want([]);
      do {
        stock.wake();
        yield;
      } while (stock.missing);
      place.golden = 0;
      Object.assign(place, { hour, dawn });
      sound.music = music;
      Object.assign(crowd.put("ferenc", ...home), { house: "inn" });
      cam.show({ from: at(-0.6, 2.35, 1.75), at: at(-3.1, 0.1, 1.15), rate: 0.25 }, true);
      yield* wait(0.5);
      yield* dark(0, 0.9);
      yield* wait(1);
      yield* say("fer-6", keeper);
      cam.show(null);
      lookOn(false);
      crowd.quiet = false;
    },

    *feast() {
      chapter = "feast";
      houses.shut = true; // until the morning
      stock.drop("rooms"); // nobody goes into a house until the morning, and the wolves need the space
      stock.want(["wolves", "frozen", "fox-ice"]);
      lookOn(true);
      yield* dark(1);
      game.cats.out = false;
      gather();
      place.hour = 1;
      place.dawn = 0;
      place.gate = 0;
      player.place(HOOK.x + 1.9, HOOK.z + 2.7, looksAt(HOOK.x + 1.9, HOOK.z + 2.7, HOOK.x, HOOK.z));
      cam.place(player);
      yield* wait(0.4);
      yield* dark(0);
      const berta = who("berta");
      cam.show({ from: W(HOOK.x + 4, 1.9, HOOK.z + 3.9), at: W(HOOK.x, 1.1, HOOK.z + 1.2), rate: 1.4 });
      yield* say("feast-1", berta);
      game.lent = "lantern"; // carried as in the final fight
      cam.show(null);
      lookOn(false);
      while (far(HOOK.x, HOOK.z) > 1.1) yield;

      // She hangs it up
      lookOn(true);
      player.heading = looksAt(player.pos.x, player.pos.z, HOOK.x, HOOK.z);
      player.pose("lantern-hold", { fade: 0.3, out: 0.4 });
      yield* wait(0.5);
      const { last, inHand } = place;
      const from = whereIs(inHand, V());
      const turned = turnOf(inHand, new Quaternion());
      const hung = Quaternion.RotationAxis(Vector3.Up(), HOME.turn);
      const small = inHand.scaling.x;
      game.lent = null;
      show(last.mesh, true);
      last.cold(false);
      yield* wait(1, (k) => {
        const s = smoothstep(k, 0, 1);
        Vector3.LerpToRef(from, W(HOME.x, HOME.y, HOME.z), s, last.mesh.position);
        last.mesh.rotationQuaternion = Quaternion.Slerp(turned, hung, s);
        last.mesh.scaling.setAll(lerp(small, POST, s));
      });
      place.last.hang();
      cam.show({ from: W(HOOK.x + 1.9, 1.5, HOOK.z + 2.6), at: W(HOOK.x, 1.9, HOOK.z), rate: 1.3 });
      yield* say("feast-2");
      yield* wait(1);
      place.last.cold(true);
      sound.play("transform-ice", { volume: 0.5 });
      fx.burst(V(HOME.x, HOME.y - 0.7, HOME.z), 14, 1.4, ICE);
      yield* wait(0.6);
      // The other lanterns go out, one after the other, down to the gate
      const order = place.lamps.map((lamp, i) => ({ i, d: Math.hypot(lamp.x - HOOK.x, lamp.z - HOOK.z) })).sort((a, b) => a.d - b.d);
      cam.show({ from: W(1.4, 4.4, -3.4), at: W(GATE.x, 1, 15), rate: 1.2 });
      for (const { i } of order) {
        place.light(i, false);
        sound.play("fire-bowl-out", { at: place.lamps[i], volume: 0.7, gap: 0 });
        yield* wait(0.3);
      }
      const kol = who("kol");
      cam.show({ from: W(kol.pos.x - 2.4, 1.6, kol.pos.z + 1.6), at: W(kol.pos.x, 1.5, kol.pos.z), rate: 2 }, true);
      yield* say("feast-3", kol);
      yield* wait(0.8);
      yield* knock();
      yield* wait(0.7);
      const old = who("halvard");
      cam.show({ from: W(old.pos.x + 2.2, 1.6, old.pos.z + 1.8), at: W(old.pos.x, 1.5, old.pos.z), rate: 1 }, true);
      yield* say("feast-4", old);
      const her = player.pos;
      cam.show({ from: W(her.x - 0.2, 1.2, her.z + 2.3), at: W(her.x, 1.1, her.z), rate: 0.8 }, true);
      player.heading = looksAt(her.x, her.z, GATE.x, GATE.z);
      yield* say("feast-5");
      const jory = who("jory");
      cam.show({ from: W(GATE.x - 1.6, 1.7, GATE.z - 8), at: W(GATE.x + 0.4, 1.4, GATE.z - 1), rate: 0.6 }, true);
      crowd.send(jory, GATE.x + 0.4, GATE.z - 1.9, 2);
      yield* say("feast-6", jory);
      beside(say("feast-7"));
      yield* wait(0.5);
      while (stock.missing) yield;
      yield* CHAPTERS.attack();
    },

    /** The gate opens on an empty road. Then eyes. */
    *attack({ again = false } = {}) {
      chapter = "attack";
      lookOn(true);
      hazards.clear();
      if (again) {
        setUpAttack();
        for (const id of ["maja", "ferenc", "town-1", "town-2", "halvard"]) who(id).gone = true;
      } else {
        for (const p of crowd.people) if (p.id !== "jory" && p.id !== "kol" && p.pos.y > 0.2) p.gone = true; // the children are inside
        sound.play("gate-open", { at: V(GATE.x, 2, GATE.z), volume: 1.1 });
        const open = place.gate;
        const eyes = wolves.come([[-0.9, 16], [0.8, 15], [0.1, 19], [1.4, 20]].map(([x, z]) => [GATE.x + x, GATE.z + z]));
        for (const wolf of eyes) wolf.run((function* () { for (;;) yield; })());
        yield* wait(1.6, (k) => (place.gate = lerp(open, 1, smoothstep(k, 0, 1))));
        cam.show({ from: W(GATE.x - 1.1, 1.9, GATE.z - 6.5), at: W(GATE.x + 0.3, 1, GATE.z + 14), rate: 1.4 });
        yield* wait(1.4);
        for (const wolf of eyes) {
          const [x, z] = [GATE.x + (wolf.pos.x - GATE.x) * 1.5, GATE.z - 8];
          wolf.run((function* () {
            for (let t = 0; t < 4 && wolf.pos.z > z; t += tell.dt) {
              wolf.turn(6, Math.atan2(x - wolf.pos.x, z - wolf.pos.z));
              wolf.speed += (8 - wolf.speed) * Math.min(1, tell.dt * 3);
              yield;
            }
          })());
        }
        const jory = who("jory");
        yield* wait(3, () => {
          if (!jory.lying && eyes.some((w) => w.pos.z < jory.pos.z + 1.2)) {
            Object.assign(jory, { lying: 1, goal: null });
            sound.play("rival-hurt", { at: jory.pos });
            shake(0.5, jory.pos);
          }
        });
        jory.lying = 1;
        // Lanterns fall into the thatch
        for (const id of ["halvard", "ferenc", "maja", "berta", "town-1", "town-2", "town-3", "town-4"]) flee(id);
        for (const id of BURN) {
          sound.play("fire-bowl-light", { gap: 0 });
          const house = houses.find(id);
          cam.show({ from: before(house, 3, 7.5, 3), at: before(house, 0, -2, 4), rate: 1.8 }, true);
          beside(wait(4, (k) => (place.burn(id, k), houses.char(house, k))));
          yield* wait(1.6);
        }
        crowd.put("kol", FORGE.x, FORGE.z, -1.9);
        cam.show({ from: W(5.6, 2.4, -0.4), at: W(FORGE.x, 1.3, FORGE.z), rate: 1.8 });
        yield* wait(2.2);
        wolves.clear();
        wolves.come([[-7, 12.5], [-4.2, 13]]);
      }
      sound.music = "music-golem";
      if (again) {
        player.place(2.4, -3.6, 1.6);
        cam.place(player);
        wolves.come([[-7, 12.5], [-4.2, 13]]);
        yield* dark(0);
      }
      cam.show(null);
      lookOn(false);
      while (far(FORGE.x, FORGE.z) > 3) yield;

      // Sword and shield
      lookOn(true);
      for (const wolf of wolves.alive) wolf.run((function* () { for (;;) yield (wolf.speed = 0); })());
      const kol = who("kol");
      kol.rest = looksAt(kol.pos.x, kol.pos.z, player.pos.x, player.pos.z);
      player.heading = kol.rest + Math.PI;
      const mid = Vector3.Lerp(player.pos, kol.pos, 0.5);
      const FLOOR = place.floor(kol.pos.x, kol.pos.z);
      cam.show({ from: V(mid.x + 1.2, FLOOR + 1.7, mid.z + 3), at: V(mid.x, FLOOR + 1.15, mid.z), rate: 2 });
      yield* say("att-1", kol);
      can.sword = true;
      sound.play("shield-up");
      yield* say("att-2");
      yield* say("att-3", kol);
      cam.show(null);
      lookOn(false);
      yield* CHAPTERS.doors();
    },

    /** First blows at the forge, then three doors to clear so that people can reach the inn. */
    *doors({ again = false } = {}) {
      chapter = "doors";
      can.sword = true;
      if (again) {
        setUpAttack();
        player.place(FORGE.x - 1, FORGE.z - 0.6, -0.9);
        cam.place(player);
        sound.music = "music-golem";
        yield* dark(0);
        lookOn(false);
      }
      wolves.clear();
      wolves.come([[4.6, 1.4], [3.4, -3.2]]);
      const count = wolves.thawed;
      let told = false;
      while (wolves.alive.length) {
        if (!told && wolves.thawed > count) {
          told = true;
          beside(say("att-4"));
        }
        yield;
      }
      const doors = [["home", ["halvard", "berta"]], ["workshop", ["maja", "town-2"]], ["cottage", ["town-3", "town-4"]]];
      for (const [i, [id, people]] of doors.entries()) {
        const house = houses.find(id);
        const out = (s, d) => {
          const p = Vector3.Lerp(house.step, house.door, -d);
          const a = house.turn;
          return [p.x + Math.cos(a) * s, p.z - Math.sin(a) * s];
        };
        const pack = wolves.come(i < 2 ? [out(-1.2, 0.2), out(1.2, 0.2)] : [out(-1.2, 0.2), out(1.2, 0.2), out(0, 1.4)]);
        // At the door they scratch until she comes
        for (const wolf of pack) wolf.run((function* () {
          wolf.speed = 0;
          while (wolf.distance() > 7) {
            wolf.turn(5, looksAt(wolf.pos.x, wolf.pos.z, house.door.x, house.door.z));
            yield;
          }
        })());
        yield* glance(before(house, 2.5, 6.5, 2.6), before(house, 0, 0, 1), 2);
        while (wolves.alive.length) yield;
        for (const [k, person] of people.entries()) {
          const p = crowd.put(person, house.door.x + k * 0.6, house.door.z, house.turn);
          if (person !== "berta" && person !== "halvard") flee(p.id, 3.2);
        }
        player.thaw(1);
        if (id === "home") {
          // Berta does not run. She lights the way.
          const berta = who("berta");
          beside((function* () {
            yield* say("att-5", who("halvard"));
            flee("halvard", 3.2);
            yield* say("att-7", berta);
            const street = place.lamps.map((lamp, n) => ({ ...lamp, n })).filter((l) => l.z > 8).sort((a, b) => a.z - b.z);
            for (const lamp of street) {
              berta.goal = null;
              crowd.send(berta, lerp(lamp.x, GATE.x, 0.3), lerp(lamp.z, 14, 0.2), 2.6);
              while (berta.goal) yield;
              place.light(lamp.n, true);
              sound.play("fire-bowl-light", { at: lamp, volume: 0.5 });
              yield* wait(0.4);
            }
          })());
        }
      }

      // To the inn
      const inn = houses.find("inn");
      const keeper = crowd.put("ferenc", ...flat(before(inn, -0.9, 1.1)), inn.turn);
      const maja = crowd.put("maja", ...flat(before(inn, 2.1, 1)), inn.turn);
      yield* glance(before(inn, 3.4, 5.6, 2), before(inn, 0.6, 0.6, 1.3), 1.6);
      while (speech.length) yield; // Let Halvard and Berta finish even if the last pack fell quickly.
      yield* say("att-6", keeper);
      while (far(inn.step.x, inn.step.z) > 3.2) yield;
      lookOn(true);
      cam.show({ from: before(inn, 3.7, 3.2, 1.5), at: W(maja.pos.x, 1.2, maja.pos.z), rate: 2 });
      yield* say("att-8", maja);
      yield* say("att-9");
      yield* say("att-10", maja);
      yield* CHAPTERS.kol();
    },

    /** Kol and the white wolf. */
    *kol() {
      const kol = crowd.put("kol", FORGE.x, FORGE.z, looksAt(FORGE.x, FORGE.z, 6, -2.4));
      const { leader } = wolves;
      leader.reset({ x: 4.6, z: -1.5, heading: looksAt(4.6, -1.5, FORGE.x, FORGE.z) }); // it comes up the stairs
      leader.run((function* () { for (;;) yield; })());
      cam.show({ from: W(11.3, 1.9, -3.4), at: W(7.8, 1, -4), rate: 1.2 }, true);
      yield* say("att-11", kol);
      yield* wait(1.4, () => (leader.speed = 1.6));
      leader.speed = 0;
      yield* say("att-12", kol);
      const [other] = wolves.come([[10.2, -11.4]]);
      other.heading = looksAt(other.pos.x, other.pos.z, kol.pos.x, kol.pos.z); // straight at him, or it runs into the rocks beside its way
      other.run((function* () {
        for (let t = 0; t < 2 && Math.hypot(other.pos.x - kol.pos.x, other.pos.z - kol.pos.z) > 0.9; t += other.dt) {
          other.turn(9, looksAt(other.pos.x, other.pos.z, kol.pos.x, kol.pos.z));
          other.speed = 9;
          yield;
        }
        other.speed = 3;
        kol.lying = 1;
        shake(0.6, kol.pos);
        sound.play("golem-hurt", { at: kol.pos, rate: 1.4 });
        for (;;) yield;
      })());
      while (!kol.lying) yield;
      yield* wait(0.8);
      other.halt();
      other.actor.seen = false;
      leader.actor.seen = false;
      player.place(kol.pos.x - 0.9, kol.pos.z + 0.5, 1.9);
      cam.show({ from: W(kol.pos.x + 1.4, 1.4, kol.pos.z + 2.6), at: W(kol.pos.x, 0.5, kol.pos.z), rate: 0.6 }, true);
      sound.music = "music-court";
      yield* say("att-13");
      yield* wait(1.4);
      yield* CHAPTERS.ember();
    },

    /** The pack drives her to the crystal, and its ember goes into her. */
    *ember({ again = false } = {}) {
      chapter = "ember";
      can.sword = true;
      if (again) {
        setUpAttack();
        Object.assign(crowd.put("kol", FORGE.x, FORGE.z, -1.2), { lying: 1 });
        yield* dark(0);
      }
      place.ember = 0.3;
      sound.music = "music-golem";
      player.place(CRYSTAL.x + 3, CRYSTAL.z + 2.5, -2.27); // the crystal before her, not between her and the camera
      cam.show(null);
      cam.place(player);
      lookOn(false);
      wolves.clear();
      wolves.come([[5.6, 2.6], [-5.2, 3.2], [-6, -1.4], [4.8, -4], [0.6, 6], [-1.6, -6]]);
      // Whoever fights well holds out longer, but there are too many
      for (let t = 0; t < 26 && player.cold < 5; t += tell.dt) {
        if (wolves.alive.length < 5) wolves.come([[-5.6, 6.4]]);
        yield;
      }
      lookOn(true);
      for (const wolf of wolves.alive) wolf.hold();
      player.place(CRYSTAL.x + 0.7, CRYSTAL.z + 1.15, Math.PI + 0.55);
      cam.show({ from: W(CRYSTAL.x + 3.4, 1.3, CRYSTAL.z + 3), at: W(CRYSTAL.x + 0.3, 1.2, CRYSTAL.z + 0.6), rate: 1.4 }, true);
      yield* say("fox-1");
      const start = place.crystal.position.clone();
      yield* wait(1.3, (k) => {
        place.ember = 0.3 + k;
        Vector3.LerpToRef(start, W(player.pos.x, 0.9, player.pos.z), k * k, place.crystal.position);
        fx.swirl(player.pos, 1.4, 0.8, 2, FIRE);
      });
      show(place.crystal, false);
      place.ember = 0.15;
      player.thaw(9);
      can.fox = true;
      fx.flash(V(player.pos.x, 1, player.pos.z), FIRE, 60);
      shake(0.8, player.pos);
      game.become = true; // in the next step she is the fox
      yield* wait(1.1);
      sound.music = "music-dragon";
      cam.show(null);
      lookOn(false);
      for (const wolf of wolves.alive) wolf.start();
      while (wolves.alive.length) yield;

      // Nobody can freeze now. Release the frozen skins before Sabri appears.
      stock.want(["wolves", "fox-ice", "sabri"]);
      // The white wolf does not bite
      yield* wait(1);
      lookOn(true);
      const maja = crowd.put("maja", -6.1, -1.3, Math.PI / 2);
      const { leader } = wolves;
      leader.reset({ x: -1.4, z: -2.6, heading: looksAt(-1.4, -2.6, -6.1, -1.3) });
      leader.run((function* () { for (;;) yield; })());
      sound.music = "music-court";
      cam.show({ from: W(-4.2, 1.3, 2.6), at: W(-4.4, 0.9, -1.6), rate: 1 }, true);
      yield* wait(1.3, () => (leader.speed = 2));
      leader.speed = 0;
      yield* say("fox-2", maja);
      yield* wait(1);
      leader.run((function* () {
        for (;;) {
          const up = place.next(leader.pos, { x: -6.5, z: -12.6 });
          leader.turn(5, looksAt(leader.pos.x, leader.pos.z, up.x, up.z));
          leader.speed += (7 - leader.speed) * Math.min(1, tell.dt * 3);
          yield;
        }
      })());
      yield* wait(1.2);
      while (stock.missing) yield;
      sabri.show(true);
      cam.show({ from: W(player.pos.x - 1, 1, player.pos.z + 3), at: V(RIDGE.x, RIDGE.y, RIDGE.z), rate: 1.6 });
      yield* wait(1);
      leader.halt();
      leader.actor.seen = false;
      yield* say("fox-3");
      cam.show({ from: V(RIDGE.x - 2.4, RIDGE.y + 0.9, RIDGE.z + 4.6), at: V(RIDGE.x, RIDGE.y + 1, RIDGE.z), rate: 0.5 }, true);
      yield* say("fox-4");
      yield* knock();
      fx.burst(V(RIDGE.x, RIDGE.y + 0.8 - place.floor(RIDGE.x, RIDGE.z), RIDGE.z), 40, 4, ICE);
      sabri.show(false);
      yield* wait(1);
      yield* dark(1, 1.4);
      yield* CHAPTERS.morning();
    },

    /** Snow on ash. People speak again when she comes close, and now they tell her the truth. */
    *morning() {
      chapter = "morning";
      houses.shut = false;
      stock.want(["fox-ice"]);
      stock.keep("rooms");
      wolves.clear();
      hazards.clear();
      crowd.stop();
      sound.music = "music-thaw";
      can.sword = can.fox = true;
      player.reset();
      place.hour = 2;
      place.gate = 0;
      place.snow = 1;
      place.ember = 0.15;
      show(place.crystal, false);
      show(place.last.mesh, false);
      lampsOut();
      // Three lanterns for the dead
      const near = place.lamps.map((l, i) => ({ i, d: Math.hypot(l.x - CRYSTAL.x, l.z - CRYSTAL.z) })).sort((a, b) => a.d - b.d);
      for (const { i } of near.slice(0, 3)) place.light(i, true);
      for (const id of BURN) place.burn(id, 0);
      burnt();
      for (const p of crowd.people) Object.assign(p, { gone: true, lines: [], next: 0 });
      const words = (...ids) => ids.map((id) => byId[id]).filter(Boolean);
      const old = crowd.put("halvard", GATE.x - 1.2, GATE.z - 3.6, Math.PI);
      old.lines = words("morn-1", "morn-2", "morn-3", "morn-4", "morn-5", "item-1", "item-3");
      crowd.put("maja", 4.4, -3.6, -1.2).lines = words("item-2", "morn-6", "morn-6b");
      crowd.put("ferenc", ...flat(before(houses.find("inn"), -0.9, 1.6)), houses.find("inn").turn).lines = words("morn-7");
      crowd.put("child-1", BASE.x - 0.35, BASE.z + 0.1, -0.7, 0.55).lines = words("morn-8", "morn-9");
      for (const [id, x, z, line] of [["town-1", 3.2, 4.4, "safe-1"], ["town-4", -8.6, 10.6, "safe-2"]]) crowd.put(id, x, z, 0.5).lines = words(line);
      crowd.quiet = false;
      player.place(-2.8, -3.8, -0.5);
      cam.place(player);
      lookOn(false);
      yield* dark(0, 1.6);
      while (old.next < old.lines.length || crowd.partner) yield;
      crowd.quiet = true;
      yield* say("morn-10", old);
      yield* say("morn-11");
      sound.play("gate-open", { at: V(GATE.x, 2, GATE.z), volume: 0.8 });
      yield* wait(1.6, (k) => (place.gate = k));
      place.gate = 1;
      crowd.quiet = false;
      while (player.pos.z < 38) yield;
      yield* dark(1, 1);
      leave();
      for (;;) yield;
    },

    /** The cold has won: once more from the last quiet moment. */
    *lost() {
      side.length = 0;
      speech.length = 0;
      voice.stop();
      yield* wait(1.6);
      yield* dark(1);
      wolves.clear();
      hazards.clear();
      player.reset();
      yield* wait(0.3);
      tell.routine = CHAPTERS[chapter]({ again: true });
      yield;
    },
  };

  return {
    CHAPTERS: ["dawn", "first", "wake", "town", "feast", "attack", "doors", "ember", "morning"],
    get chapter() {
      return chapter;
    },
    get watching() {
      return tell.watching;
    },
    /** at: a chapter to begin with. */
    begin(at = "wake") {
      chapter = at;
      if (at === "first") game.first.begin();
      if (at === "town") {
        if (marks.get("arrived")) game.first.settle();
        const home = houses.find("home");
        player.place(home.step.x, home.step.z, home.turn);
        cam.place(player);
      }
      if (["attack", "doors", "ember"].includes(at)) {
        veil.dark = 1;
        tell.routine = CHAPTERS[at]({ again: true });
      } else tell.routine = CHAPTERS[at]();
    },
    update(seconds, wishes) {
      tell.tick(seconds, wishes);
      for (let i = side.length - 1; i >= 0; i--) if (side[i].next().done) side.splice(i, 1);
      tell.routine?.next();
    },
  };
}
