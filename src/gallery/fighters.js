// Who can be controlled at /play and who can fight at /fight: a body for the player, and an opponent.
import * as THREE from "three";
import { loadElder } from "../elder.js";
import { loadElf } from "../elf.js";
import { loadFox } from "../fox.js";
import { loadGolem, SLAM_LANDS } from "../golem.js";
import { loadInnkeeper } from "../innkeeper.js";
import { RADIUS } from "../player.js";
import { createRival } from "../rival.js";
import { REACH as WAVE } from "../slam.js";
import { createFrost, createShapeshifter } from "../transform.js";

const GOLEM_HEALTH = 12;
const KICK = { hit: 0.6, length: 1.2, next: 1.05, reach: 1.7, damage: 2, speed: 1.4, until: 0.5 };
const SLAM = { hit: SLAM_LANDS + 0.12, length: 2.8, next: 2.7, reach: WAVE, damage: 3, speed: 0, until: 0, around: true };
const REMATCH = 5; // s after the golem was beaten

// A body without a second form, with what player.js and duel.js expect of a shapeshifter.
const single = (name, current, more) => ({ form: name, current, busy: false, minSpeed: 0, chill: 0, burst() {}, settle() {}, ...more });

/**
 * What the player controls. shifter: see createShapeshifter(). transforms: can change form.
 * special(): what the button for changing form does otherwise (optional). names: of what the buttons do.
 */
const BODIES = {
  async hero(group) {
    const [hero, fox] = await Promise.all([loadElf(), loadFox()]);
    return { shifter: createShapeshifter(group, hero, fox), transforms: true, jumps: true, names: { attack: "Strike", special: "Change form" } };
  },
  async golem(group) {
    let own = 0;
    const him = await loadGolem(group, { kneels: true, onHit() {}, onShake: (power) => body.onShake(power) });
    const at = new THREE.Vector3();
    const form = {
      walkSpeed: 1.6,
      runSpeed: 3.6,
      health: GOLEM_HEALTH,
      attack() {
        him.act("kick");
        return KICK;
      },
      special() {
        him.act("slam");
        return SLAM;
      },
      flinch: (dx, dz) => him.feel(at.copy(him.pos).setY(1.6).add(new THREE.Vector3(-dx * 0.6, 0, -dz * 0.6)), true, 1),
      knockDown() {
        him.act("kneel");
        return Infinity;
      },
      standUp: () => him.act(null),
    };
    const shifter = single("golem", form, {
      burst: (where, count) => him.burst(where, count, 0.5),
      update(dt, pos, heading, speed) {
        if (this.chill !== own) him.wounds = own = this.chill;
        him.drive(dt, pos, heading, speed);
      },
    });
    const body = {
      shifter,
      onShake() {},
      names: { attack: "Kick", special: "Ground slam" },
      /** His slam while it is on its way, so that an opponent can get out of it. */
      get slam() {
        return him.threat === null ? null : { left: him.threat, x: him.pos.x, z: him.pos.z, reach: WAVE };
      },
    };
    return body;
  },
  async elder(group) {
    const him = await loadElder();
    group.add(him.root, him.embers);
    const shifter = single("elder", { walkSpeed: him.walkSpeed, runSpeed: him.walkSpeed }, {
      update(dt, pos, heading, speed) {
        him.root.position.copy(pos);
        him.root.rotation.y = heading;
        him.update(dt, speed);
      },
    });
    return { shifter, slow: true, names: { special: "Staff" }, special: () => (him.armed ? him.dismiss() : him.summon()) };
  },
  async innkeeper(group) {
    const him = await loadInnkeeper();
    group.add(him.root);
    const frost = createFrost(him.root);
    const shifter = single("innkeeper", him, {
      update(dt, pos, heading, speed) {
        him.root.position.copy(pos);
        him.root.rotation.y = heading;
        him.update(dt, speed);
        frost(dt, this.chill * 0.85);
      },
    });
    return { shifter, names: { attack: "Strike", special: "Next tool" }, special: him.nextTool };
  },
};

const bodies = new Map();
const kept = (key, load) => {
  if (!bodies.has(key)) {
    const loading = load();
    bodies.set(key, loading);
    loading.catch(() => bodies.delete(key));
  }
  return bodies.get(key);
};

/** kind: as in catalogue.js. The hero and the fox are one body in two forms. */
export function loadBody(kind) {
  const name = kind === "fox" ? "hero" : kind;
  return kept(name, async () => {
    const group = new THREE.Group();
    return Object.assign(await BODIES[name](group), { group });
  });
}

/** An opponent for a player of kind `against`: { group, enemy, arena }; set arena.onHit and arena.onShake. */
export function loadOpponent(kind, against, home) {
  return kept(`${kind} against ${against}`, async () => {
    const group = new THREE.Group();
    const arena = { onHit() {}, onShake() {} };
    if (kind === "golem") {
      const enemy = await loadGolem(group, {
        props: { resolveCollisions() {} },
        home,
        territory: 40,
        kneels: true,
        rematch: REMATCH,
        onHit: (dx, dz) => arena.onHit(dx, dz),
        onShake: (power) => arena.onShake(power),
      });
      if (against === kind) tint(enemy.root);
      return { group, enemy, arena };
    }
    const form = await { hero: loadElf, fox: loadFox, innkeeper: loadInnkeeper }[kind]();
    group.add(form.root);
    if (kind === against || (own(kind) && own(against))) tint(form.root);
    const frost = createFrost(form.root);
    const enemy = createRival(form, kind, { home, size: RADIUS[against], showWounds: (dt, share) => frost(dt, share * 0.85), onHit: (dx, dz) => arena.onHit(dx, dz) });
    return { group, enemy, arena };
  });
}

// The hero and the fox are the same person.
const own = (kind) => kind === "hero" || kind === "fox";

// Colder colours, to tell someone from their double; the hero can also become the fox.
function tint(root) {
  root.traverse((o) => {
    if (o.isSkinnedMesh) o.material.color.multiply(new THREE.Color(0.6, 0.78, 1.15));
  });
}
