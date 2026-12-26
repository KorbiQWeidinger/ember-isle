// The rival with her staff. She keeps her distance, throws ice and glides away when one gets too close for too long.
import { Vector3 } from "../core/babylon.js";
import { ICE } from "./effects.js";
import { createFoe, pick, rand, wrap } from "./foe.js";

const HEALTH = 14;
const ENOUGH = 4.5; // of it in one opening, then she gets away

export function createRival(game, cast, { onDown }) {
  const { hazards, fx, sound, shake, player } = game;
  const { moves } = cast;
  let had = HEALTH;
  let bruises = 0; // blows since she last got away
  let sore = 0; // what she has taken in this opening
  let tired = 0; // attacks since her last rest

  const staffHead = (foe) => cast.staff?.point(1.0, new Vector3()) ?? foe.point(0.3, 0.4, 1.7);

  /** Three shards gather around the staff and fly one by one. The shield can throw them back. */
  function* shards(foe, count = 3) {
    const { hit, rate, clip } = moves.cast;
    foe.actor.play(clip, { rate, out: 0.4 });
    sound.play("staff-charge", { at: foe.pos });
    const made = Array.from({ length: count }, () => fx.shards.add({ long: 0.62 }));
    const settle = (t) => {
      const head = staffHead(foe);
      made.forEach((s, i) => {
        if (s.gone) return;
        const a = t * 3 + (i / count) * 6.283;
        s.pos.set(head.x + Math.sin(a) * 0.55, head.y + 0.15 + Math.cos(a) * 0.3, head.z + Math.cos(a) * 0.55);
        s.dir.set(player.pos.x - s.pos.x, player.pos.y + 0.7 - s.pos.y, player.pos.z - s.pos.z).normalize();
      });
    };
    let t = 0;
    try {
      yield* foe.wait(hit / rate, () => {
        foe.turn(5);
        settle((t += foe.dt));
      });
      for (const s of made) {
        const far = Vector3.Distance(s.pos, player.pos);
        const lead = (far / 14) * 0.55;
        const { x, z } = player.drift;
        const aim = new Vector3(player.pos.x + x * lead - s.pos.x, player.pos.y * 0.5 + 0.75 - s.pos.y, player.pos.z + z * lead - s.pos.z).normalize();
        s.gone = true;
        sound.play("ice-shard", { at: s.pos, gap: 0 });
        hazards.shard(s, aim, {
          foe,
          onReturn: (back) => {
            foe.hurt(2, back.pos, true);
            if (foe.alive) foe.run(stagger(foe));
          },
        });
        yield* foe.wait(0.34, () => {
          foe.turn(5);
          settle((t += foe.dt));
        });
      }
    } finally {
      for (const s of made) if (!s.gone) fx.shards.remove(s);
    }
  }

  /** The staff comes down and ice runs at her. */
  function* spikes(foe, rows = 1) {
    sound.play("staff-charge", { at: foe.pos, rate: 0.85 });
    const { hit, rate, clip } = moves.slam;
    foe.actor.play(clip, { rate, out: 0.4 });
    const lands = hit / rate;
    const zones = Array.from({ length: rows }, () => fx.zones.open({ shape: "line", x: foe.pos.x, z: foe.pos.z, reach: 13, wide: 0.85 }));
    const spread = (i) => (i - (rows - 1) / 2) * 0.42;
    yield* foe.wait(lands, (k) => {
      if (k < 0.7) foe.turn(4);
      const at = foe.point(0, 0.6);
      zones.forEach((zone, i) => {
        zone.move(at.x, at.z, foe.heading + spread(i));
        zone.warn(k * 1.25);
      });
    });
    sound.play("staff-slam", { at: foe.pos });
    shake(0.5, foe.pos);
    fx.flash(foe.point(0, 0.7, 0.3), ICE, 16);
    for (const zone of zones) hazards.row(zone);
  }

  /** She lifts the staff, and ice falls out of the sky around her enemy. */
  function* hail(foe, count) {
    const { hit, rate, clip } = moves.cast;
    foe.actor.play(clip, { rate, out: 0.6 });
    sound.play("staff-charge", { at: foe.pos, rate: 0.7 });
    yield* foe.wait(hit / rate, () => {
      foe.turn(4);
      const head = staffHead(foe);
      fx.swirl(head, 0.3, 0.4, Math.random() < 0.4 ? 1 : 0, ICE);
    });
    fx.flash(staffHead(foe), ICE, 14);
    for (let i = 0; i < count; i++) {
      // The first where she is going, the others around her
      const { x, z } = player.drift;
      const wide = i ? 2.4 : 0.2;
      hazards.icicle(player.pos.x + x * 0.6 + rand(-wide, wide), player.pos.z + z * 0.6 + rand(-wide, wide));
      yield* foe.wait(0.3, () => foe.turn(4));
    }
  }

  function* sweep(foe) {
    const { hit, rate, clip } = moves.sweep;
    foe.actor.play(clip, { rate, out: 0.3 });
    sound.play("rival-attack", { at: foe.pos });
    const zone = fx.zones.open({ shape: "fan", x: foe.pos.x, z: foe.pos.z, reach: 2.6, wide: 1.3 });
    yield* foe.wait(hit / rate, (k) => {
      if (k < 0.75) foe.turn(6);
      foe.speed = k > 0.5 ? 2.4 : 0;
      zone.move(foe.pos.x, foe.pos.z, foe.heading);
      zone.warn(k * 1.2);
    });
    zone.end();
    foe.speed = 0;
    cast.swing = 0.25;
    sound.play("staff-swing", { at: foe.pos });
    const did = hazards.blow(foe, { reach: 2.6, wide: 1.4, heavy: false });
    if (did === "hit") sound.play("rival-laugh", { at: foe.pos });
    if (did === "perfect") yield* stagger(foe);
  }

  function* stagger(foe) {
    foe.speed = 0;
    foe.actor.play("hit", { out: 0.5 });
    sound.play("rival-hurt", { at: foe.pos });
    yield* foe.rest(2.3);
    bruises = 9; // and then away
  }


  /** Away over the ice, with a trail of mist. */
  function* glide(foe) {
    bruises = sore = 0;
    foe.open = false;
    const away = foe.towards() + Math.PI + rand(-0.7, 0.7);
    sound.play("ice-shard", { at: foe.pos, rate: 0.55 });
    fx.mist(foe.pos, 14, 1.6, 0.5);
    foe.actor.stop(0.1);
    yield* foe.wait(0.5, (k) => {
      const v = 13 * (1 - k);
      foe.pos.x += Math.sin(away) * v * foe.dt;
      foe.pos.z += Math.cos(away) * v * foe.dt;
      foe.turn(9);
      fx.particles.emit(2, foe.pos.x, 0.1, foe.pos.z, 0, 0.3, 0, 0.35, 0.6, ICE);
      fx.particles.emit(0, foe.pos.x + rand(-0.3, 0.3), rand(0.1, 1), foe.pos.z + rand(-0.3, 0.3), 0, 0.6, 0, rand(0.03, 0.07), 0.6, ICE, { fall: 5 });
    });
  }

  function* brain(foe) {
    if (bruises >= 3) yield* glide(foe);
    // A few steps to the side or closer
    const side = pick([-1, 1]);
    const far = foe.distance();
    const goal = foe.towards() + (far < 4 ? Math.PI * 0.8 : far > 8 ? 0 : side * 1.35);
    const to = { x: foe.pos.x + Math.sin(goal) * 4, z: foe.pos.z + Math.cos(goal) * 4 };
    yield* foe.go(far > 8 ? 3.2 : 1.9, 5, () => foe.distance() < 2.2, { most: rand(0.5, 1), to });
    yield* foe.go(0, 7, () => Math.abs(wrap(foe.towards() - foe.heading)) < 0.25, { most: 0.6 });

    const angry = foe.wounds > 0.5;
    const { cold } = player;
    if (foe.distance() < 2.8) yield* sweep(foe);
    else if (foe.wounds > 0.2 && Math.random() < 0.35) yield* hail(foe, angry ? 6 : 4);
    else if (Math.random() < 0.55) yield* shards(foe, angry ? 5 : 3);
    else yield* spikes(foe, angry ? 3 : 1);
    tired++;
    if (player.cold > cold) {
      // It has landed: no reason to rest
      yield* foe.wait(0.25, () => foe.turn(5));
    } else if (tired >= 2) {
      tired = 0;
      yield* foe.rest(1.9);
    } else yield* foe.wait(0.35, () => foe.turn(4));
  }

  const foe = createFoe(game, cast, {
    radius: 0.45, health: HEALTH, armour: 0.2, high: 1.5, reel: 3, brain, onDown,
    onHurt(f, through) {
      if (through) sound.play("rival-hurt", { at: f.pos, gap: 0.6 });
      bruises++;
      const { health } = f;
      sore = f.open ? sore + had - health : 0;
      had = health;
      // Nobody stands still to be struck again and again
      if (sore >= ENOUGH) return f.run(glide(f));
      if (bruises >= 4 && !f.open) f.run(glide(f));
    },
  });
  const { reset } = foe;
  foe.reset = (at) => {
    reset(at);
    had = foe.health;
    bruises = sore = tired = 0;
  };
  return foe;
}
