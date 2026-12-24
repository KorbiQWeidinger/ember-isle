// The guardian of the gate. Dodge, then strike: only while he catches his breath does every blow count.
import { createFoe, pick, rand } from "./foe.js";

const REACH = 6.2; // m of his wave

export function createGolem(game, cast, { onDown }) {
  const { hazards, fx, sound, shake } = game;
  const { moves } = cast;

  /** Fist into the ground: a wave of ice in all directions. */
  function* slam(foe, { quick = false } = {}) {
    const { hit, rate, clip } = moves.slam;
    const lands = hit / (rate * (quick ? 1.25 : 1));
    sound.play("golem-raise", { at: foe.pos });
    foe.actor.play(clip, { rate: rate * (quick ? 1.25 : 1), out: 0.4 });
    const zone = fx.zones.open({ x: foe.pos.x, z: foe.pos.z, reach: REACH });
    yield* foe.wait(lands, (k, t) => {
      if (t < lands * 0.65) foe.turn(1.7);
      const at = foe.point(moves.slam.side ?? 0, moves.slam.ahead ?? 1);
      zone.move(at.x, at.z);
      zone.warn((t - 0.15) / (lands - 0.3));
    });
    sound.play("golem-slam", { at: foe.pos });
    hazards.wave(zone);
  }

  function* sweep(foe) {
    const { hit, rate, clip } = moves.sweep;
    const lands = hit / rate;
    sound.play("golem-raise", { at: foe.pos, rate: 1.2 });
    foe.actor.play(clip, { rate, out: 0.35 });
    const zone = fx.zones.open({ shape: "fan", x: foe.pos.x, z: foe.pos.z, reach: 3.6, wide: 1.15 });
    yield* foe.wait(lands, (k) => {
      if (k < 0.6) foe.turn(2.4);
      foe.speed = k > 0.6 ? 1.6 : 0;
      zone.move(foe.pos.x, foe.pos.z, foe.heading);
      zone.warn(k * 1.15);
    });
    foe.speed = 0;
    zone.end();
    sound.play("golem-sweep", { at: foe.pos });
    fx.mist(foe.point(0, 2), 14, 3, 0.5);
    shake(0.35, foe.pos);
    if (hazards.blow(foe, { reach: 3.6, wide: 1.2 }) === "perfect") yield* foe.caught();
  }

  let before = null;
  function* brain(foe) {
    yield* foe.go(2.9 + 0.9 * foe.wounds, 2.3, () => foe.distance() < 3.3 && Math.abs(foe.off()) < 0.5, { most: 5 });
    const attack = foe.distance() > 3.8 || before === sweep ? slam : pick([slam, sweep]);
    before = attack;
    yield* attack(foe);
    if (attack === slam && foe.wounds > 0.5) {
      yield* foe.wait(0.45);
      yield* slam(foe, { quick: true });
    }
    // The glow goes out of him while he breathes.
    yield* foe.rest(attack === slam ? 2.1 : 1.5);
    yield* foe.wait(rand(0.1, 0.4), () => foe.turn(2));
  }

  const foe = createFoe(game, cast, {
    radius: 1.05, health: 16, armour: 0.15, high: 3, reel: 4, brain, onDown,
    onHurt: (f, through) => through && sound.play("golem-hurt", { at: f.pos, gap: 0.5 }),
  });
  let phase = 0;
  const { update } = foe;
  foe.update = (dt) => {
    update(dt);
    const want = foe.open ? 0.02 : foe.alive ? 1 : 0.3;
    foe.skin.glow.value += ((foe.dark ? 0 : want) - foe.skin.glow.value) * Math.min(1, dt * 5);
    if (foe.speed > 1) {
      phase += (foe.speed * dt) / 1.35;
      if (phase > 1) {
        phase -= 1;
        sound.play("golem-step", { at: foe.pos });
        fx.mist(foe.pos, 3, 1, 0.3);
        shake(0.22, foe.pos);
      }
    }
  };
  return foe;
}
