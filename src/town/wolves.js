// The ice wolves. They circle her, and one or two at a time jump. A beaten wolf does not die: the ice bursts off it and it runs.
import { createActor } from "../boss/actor.js";
import { FIRE, ICE } from "../boss/effects.js";
import { createFoe, rand } from "../boss/foe.js";
import { createSkin } from "../boss/skin.js";
import { Vector3 } from "../core/babylon.js";
import { twin } from "../core/shade.js";
import { GATE } from "./plan.js";

const JUMPERS = 2; // at the same time
const PACK = 6;
const WOODS = { x: GATE.x, z: 43 }; // where they run to

/** another(): one more wolf, see copy() in stage.js, with idle, walk, run, leap, alert, howl. white: the picture of the leader's fur. Returns the pack and its big white leader. */
export function createWolves(game, { light }, another, white) {
  const { player, fx, sound, hazards, place, camera } = game;
  const all = [];
  /** How many jump right now. Counted, not kept: a scene may stop a wolf in the middle of its jump. */
  const jumping = () => all.filter((wolf) => wolf.alive && wolf.jumps).length;
  let thawed = 0;

  function make(size, leads) {
    const { root: model, meshes, moves } = another();
    for (const mesh of meshes) {
      mesh.material = twin(mesh.material, "wolf");
      if (leads) mesh.material.albedoTexture = white;
      mesh.alwaysSelectAsActiveMesh = true; // its box does not follow the moves
    }
    light.shade(meshes);
    const actor = createActor(model, moves, { paces: { walk: 1.4, run: 6.5 } });
    model.scaling.scaleInPlace(size);
    const skin = createSkin(model, { glow: 0.7, all: 1 });
    const cast = { actor, skin, moves: {}, update: (dt, speed) => actor.update(dt, speed) };
    const side = Math.random() < 0.5 ? -1 : 1;

    const level = () => Math.abs(place.floor(foe.pos.x, foe.pos.z) - place.floor(player.pos.x, player.pos.z)) < 0.9; // it does not jump up a cliff
    function* brain(foe) {
      foe.open = true; // every blow counts
      foe.jumps = false;
      // Closer, then around her
      yield* foe.go(5.6, 5, () => foe.distance() < 4.2 && level(), { most: 5 });
      if (!level()) return;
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

    const foe = Object.assign(createFoe(game, cast, {
      radius: 0.5 * size, health: 3, armour: 1, high: 0.9 * size, reel: 1, brain,
      onDown() {
        foe.jumps = false;
        thawed++;
        const at = Object.assign(foe.pos.clone(), { y: 0.5 });
        fx.burst(at, 30, 3.5, ICE);
        fx.flash(at, FIRE, 1.6);
        sound.play("ice-break", { at: foe.pos, volume: 0.9 });
        foe.ember = 1;
        foe.run(away());
      },
    }), { melts: 3, seen: 9 }); // the ember in her thaws a wolf at one touch of the fox. m from which the camera turns to it
    const ahead = new Vector3();
    const inSight = () => {
      foe.pos.subtractToRef(camera.globalPosition, ahead);
      const away = ahead.length();
      return away < 45 && Vector3.Dot(ahead, camera.getForwardRay().direction) > away * 0.5;
    };
    /** Shakes itself, and runs for the gate and the woods. */
    function* away() {
      foe.speed = 0;
      yield* foe.wait(1.1);
      // Never before her eyes: it is gone once she looks elsewhere, or once the woods hide it
      for (let t = 0; t < 5 || (t < 40 && inSight()); t += foe.dt) {
        const to = place.next(foe.pos, WOODS);
        foe.turn(5, Math.atan2(to.x - foe.pos.x, to.z - foe.pos.z));
        foe.speed += (6.5 - foe.speed) * Math.min(1, foe.dt * 3);
        yield;
      }
      foe.speed = 0;
      actor.seen = false;
    }
    /** A scene takes over: it stands still and looks at her. */
    foe.hold = () => {
      foe.jumps = false;
      foe.run((function* () { for (;;) yield (foe.speed = 0, foe.turn(4)); })());
    };
    actor.seen = false;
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
      const free = pack.filter((w) => !w.alive).sort((a, b) => a.actor.seen - b.actor.seen);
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
        wolf.actor.seen = false;
      }
    },
    /** The one she turns to. */
    nearest() {
      return all.filter((w) => w.alive).sort((a, b) => a.distance() - b.distance())[0] ?? null;
    },
    update(dt) {
      for (const wolf of all) if (wolf.actor.seen) wolf.update(dt);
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
