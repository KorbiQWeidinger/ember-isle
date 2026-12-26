// What all three enemies share. What they do is written as routines (generators): each `yield` waits for the next frame.
import { Vector3 } from "../core/babylon.js";
import { between as rand, clamp, wrap } from "../core/numbers.js";
import { show } from "../core/space.js";
import { FIRE, ICE } from "./effects.js";

export { rand, wrap };
export const pick = (list) => list[Math.floor(Math.random() * list.length)];

/**
 * game: { player, fx, sound, place, hazards, shake }. cast: { actor, skin, moves }, from cast.js.
 * armour: the share of a blow that gets through while he is not open. brain(foe): the routine he follows.
 */
export function createFoe(game, cast, { radius, health, armour, high, reel = 4, brain, onHurt, onDown }) {
  const { player, fx, sound, place } = game;
  const { actor, skin, moves } = cast;
  const pos = new Vector3();
  let routine = null;
  let steady = 0; // s until he can stumble again
  let left = health;
  let shown = 0;
  let taken = 0; // in this opening
  let rock = { x: 0, z: 0, vx: 0, vz: 0 };
  const spot = new Vector3();
  const walker = place.walker(radius, high, true);

  const foe = {
    cast, actor, skin, moves, pos, radius, high,
    heading: 0,
    speed: 0,
    alive: false,
    open: false, // every blow counts now
    ember: null, // shown instead of his wounds, if set
    dt: 0,
    get health() {
      return left;
    },
    get wounds() {
      return 1 - left / health;
    },
    solid: () => (actor.seen ? [{ x: pos.x, z: pos.z, r: radius * 0.75 }] : []),

    /** keep: the share of his wounds that stays, when she tries again. */
    reset({ x, z, heading = 0, y = 0, keep = 0 }) {
      pos.set(x, y, z);
      Object.assign(foe, { heading, speed: 0, open: false, ember: null, alive: false });
      left = health - (health - Math.max(left, 0)) * keep;
      shown = taken = steady = 0;
      routine = null;
      actor.stop(0);
      skin.ember.value = skin.gone.value = 0;
      actor.seen = true;
    },
    /** Starts to fight. */
    start() {
      foe.alive = true;
      routine = brain(foe);
    },
    /** Does something else instead of what he was doing. */
    run(next) {
      routine = next;
    },
    /** A heavy blow makes him stumble and breaks off what he was about to do. He does not open for it, and it cannot be done again and again. */
    stagger(seconds = 0.8) {
      if (!foe.alive || foe.open || foe.flying || steady > 0) return false;
      steady = 5;
      routine?.return();
      fx.zones.callOff();
      cast.look = null;
      foe.speed = 0;
      actor.play("hit", { fade: 0.06, out: 0.35 });
      routine = foe.wait(seconds);
      return true;
    },
    halt() {
      foe.alive = foe.open = false;
      foe.speed = 0;
      routine = null;
    },

    // ---- For the routines
    distance: () => Math.hypot(player.pos.x - pos.x, player.pos.z - pos.z),
    /** Towards her, by way of the stairs where there are any. */
    towards() {
      const way = place.next?.(pos, player.pos) ?? player.pos;
      return Math.atan2(way.x - pos.x, way.z - pos.z);
    },
    /** How far he would have to turn to face her. */
    off: () => wrap(foe.towards() - foe.heading),
    turn(rate, to = foe.towards()) {
      const off = wrap(to - foe.heading);
      const step = clamp(off, -rate * foe.dt, rate * foe.dt);
      foe.heading += step;
      return Math.abs(off);
    },
    /** A point in front of him: m to his left, m ahead. */
    point: (side, ahead, y = 0) => new Vector3(pos.x + Math.cos(foe.heading) * side + Math.sin(foe.heading) * ahead, y, pos.z - Math.sin(foe.heading) * side + Math.cos(foe.heading) * ahead),
    *wait(seconds, each) {
      for (let t = 0; t < seconds; t += foe.dt) {
        each?.(t / seconds, t);
        yield;
      }
    },
    /** Walks until done() or for at most `most` seconds. */
    *go(speed, turnRate, done, { most = 6, to = null } = {}) {
      for (let t = 0; t < most && !done(); t += foe.dt) {
        const want = to ? Math.atan2(to.x - pos.x, to.z - pos.z) : foe.towards();
        foe.turn(turnRate, want);
        const facing = Math.max(0, Math.cos(wrap(want - foe.heading)));
        foe.speed += (speed * facing - foe.speed) * Math.min(1, foe.dt * 5);
        yield;
      }
      foe.speed = 0;
    },
    /** Out of breath: the moment to strike. */
    *rest(seconds) {
      foe.open = true;
      taken = 0;
      yield* foe.wait(seconds, () => (foe.speed *= Math.exp(-foe.dt * 8)));
      foe.open = false;
    },

    /** She has caught his blow at the right moment: it throws him back, and he stands open. */
    *caught(seconds = 1.6) {
      foe.actor.play("hit", { fade: 0.06 });
      sound.play("sword-hit-full", { at: pos, volume: 0.6 });
      yield* foe.rest(seconds);
    },

    inReach(from, facing, reach) {
      if (!foe.alive) return false;
      return foe.solid().some(({ x, z, r }) => {
        const dx = x - from.x;
        const dz = z - from.z;
        const d = Math.hypot(dx, dz);
        return d < reach + r && (d < r + 0.4 || Math.abs(wrap(Math.atan2(dx, dz) - facing)) < 1.25);
      });
    },
    /** Takes a blow at a point in the world. Returns true if it got through. */
    hurt(damage, at, sure = false) {
      if (!foe.alive) return false;
      const through = foe.open || sure;
      const loss = through ? damage : damage * armour;
      left = Math.max(0, left - loss);
      taken += loss;
      skin.flash.value = through ? 1 : 0.35;
      const from = Math.atan2(at.x - pos.x, at.z - pos.z) - foe.heading;
      const force = through ? 1.1 : 0.4;
      rock.vx -= Math.sin(from) * force;
      rock.vz -= Math.cos(from) * force;
      if (left === 0) {
        foe.halt();
        onDown?.(foe);
      } else {
        onHurt?.(foe, through);
        if (through && taken >= reel) {
          taken = -99; // once in an opening
          if (!actor.move || foe.open) actor.play("hit", { fade: 0.08 });
        }
      }
      return through;
    },

    update(dt) {
      foe.dt = dt;
      steady -= dt;
      if (routine?.next().done) routine = foe.alive ? brain(foe) : null;
      pos.x += Math.sin(foe.heading) * foe.speed * dt;
      pos.z += Math.cos(foe.heading) * foe.speed * dt;
      if (foe.alive && !foe.flying) walker.move(pos, dt);
      else walker.put(place.floor?.(pos.x, pos.z));
      // He rocks away from a blow.
      rock.vx += (-rock.x * 160 - rock.vx * 13) * dt;
      rock.vz += (-rock.z * 160 - rock.vz * 13) * dt;
      rock.x += rock.vx * dt;
      rock.z += rock.vz * dt;
      const { root } = actor;
      root.position.copyFrom(pos);
      root.position.y += foe.alive && !foe.flying ? walker.ground : (place.floor?.(pos.x, pos.z) ?? 0);
      root.rotation.set(rock.z * 0.5, foe.heading, -rock.x * 0.5);
      const want = foe.ember ?? foe.wounds;
      shown += (want - shown) * Math.min(1, dt * 7);
      skin.ember.value = shown < 0.004 ? 0 : shown;
      skin.flash.value *= Math.exp(-dt * 8);
      // Inside flames or ice it shrinks away or grows out of them
      show(actor.model, skin.gone.value < 0.97);
      root.scaling.setAll(1 - 0.75 * skin.gone.value);
      cast.update(dt, foe.speed);
      // He smokes where the fire has taken hold.
      if (shown > 0.05 && actor.seen && Math.random() < dt * 14 * shown) {
        spot.set(pos.x + rand(-1, 1) * radius * 0.6, pos.y + rand(0.2, 0.9) * high, pos.z + rand(-1, 1) * radius * 0.6);
        fx.particles.emit(0, spot.x, spot.y, spot.z, rand(-0.3, 0.3), rand(0.5, 1.4), rand(-0.3, 0.3), rand(0.012, 0.03), rand(0.6, 1.3), FIRE, { drag: 0.5 });
      }
    },
  };
  return foe;
}

