// What happens in the town, from the evening she wakes up to the morning after. Written like the final fight: one routine
// per chapter, each `yield` waits for the next frame. The scenes and lines are described in docs/town.md.
import * as THREE from "three";
import { FIRE, ICE } from "../boss/effects.js";
import { BASE, BED, CRYSTAL, GATE, HOOKS, RIDGE } from "./plan.js";

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const { clamp, smoothstep, lerp } = THREE.MathUtils;
const HOOK = HOOKS.find((h) => h.empty);
const ENOUGH = 5; // conversations until the feast can begin
const BURN = ["street-1", "street-4", "back-1", "back-2"]; // houses that burn in the attack
const FORGE = { x: 11.4, z: 1.2 }; // where Kol stands in front of it

/** game: { player, cam, place, fx, sound, hazards, crowd, wolves, voice, lines, sabri, shake, veil, can }. leave(): on to the final fight. */
export function createStory(game, leave) {
  const { player, cam, place, fx, sound, hazards, crowd, wolves, voice, lines, sabri, shake, veil, can } = game;
  const { houses } = place;
  const { stock } = game;
  let routine = null;
  let dt = 0;
  let input = {};
  let watching = false;
  let chapter = "wake";
  let losing = false;
  const byId = Object.fromEntries(lines.map((l) => [l.id, l]));
  const side = []; // routines that run beside the chapter
  const speech = []; // The chapter and its side routines share one voice.

  function* wait(seconds, each) {
    for (let t = 0; t < seconds; t += dt) {
      each?.(clamp(t / seconds, 0, 1), t);
      yield;
    }
    each?.(1, seconds);
  }
  /** One line. In a scene a press of A goes on to what follows. */
  function* say(id, by = null) {
    const line = byId[id];
    if (!line) return;
    speech.push(line);
    while (speech[0] !== line || voice.speaking) yield;
    by?.play("talkhands");
    voice.say(line);
    for (let t = 0; voice.speaking; t += dt) {
      if (watching && t > 0.5 && input.accept) voice.stop();
      yield;
    }
    by?.play("stand");
    yield* wait(0.25);
    speech.shift();
  }
  const beside = (what) => side.push(what);
  const lookOn = (on) => {
    watching = on;
    if (on) player.calm();
  };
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
  const looksAt = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);

  const HOME = place.last.userData.home; // where the last lantern belongs
  function hangLast() {
    place.last.position.set(HOME.x, HOME.y, HOME.z);
    place.last.rotation.y = HOME.turn;
    place.last.scale.setScalar(1);
  }

  /** The town on the square, waiting for the last lantern. */
  function gather() {
    crowd.stop();
    crowd.quiet = true;
    const ring = [["halvard", -3.6, -7.6], ["maja", 3.6, -8.4], ["kol", 6.4, -6.6], ["ferenc", -6.2, -5.4], ["town-1", 5.6, -3.8], ["town-2", 7.6, -4.4], ["town-3", -7.6, -3.2], ["town-4", -5.4, -9.4]];
    for (const [id, x, z] of ring) crowd.put(id, x, z, looksAt(x, z, HOOK.x, HOOK.z));
    crowd.put("berta", HOOK.x - 1.4, HOOK.z + 1.5, 0.4);
    crowd.put("jory", 0.9, 26.6, Math.PI);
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
    houses.shut = true;
    crowd.stop();
    crowd.quiet = true;
    place.hour = 1;
    place.gate = 1;
    place.last.visible = true;
    hangLast();
    place.last.userData.cold(true);
    lampsOut();
    for (const p of crowd.people) p.gone = true;
    Object.assign(crowd.put("jory", 0.9, 25, 0), { lying: 1 });
    crowd.put("kol", FORGE.x, FORGE.z, -1.9);
    for (const id of BURN) place.burn(id, 1);
    burnt();
  }

  const CHAPTERS = {
    /** Three knocks out of an old evening wake her. The bed beside hers is made, and empty. */
    *wake() {
      const home = houses.find("home");
      const at = (x, z, y = 0) => home.toWorld(x, z, y);
      const [bed, floor] = [at(BED.x, BED.z, BED.high), at(BED.x, 0.7)];
      crowd.quiet = true;
      lookOn(true);
      player.place(bed.x, bed.z, home.turn);
      player.rest = bed.clone();
      player.pose("knockdown", { from: 1.05, hold: true, fade: 0 });
      cam.place(player, home.turn);
      cam.show({ from: at(0.5, 1.5, 1.9), at: at(-1.9, -1.2, 0.6), rate: 0.4 }, true);
      if (voice.hasOpening) {
        veil.dark = 1;
        yield* wait(0.65); // Let the browser resume audio before the first knock.
        yield* knock();
        for (const id of ["pro-1", "pro-2", "pro-3", "pro-4"]) yield* say(id);
        yield* wait(0.8);
        yield* knock();
        yield* dark(0, 0.5);
      }
      yield* wait(0.3);
      beside(say("wake-1"));
      yield* wait(player.pose("getup", { rate: 0.75, fade: 0.25 }), (t) => player.rest.lerpVectors(bed, floor, smoothstep(t, 0.15, 0.85)));
      player.rest = null;
      yield* wait(0.2);
      // She looks at the other bed
      cam.show({ from: at(0.2, 1.7, 1.7), at: at(-2.9, -1.2, 0.7), rate: 0.9 });
      const other = at(-3.05, -1.2);
      const from = player.heading;
      const turn = looksAt(floor.x, floor.z, other.x, other.z) - from;
      const by = Math.atan2(Math.sin(turn), Math.cos(turn));
      yield* wait(0.6, (t) => player.place(floor.x, floor.z, from + by * t));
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
      const table = houses.find("inn").toWorld(-3.3, 0.3);
      const keeper = who("ferenc");
      const soup = keeper.lines.findIndex((l) => l.id === "fer-6");
      keeper.lines = keeper.lines.slice(0, soup); // he says it when she has come back from her memory
      let remembered = false;
      crowd.greets = true;
      while (crowd.heard < ENOUGH || crowd.partner || far(HOOK.x, HOOK.z) > 9 || houses.inside) {
        if (!remembered && keeper.next >= keeper.lines.length && !crowd.partner && far(table.x, table.z) < 2.6) {
          remembered = true;
          yield* CHAPTERS.memory();
        }
        place.hour += (clamp(crowd.heard / ENOUGH, 0, 1) * 0.85 - place.hour) * Math.min(1, dt * 0.25);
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
      const { hour } = place;
      const music = sound.music;
      const keeper = who("ferenc");
      const home = [keeper.pos.x, keeper.pos.z, keeper.rest];
      crowd.stop();
      crowd.quiet = true;
      lookOn(true);
      yield* dark(1, 0.9);
      place.hour = 0;
      place.golden = 1;
      sound.music = "music-thaw";
      const smith = stand("korbi", -1.95, 0.75, -3.6, 0.4);
      const friend = stand("sabri", -1.95, -0.15, -3.6, 0.5);
      stand("ferenc", -4.75, 0.3, -2, 0.3);
      const seat = at(-3.3, 1.75);
      player.place(seat.x, seat.z, inn.turn + Math.PI);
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
      place.golden = 0;
      place.hour = hour;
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
      stock.want(["wolves", "frozen", "fox-ice"]);
      lookOn(true);
      yield* dark(1);
      gather();
      place.hour = 1;
      place.gate = 0;
      player.place(HOOK.x + 0.7, HOOK.z + 4.4, Math.PI);
      cam.place(player);
      yield* wait(0.4);
      yield* dark(0);
      const berta = who("berta");
      cam.show({ from: V(HOOK.x + 4.4, 1.9, HOOK.z + 5.8), at: V(HOOK.x - 0.4, 1.1, HOOK.z + 2.4), rate: 1.4 });
      yield* say("feast-1", berta);
      place.last.visible = true;
      place.last.userData.cold(false);
      place.last.scale.setScalar(0.42);
      let carried = true;
      beside((function* () {
        while (carried) {
          place.last.position.set(player.pos.x + Math.sin(player.heading) * 0.34, player.pos.y + 1.05, player.pos.z + Math.cos(player.heading) * 0.34);
          yield;
        }
      })());
      cam.show(null);
      lookOn(false);
      while (far(HOOK.x, HOOK.z) > 1.1) yield;

      // She hangs it up
      lookOn(true);
      player.heading = looksAt(player.pos.x, player.pos.z, HOOK.x, HOOK.z);
      carried = false;
      yield;
      const from = place.last.position.clone();
      yield* wait(1, (k) => {
        place.last.position.lerpVectors(from, V(HOME.x, HOME.y, HOME.z), smoothstep(k, 0, 1));
        place.last.scale.setScalar(lerp(0.42, 1, k));
      });
      hangLast();
      cam.show({ from: V(HOOK.x + 1.9, 1.5, HOOK.z + 2.6), at: V(HOOK.x, 1.9, HOOK.z), rate: 1.3 });
      yield* say("feast-2");
      yield* wait(1);
      place.last.userData.cold(true);
      sound.play("transform-ice", { volume: 0.5 });
      fx.burst(V(HOME.x, HOME.y - 0.7, HOME.z), 14, 1.4, ICE);
      yield* wait(0.6);
      // The other lanterns go out, one after the other, down to the gate
      const order = place.lamps.map((lamp, i) => ({ i, d: Math.hypot(lamp.x - HOOK.x, lamp.z - HOOK.z) })).sort((a, b) => a.d - b.d);
      cam.show({ from: V(-0.6, 4.2, HOOK.z - 1), at: V(0, 1.4, 22), rate: 1.2 });
      for (const { i } of order) {
        place.light(i, false);
        sound.play("fire-bowl-out", { at: place.lamps[i], volume: 0.7, gap: 0 });
        yield* wait(0.3);
      }
      const kol = who("kol");
      cam.show({ from: V(kol.pos.x - 2.4, 1.6, kol.pos.z + 1.6), at: V(kol.pos.x, 1.5, kol.pos.z), rate: 2 }, true);
      yield* say("feast-3", kol);
      yield* wait(0.8);
      yield* knock();
      yield* wait(0.7);
      const old = who("halvard");
      cam.show({ from: V(old.pos.x + 2.2, 1.6, old.pos.z + 1.8), at: V(old.pos.x, 1.5, old.pos.z), rate: 1 }, true);
      yield* say("feast-4", old);
      const her = player.pos;
      cam.show({ from: V(her.x + 1.3, 1.2, her.z + 1.9), at: V(her.x, 1.1, her.z), rate: 0.8 }, true);
      player.heading = 0;
      yield* say("feast-5");
      const jory = who("jory");
      cam.show({ from: V(-1.6, 1.7, 22), at: V(0.4, 1.4, 29), rate: 0.6 }, true);
      crowd.send(jory, 0.4, 27.9, 2);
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
        sound.play("gate-open", { at: V(0, 2, 28), volume: 1.1 });
        const open = place.gate;
        const eyes = wolves.come([[-0.9, 46], [0.8, 45], [0.1, 49], [1.6, 50]]);
        for (const wolf of eyes) wolf.run((function* () { for (;;) yield; })());
        yield* wait(1.6, (k) => (place.gate = lerp(open, 1, smoothstep(k, 0, 1))));
        cam.show({ from: V(-1.1, 1.9, 23.5), at: V(0.3, 1, 44), rate: 1.4 });
        yield* wait(1.4);
        for (const wolf of eyes) {
          const [x, z] = [wolf.pos.x * 1.5, 16];
          wolf.run((function* () {
            for (let t = 0; t < 4 && wolf.pos.z > z; t += dt) {
              wolf.turn(6, Math.atan2(x - wolf.pos.x, z - wolf.pos.z));
              wolf.speed += (8 - wolf.speed) * Math.min(1, dt * 3);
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
        cam.show({ from: V(3.4, 3.2, 1), at: V(-3.5, 3.2, 14), rate: 1.8 }, true);
        for (const id of ["halvard", "ferenc", "maja", "berta", "town-1", "town-2", "town-3", "town-4"]) flee(id);
        for (const id of BURN) {
          sound.play("fire-bowl-light", { gap: 0 });
          const house = houses.find(id);
          beside(wait(4, (k) => (place.burn(id, k), houses.char(house, k))));
          yield* wait(0.5);
        }
        crowd.put("kol", FORGE.x, FORGE.z, -1.9);
        cam.show({ from: V(6.6, 1.9, 4.6), at: V(FORGE.x, 1.3, FORGE.z), rate: 1.8 });
        yield* wait(2.2);
        wolves.clear();
        wolves.come([[-3, 17], [3, 18]]);
      }
      sound.music = "music-golem";
      if (again) {
        player.place(0, -5, 0.8);
        cam.place(player);
        wolves.come([[-3, 17], [3, 18]]);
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
      const mid = player.pos.clone().lerp(kol.pos, 0.5);
      cam.show({ from: V(mid.x - 1.2, 1.7, mid.z + 3.2), at: V(mid.x, 1.15, mid.z), rate: 2 });
      yield* say("att-1", kol);
      can.sword = true;
      fx.flash(V(player.pos.x, 1, player.pos.z), FIRE, 10);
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
        player.place(FORGE.x - 2, FORGE.z, -Math.PI / 2);
        cam.place(player);
        sound.music = "music-golem";
        yield* dark(0);
        lookOn(false);
      }
      wolves.clear();
      wolves.come([[4, 6], [3.5, -3]]);
      const before = wolves.thawed;
      let told = false;
      while (wolves.alive.length) {
        if (!told && wolves.thawed > before) {
          told = true;
          beside(say("att-4"));
        }
        yield;
      }
      const doors = [["workshop", ["maja", "town-2"]], ["home", ["halvard", "berta"]], ["street-2", ["town-3", "town-4"]]];
      for (const [i, [id, people]] of doors.entries()) {
        const house = houses.find(id);
        const out = (s, d) => {
          const p = house.step.clone().lerp(house.door, -d);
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
        yield* glance(V(lerp(house.step.x, 0, 0.45), 2.6, lerp(house.step.z, 0, 0.45)), house.door.clone().setY(1), 2);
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
              crowd.send(berta, lamp.x * 0.75, lamp.z, 2.2);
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
      const keeper = crowd.put("ferenc", inn.step.x - 0.4, inn.step.z + 1, inn.turn);
      const maja = crowd.put("maja", inn.step.x - 0.3, inn.step.z - 1.1, inn.turn);
      yield* glance(V(inn.step.x + 5, 2, inn.step.z + 2.5), V(inn.step.x - 0.4, 1.3, inn.step.z), 1.6);
      while (speech.length) yield; // Let Halvard and Berta finish even if the last pack fell quickly.
      yield* say("att-6", keeper);
      while (far(inn.step.x, inn.step.z) > 3.2) yield;
      lookOn(true);
      cam.show({ from: V(maja.pos.x + 2.6, 1.5, maja.pos.z - 1.4), at: V(maja.pos.x, 1.2, maja.pos.z), rate: 2 });
      yield* say("att-8", maja);
      yield* say("att-9");
      yield* say("att-10", maja);
      yield* CHAPTERS.kol();
    },

    /** Kol and the white wolf. */
    *kol() {
      const kol = crowd.put("kol", FORGE.x - 1.5, FORGE.z, -Math.PI / 2);
      const { leader } = wolves;
      leader.reset({ x: 3, z: 1.6, heading: Math.PI / 2 });
      leader.run((function* () { for (;;) yield; })());
      cam.show({ from: V(8.4, 1.5, 6), at: V(7, 1.2, 1.2), rate: 1.2 }, true);
      yield* say("att-11", kol);
      yield* wait(1.4, () => (leader.speed = 1.6));
      leader.speed = 0;
      yield* say("att-12", kol);
      const [other] = wolves.come([[9.5, 9.5]]);
      other.run((function* () {
        while (Math.hypot(other.pos.x - kol.pos.x, other.pos.z - kol.pos.z) > 0.9) {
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
      other.actor.root.visible = false;
      leader.actor.root.visible = false;
      player.place(kol.pos.x - 0.9, kol.pos.z + 0.5, 1.9);
      cam.show({ from: V(kol.pos.x - 2.2, 1.4, kol.pos.z + 2.6), at: V(kol.pos.x, 0.5, kol.pos.z), rate: 0.6 }, true);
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
        Object.assign(crowd.put("kol", FORGE.x - 1.5, FORGE.z, -Math.PI / 2), { lying: 1 });
        yield* dark(0);
      }
      place.ember = 0.3;
      sound.music = "music-golem";
      player.place(CRYSTAL.x + 3, CRYSTAL.z + 2.5, -2.27); // the crystal before her, not between her and the camera
      cam.show(null);
      cam.place(player);
      lookOn(false);
      wolves.clear();
      wolves.come([[8, 8], [-8, 8], [-9, -5], [9, -6], [0, 12], [2, -13]]);
      // Whoever fights well holds out longer, but there are too many
      for (let t = 0; t < 26 && player.cold < 5; t += dt) {
        if (wolves.alive.length < 5) wolves.come([[(Math.random() - 0.5) * 18, 13]]);
        yield;
      }
      lookOn(true);
      for (const wolf of wolves.alive) wolf.hold();
      player.place(CRYSTAL.x + 0.7, CRYSTAL.z + 1.15, Math.PI + 0.55);
      cam.show({ from: V(CRYSTAL.x + 3.4, 1.3, CRYSTAL.z + 3), at: V(CRYSTAL.x + 0.3, 1.2, CRYSTAL.z + 0.6), rate: 1.4 }, true);
      yield* say("fox-1");
      const start = place.crystal.position.clone();
      yield* wait(1.3, (k) => {
        place.ember = 0.3 + k;
        place.crystal.position.lerpVectors(start, V(player.pos.x, 0.9, player.pos.z), k * k);
        fx.swirl(player.pos, 1.4, 0.8, 2, FIRE);
      });
      place.crystal.visible = false;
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
      const maja = crowd.put("maja", -9.5, -1, Math.PI / 2);
      const { leader } = wolves;
      leader.reset({ x: -4.5, z: -0.6, heading: -Math.PI / 2 });
      leader.run((function* () { for (;;) yield; })());
      sound.music = "music-court";
      cam.show({ from: V(-7.6, 1.3, 3.4), at: V(-7.4, 0.9, -0.8), rate: 1 }, true);
      yield* wait(1.3, () => (leader.speed = 2));
      leader.speed = 0;
      yield* say("fox-2", maja);
      yield* wait(1);
      leader.run((function* () {
        for (;;) {
          leader.turn(5, looksAt(leader.pos.x, leader.pos.z, RIDGE.x, RIDGE.z));
          leader.speed += (7 - leader.speed) * Math.min(1, dt * 3);
          yield;
        }
      })());
      yield* wait(1.2);
      while (stock.missing) yield;
      sabri.show(true);
      cam.show({ from: V(player.pos.x - 1, 1, player.pos.z + 3), at: V(RIDGE.x, RIDGE.y, RIDGE.z), rate: 1.6 });
      yield* wait(1);
      leader.halt();
      leader.actor.root.visible = false;
      yield* say("fox-3");
      cam.show({ from: V(RIDGE.x - 2.4, RIDGE.y + 0.9, RIDGE.z + 4.6), at: V(RIDGE.x, RIDGE.y + 1, RIDGE.z), rate: 0.5 }, true);
      yield* say("fox-4");
      yield* knock();
      fx.burst(V(RIDGE.x, RIDGE.y + 0.8, RIDGE.z), 40, 4, ICE);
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
      place.crystal.visible = false;
      place.last.visible = false;
      lampsOut();
      // Three lanterns for the dead
      const near = place.lamps.map((l, i) => ({ i, d: Math.hypot(l.x, l.z + 2) })).sort((a, b) => a.d - b.d);
      for (const { i } of near.slice(0, 3)) place.light(i, true);
      for (const id of BURN) place.burn(id, 0);
      burnt();
      for (const p of crowd.people) Object.assign(p, { gone: true, lines: [], next: 0 });
      const words = (...ids) => ids.map((id) => byId[id]).filter(Boolean);
      const old = crowd.put("halvard", -1.2, 25, Math.PI);
      old.lines = words("morn-1", "morn-2", "morn-3", "morn-4", "morn-5", "item-1", "item-3");
      crowd.put("maja", 6.5, -7, -0.6).lines = words("item-2", "morn-6", "morn-6b");
      crowd.put("ferenc", -8.4, -1.6, Math.PI / 2).lines = words("morn-7");
      crowd.put("child-1", BASE.x - 0.35, BASE.z + 0.1, -0.7, 0.55).lines = words("morn-8", "morn-9");
      for (const [id, x, z, line] of [["town-1", 4.2, 10, "safe-1"], ["town-4", -4.6, 13, "safe-2"]]) crowd.put(id, x, z, 0.5).lines = words(line);
      crowd.quiet = false;
      player.place(0.5, -7.5, 0);
      cam.place(player);
      lookOn(false);
      yield* dark(0, 1.6);
      while (old.next < old.lines.length || crowd.partner) yield;
      crowd.quiet = true;
      yield* say("morn-10", old);
      yield* say("morn-11");
      sound.play("gate-open", { at: V(0, 2, 28), volume: 0.8 });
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
      routine = CHAPTERS[chapter]({ again: true });
      yield;
    },
  };

  return {
    CHAPTERS: ["wake", "town", "feast", "attack", "doors", "ember", "morning"],
    get chapter() {
      return chapter;
    },
    get watching() {
      return watching;
    },
    /** at: a chapter to begin with. */
    begin(at = "wake") {
      chapter = at;
      if (at === "town") {
        const home = houses.find("home");
        player.place(home.step.x, home.step.z, home.turn);
        cam.place(player);
      }
      if (["attack", "doors", "ember"].includes(at)) {
        veil.dark = 1;
        routine = CHAPTERS[at]({ again: true });
      } else routine = CHAPTERS[at]();
    },
    update(seconds, wishes) {
      dt = seconds;
      input = wishes;
      if (player.frozen && !losing) {
        losing = true;
        routine = CHAPTERS.lost();
      }
      if (!player.frozen) losing = false;
      for (let i = side.length - 1; i >= 0; i--) if (side[i].next().done) side.splice(i, 1);
      routine?.next();
    },
  };
}
