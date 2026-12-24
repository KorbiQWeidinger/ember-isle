// The ice wolves. They circle her, and one or two at a time jump. A beaten wolf does not die: the ice bursts off it and it runs.
import * as THREE from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { createActor } from "../boss/actor.js";
import { FIRE, ICE } from "../boss/effects.js";
import { createFoe, rand } from "../boss/foe.js";
import { createSkin } from "../boss/skin.js";

const JUMPERS = 2; // at the same time
const PACK = 6;

/** gltf: with idle, walk, run, leap, alert, howl. white: the picture of the leader's fur. ribbon: what it wears. Returns the pack and its big white leader. */
export function createWolves(game, scene, gltf, { white, ribbon }) {
  const { player, fx, sound, hazards, place } = game;
  const all = [];
  /** How many jump right now. Counted, not kept: a scene may stop a wolf in the middle of its jump. */
  const jumping = () => all.filter((wolf) => wolf.alive && wolf.jumps).length;
  let thawed = 0;

  function make(size, leads) {
    const model = clone(gltf.scene);
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.material = o.material.clone();
      if (leads) o.material.map = white;
    });
    if (leads) {
      // Sabri's ribbon, around the neck as it is drawn at rest
      const neck = model.getObjectByName("neck1");
      const worn = new THREE.Group().add(ribbon.clone());
      model.updateMatrixWorld(true);
      worn.scale.set(1, 1, 1.7);
      worn.rotation.x = 0.75;
      worn.position.set(0, 0.62, 0.42);
      model.add(worn);
      neck.attach(worn);
    }
    const actor = createActor(model, gltf.animations, { paces: { walk: 1.4, run: 6.5 } });
    model.scale.multiplyScalar(size);
    scene.add(actor.root);
    const skin = createSkin(model, { glow: 0.7, all: 1 });
    const cast = { actor, skin, moves: {}, update: (dt, speed) => actor.update(dt, speed) };
    const side = Math.random() < 0.5 ? -1 : 1;

    function* brain(foe) {
      foe.open = true; // every blow counts
      foe.jumps = false;
      // Closer, then around her
      yield* foe.go(5.6, 5, () => foe.distance() < 4.2, { most: 4 });
      const wait = rand(0.5, 1.8);
      for (let t = 0; t < wait || jumping() >= JUMPERS; t += foe.dt) {
        const to = foe.towards();
        foe.turn(4, to + side * (foe.distance() < 3.4 ? 1.9 : 1.2));
        foe.speed += (2.6 - foe.speed) * Math.min(1, foe.dt * 4);
        yield;
      }
      foe.jumps = true;
      foe.speed = 0;
      foe.actor.play("alert", { fade: 0.12 });
      sound.play("golem-raise", { at: foe.pos, rate: 1.9, volume: 0.5 });
      yield* foe.wait(0.55, () => foe.turn(7));
      foe.actor.play("leap", { rate: 1.15, fade: 0.08, out: 0.2 });
      let bitten = false;
      yield* foe.wait(0.5, (k) => {
        foe.speed = 8.5 * (1 - k * 0.5);
        if (!bitten && k > 0.35 && hazards.blow(foe, { reach: 1.25 * size, wide: 1, heavy: false, over: 0.9 })) bitten = true;
      });
      foe.jumps = false;
      yield* foe.wait(rand(0.7, 1.2), () => (foe.speed *= Math.exp(-foe.dt * 7)));
    }

    const foe = createFoe(game, cast, {
      radius: 0.5 * size, health: 3, armour: 1, high: 0.9 * size, reel: 1, brain,
      onDown() {
        foe.jumps = false;
        thawed++;
        const at = foe.pos.clone().setY(0.5);
        fx.burst(at, 30, 3.5, ICE);
        fx.flash(at, FIRE, 14);
        sound.play("ice-break", { at: foe.pos, volume: 0.9 });
        foe.ember = 1;
        foe.run(away());
      },
    });
    /** Shakes itself, and runs for the gate and the woods. */
    function* away() {
      foe.speed = 0;
      yield* foe.wait(1.1);
      for (let t = 0; t < 9; t += foe.dt) {
        const inTown = foe.pos.z < 27;
        const to = inTown ? { x: Math.abs(foe.pos.z) < 24 ? 0 : foe.pos.x * 0.6, z: Math.min(foe.pos.z + 8, 32) } : { x: foe.pos.x * 1.5, z: foe.pos.z + 9 };
        foe.turn(5, Math.atan2(to.x - foe.pos.x, to.z - foe.pos.z));
        foe.speed += (6.5 - foe.speed) * Math.min(1, foe.dt * 3);
        place.keepInside(foe.pos, 0.3);
        yield;
      }
      foe.speed = 0;
      actor.root.visible = false;
    }
    /** A scene takes over: it stands still and looks at her. */
    foe.hold = () => {
      foe.jumps = false;
      foe.run((function* () { for (;;) yield (foe.speed = 0, foe.turn(4)); })());
    };
    actor.root.visible = false;
    return foe;
  }

  const pack = Array.from({ length: PACK }, () => make(1, false));
  const leader = make(1.45, true);
  all.push(...pack, leader);
  return {
    pack, leader,
    get thawed() {
      return thawed;
    },
    /** Those that still fight. */
    get alive() {
      return all.filter((w) => w.alive);
    },
    /** at: [[x, z], ...]: as many wolves come from there. health: blows it takes. */
    come(at) {
      const free = pack.filter((w) => !w.alive).sort((a, b) => a.actor.root.visible - b.actor.root.visible);
      return at.slice(0, free.length).map(([x, z], i) => {
        free[i].reset({ x, z, heading: Math.atan2(player.pos.x - x, player.pos.z - z) });
        free[i].start();
        return free[i];
      });
    },
    clear() {
      for (const wolf of all) {
        wolf.jumps = false;
        wolf.halt();
        wolf.actor.root.visible = false;
      }
    },
    /** The one she turns to. */
    nearest() {
      return all.filter((w) => w.alive).sort((a, b) => a.distance() - b.distance())[0] ?? null;
    },
    strike(blow) {
      let hit = false;
      for (const foe of all) {
        if (!foe.inReach(player.pos, player.heading, blow.reach)) continue;
        const d = foe.distance() || 1;
        const [dx, dz] = [(player.pos.x - foe.pos.x) / d, (player.pos.z - foe.pos.z) / d];
        const at = new THREE.Vector3(foe.pos.x + dx * 0.35, 0.65, foe.pos.z + dz * 0.35);
        foe.hurt(player.form === "fox" ? 3 : blow.damage, at); // the ember in her thaws a wolf at one touch
        fx.scorch(at, { x: dx, z: dz }, 0.25);
        hit = true;
      }
      return hit;
    },
    update(dt) {
      for (const wolf of all) if (wolf.actor.root.visible) wolf.update(dt);
      // They do not stand in each other
      for (const a of all) for (const b of all) {
        if (a === b || !a.alive || !b.alive) continue;
        const [dx, dz] = [a.pos.x - b.pos.x, a.pos.z - b.pos.z];
        const d = Math.hypot(dx, dz);
        if (d > 1.1 || d < 1e-3) continue;
        a.pos.x += (dx / d) * dt * 1.5;
        a.pos.z += (dz / d) * dt * 1.5;
      }
    },
  };
}