// ---- Things that hurt her and live on their own once they are let loose
export function createHazards({ player, fx, sound, shake }) {
  const list = [];
  const add = (update, end) => list.push({ update, end });

  return {
    clear() {
      for (const h of list) h.end?.();
      list.length = 0;
      fx.clear();
    },
    update(dt) {
      for (let i = list.length - 1; i >= 0; i--) {
        if (!list[i].update(dt)) continue;
        list[i].end?.();
        list.splice(i, 1);
      }
    },
    /** A wave that runs outwards over the floor. She has to be in the air when it passes, or far enough away. */
    wave(zone, { speed = 8.5, crush = 1.2, spikes = 26, power = 1, stays = 0.35 } = {}) {
      zone.strike(speed, stays);
      sound.play("ice-burst", { at: zone });
      fx.crown(zone.x, zone.z, zone.reach, speed, spikes);
      fx.mist({ x: zone.x, y: 0.1, z: zone.z }, 26, 4.5, 0.7);
      fx.flash({ x: zone.x, y: 0.5, z: zone.z }, ICE, 7 * power);
      shake(power, zone);
      let past = false;
      const { x, z, reach } = zone;
      let front = 0;
      add((dt) => {
        front += speed * dt;
        const d = Math.hypot(player.pos.x - x, player.pos.z - z);
        if (!past && d <= Math.max(front, crush) && d < reach) {
          past = true;
          if (player.pos.y < 0.28 || d < crush) player.hit({ from: { x, z }, heavy: true, block: false });
        }
        return front > reach;
      });
    },
    /** Ice breaks out along a line. */
    row(zone, speed = 15) {
      zone.strike(speed, 0.45);
      fx.row(zone.x, zone.z, zone.turn, zone.reach, speed);
      sound.play("ice-spikes", { at: zone });
      let front = 0;
      let past = false;
      const { x, z, turn, reach, wide } = zone;
      add((dt) => {
        front += speed * dt;
        const dx = player.pos.x - x;
        const dz = player.pos.z - z;
        const ahead = dx * Math.sin(turn) + dz * Math.cos(turn);
        const side = Math.abs(dx * Math.cos(turn) - dz * Math.sin(turn));
        if (!past && ahead > 0 && ahead < front && ahead > front - 2.5 && side < wide + 0.25) {
          past = true;
          if (player.pos.y < 0.7) player.hit({ from: { x: player.pos.x - Math.sin(turn), z: player.pos.z - Math.cos(turn) }, heavy: true, block: false });
        }
        return front > reach;
      });
    },
    /** One blow in front of someone, now. Returns what it did, as player.hit() does. */
    blow(foe, { reach, wide, ahead = 0, heavy = true, over = 9, block = true }) {
      const from = foe.point(0, ahead);
      const dx = player.pos.x - from.x;
      const dz = player.pos.z - from.z;
      if (Math.hypot(dx, dz) > reach || player.pos.y > over || Math.abs(wrap(Math.atan2(dx, dz) - foe.heading)) > wide) return null;
      return player.hit({ from: foe.pos, heavy, block });
    },
    /** A shard of ice that flies. aim: a unit vector. onReturn(shard): it has come back to the one who threw it. */
    shard(shard, aim, { speed = 14, foe, onReturn }) {
      let life = 2.2;
      let back = false;
      shard.dir.copyFrom(aim);
      const burst = () => {
        fx.burst(shard.pos, 14, 2.6, back ? FIRE : ICE);
        fx.mist(shard.pos, 4, 0.8, 0.25);
        sound.play("ice-break", { at: shard.pos, volume: 0.8 });
      };
      add((dt) => {
        life -= dt;
        shard.dir.scaleAndAddToRef(speed * (back ? 1.5 : 1) * dt, shard.pos);
        if (Math.random() < dt * 60) fx.particles.emit(0, shard.pos.x, shard.pos.y, shard.pos.z, 0, 0, 0, 0.03, 0.35, back ? FIRE : ICE);
        if (back) {
          if (Math.hypot(foe.pos.x - shard.pos.x, foe.pos.z - shard.pos.z) < foe.radius + 0.4) {
            burst();
            onReturn?.(shard);
            return true;
          }
        } else {
          const p = player.pos;
          const top = player.form === "hero" ? 1.4 : 0.75;
          if (Math.hypot(p.x - shard.pos.x, p.z - shard.pos.z) < 0.5 && shard.pos.y > p.y - 0.2 && shard.pos.y < p.y + top + 0.15) {
            const did = player.hit({ from: { x: p.x - shard.dir.x, z: p.z - shard.dir.z }, ice: 0.8 });
            if (did === "perfect") {
              back = true;
              life = 2;
              shard.dir.set(foe.pos.x - shard.pos.x, foe.pos.y + 0.9 - shard.pos.y, foe.pos.z - shard.pos.z).normalize();
              return false;
            }
            if (did) {
              burst();
              return true;
            }
          }
        }
        if (life < 0 || shard.pos.y < 0.05) {
          burst();
          return true;
        }
        return false;
      }, () => fx.shards.remove(shard));
    },
    /** A block of ice that falls on a place and sticks there for a moment. Snow and splinters trickle down ahead of it. */
    icicle(x, z, wait = 0.95) {
      const zone = fx.zones.open({ x, z, reach: 1.5, loose: true });
      const parts = [[0, 0, 2.3], [0.22, 0.1, 1.5], [-0.17, 0.17, 1.25], [0.02, -0.22, 1.05]].map(([dx, dz, long]) => ({ dx, dz, long, turn: rand(0, 6.28), lean: rand(-0.12, 0.12) }));
      const lean = rand(-0.16, 0.16);
      let y = 10.5; // of its lower tip
      let stuck = -1;
      let t = 0;
      let v = 0;
      add((dt) => {
        t += dt;
        if (stuck < 0) {
          zone.warn(t / wait);
          if (Math.random() < dt * 16) fx.trickle(x, 9, z);
          if (t > wait - 0.45) {
            v += 60 * dt;
            y -= v * dt;
          }
          if (y <= -0.55) {
            y = -0.55;
            stuck = 0;
            zone.strike(9, 0.4);
            shake(0.25, { x, z });
            fx.burst({ x, y: 0.4, z }, 18, 3.4, ICE);
            fx.mist({ x, y: 0.1, z }, 7, 1.8, 0.4);
            sound.play("ice-fall", { at: { x, y: 0, z } });
            if (Math.hypot(player.pos.x - x, player.pos.z - z) < 1.15 && player.pos.y < 1) player.hit({ from: { x, z }, block: false });
          }
        } else if ((stuck += dt) > 0.75) return true;
        const grown = Math.min(1, t * 5);
        for (const p of parts) fx.pieces.put("ice-blade", x + p.dx, y + (2.3 - p.long) * 0.35, z + p.dz, p.long * grown, { turn: p.turn, lean: p.lean + lean, wide: 1.35 });
        return false;
      }, () => stuck >= 0 && fx.burst({ x, y: 0.9, z }, 26, 2.8, ICE));
    },
    /** Ice that stays on the floor and slows the heroine down, not the fox. */
    patch(x, z, reach, stays = 5) {
      const zone = fx.zones.open({ x, z, reach });
      zone.strike(6, stays);
      sound.play("ice-grow", { at: zone });
      let t = 0;
      add((dt) => {
        t += dt;
        if (Math.hypot(player.pos.x - x, player.pos.z - z) < reach - 0.3) player.chillFeet();
        return t > stays;
      });
    },
    add,
  };
}
