// What the rival turns into. Big, on four feet, and in the air when it wants to be.
import { Vector3 } from "../core/babylon.js";
import { clamp, lerp, smoothstep } from "../core/numbers.js";
import { find, whereIs } from "../core/space.js";
import { FIRE, ICE } from "./effects.js";
import { createFoe, pick, rand, wrap } from "./foe.js";
import { HALL } from "./place.js";

const HIGHER = 1.2; // m on top of the 3 m that its clips fly by themselves
const SOAR = { r: 7.6, y: 2, speed: 7, arrows: 3 }; // its rounds over the hall; y like HIGHER

export function createDragon(game, cast, { onDown }) {
  const { hazards, fx, sound, shake, player, rumble } = game;
  const { moves } = cast;
  let ground = 0; // attacks since it last flew
  let flights = 0; // over the hall, out of the sword's reach
  let shots = 0; // arrows that counted in this flight
  let surprised = false; // by a strong arrow outside the flare, works once in a flight
  let tried = false; // she has drawn her bow in this flight
  let flare = 0; // 0 to 1: its crystals light up, now an arrow goes through
  let jolt = false; // an arrow has just hit it in the air
  const mouth = new Vector3();
  const joint = new Vector3();

  function* claw(foe) {
    const { hit, rate, clip } = moves.claw;
    foe.actor.play(clip, { rate, out: 0.35 });
    const zone = fx.zones.open({ shape: "fan", x: 0, z: 0, reach: 4.4, wide: 0.95 });
    yield* foe.wait(hit / rate, (k) => {
      if (k < 0.65) foe.turn(2.6);
      foe.speed = k > 0.55 ? 2.6 : 0;
      const at = foe.point(0, 0.4);
      zone.move(at.x, at.z, foe.heading);
      zone.warn(k * 1.15);
    });
    foe.speed = 0;
    zone.end();
    sound.play("dragon-claw", { at: foe.pos });
    shake(0.4, foe.pos);
    fx.mist(foe.point(0, 2.8), 10, 2.5, 0.5);
    if (hazards.blow(foe, { reach: 4.4, wide: 1.05, ahead: 0.4 }) === "perfect") yield* foe.caught(2);
  }

  /** All around, close to the floor: jump. */
  function* tail(foe) {
    const { hit, rate, clip } = moves.tail;
    foe.actor.play(clip, { rate, out: 0.4 });
    const zone = fx.zones.open({ x: foe.pos.x, z: foe.pos.z, reach: 5.2 });
    const spins = !foe.actor.has(clip); // without a clip the whole body turns
    const from = foe.heading;
    yield* foe.wait(hit / rate, (k) => zone.warn(k * 1.15));
    zone.end();
    sound.play("dragon-tail", { at: foe.pos });
    fx.mist(foe.pos, 20, 5, 0.6);
    let done = false;
    yield* foe.wait(0.34, (k) => {
      if (spins) foe.heading = from + k * Math.PI * 2;
      if (!done && Math.hypot(player.pos.x - foe.pos.x, player.pos.z - foe.pos.z) < 5.2 && player.pos.y < 0.25) done = Boolean(player.hit({ from: foe.pos, heavy: true, block: false }));
    });
    if (spins) foe.heading = from;
  }

  /** Frost breath that sweeps from one side to the other and leaves ice on the floor. */
  function* breath(foe) {
    const { hit, rate, clip, over = 2 } = moves.breath;
    const side = pick([-1, 1]);
    const REACH = 9.5;
    foe.actor.play(clip, { rate, out: 0.5 });
    const zone = fx.zones.open({ shape: "fan", x: 0, z: 0, reach: REACH, wide: 0.95 });
    sound.play("dragon-inhale", { at: foe.pos });
    yield* foe.wait(hit / rate, (k) => {
      if (k < 0.7) foe.turn(2.4);
      const at = foe.point(0, 1.2);
      zone.move(at.x, at.z, foe.heading);
      zone.warn(k);
      cast.look = { yaw: side * 0.8 * k, pitch: -0.25 * Math.sin(Math.PI * k) };
    });
    zone.end();
    sound.play("dragon-breath", { at: foe.pos });
    let hurt = false;
    let laid = 0;
    yield* foe.wait(over, (k, t) => {
      const yaw = side * lerp(0.85, -0.85, smoothstep(k, 0, 1));
      cast.look = { yaw, pitch: 0.22 };
      const from = cast.mouth(mouth);
      const to = foe.heading + yaw;
      for (let i = 0; i < 7; i++) {
        const a = to + rand(-0.11, 0.11);
        const v = rand(9, 14);
        const kind = i < 2 ? 2 : 0;
        fx.particles.emit(kind, from.x, from.y, from.z, Math.sin(a) * v, -from.y * rand(0.9, 1.6), Math.cos(a) * v, kind ? rand(0.25, 0.5) : rand(0.04, 0.12), rand(0.5, 0.85), ICE, { drag: 0.9 });
      }
      const at = foe.point(0, 1.2);
      const dx = player.pos.x - at.x;
      const dz = player.pos.z - at.z;
      const far = Math.hypot(dx, dz);
      if (!hurt && far < REACH && t > 0.15 && player.pos.y < 1.5 && Math.abs(wrap(Math.atan2(dx, dz) - to)) < 0.17 + 0.5 / Math.max(far, 1)) {
        hurt = Boolean(player.hit({ from: at, ice: 1.4 }));
      }
      if (k > laid) {
        laid += 0.2;
        const d = rand(4, 7.5);
        hazards.patch(at.x + Math.sin(to) * d, at.z + Math.cos(to) * d, 1.7);
      }
    });
    cast.look = null;
  }

  /** Up, after her shadow, and down on her. */
  function* dive(foe, already = false) {
    ground = 0;
    if (already) {
      const top = foe.pos.y;
      yield* foe.wait(0.6, (k) => (foe.pos.y = lerp(top, HIGHER, smoothstep(k, 0, 1))));
    } else {
      foe.flying = true;
      const up = foe.actor.play("takeoff", { rate: 1.3, hold: true }) || 0.9;
      sound.play("dragon-wing", { at: foe.pos });
      fx.mist(foe.pos, 24, 5, 0.9);
      yield* foe.wait(Math.min(up, 1.2), (k) => (foe.pos.y = HIGHER * k * k));
    }
    foe.actor.play("hover", { loop: true, fade: 0.3 });
    const zone = fx.zones.open({ x: foe.pos.x, z: foe.pos.z, reach: 7.4 });
    let flap = 0;
    yield* foe.wait(2.3, (k) => {
      const near = Math.min(1, foe.dt * lerp(2.6, 0, smoothstep(k, 0.72, 0.9)));
      foe.pos.x += (player.pos.x - foe.pos.x) * near;
      foe.pos.z += (player.pos.z - foe.pos.z) * near;
      // It never comes down on a fire bowl
      const [ox, oz] = [foe.pos.x - HALL.x, foe.pos.z - HALL.z];
      const out = Math.min(1, 6.2 / Math.max(Math.hypot(ox, oz), 0.1));
      foe.pos.x = HALL.x + ox * out;
      foe.pos.z = HALL.z + oz * out;
      foe.pos.y = HIGHER + Math.sin(k * 14) * 0.15 + smoothstep(k, 0.75, 1) * 0.8;
      foe.turn(2);
      zone.move(foe.pos.x, foe.pos.z);
      zone.warn(0.22 + 0.85 * k);
      if ((flap += foe.dt) > 0.65) {
        flap = 0;
        sound.play("dragon-wing", { at: foe.pos });
      }
    });
    foe.actor.play("dive", { fade: 0.12, out: 0.5, from: Math.max(0, moves.dive - 0.34) });
    const top = foe.pos.y;
    yield* foe.wait(0.34, (k) => (foe.pos.y = top * (1 - k * k)));
    foe.pos.y = 0;
    foe.flying = false;
    sound.play("dragon-land", { at: foe.pos });
    rumble(0.8, 300);
    hazards.wave(zone, { speed: 9, crush: 1.8, spikes: 34, power: 1.3 });
    yield* foe.rest(already ? 4.2 : 2.9); // from its rounds: she has waited long enough
  }

  function air(clip, how) {
    // Started afresh a clip would blend in from the ground
    if (foe.actor.move !== clip) foe.actor.play(clip, how);
  }

  /** Flies on around the hall. at: the angle where it is on its round, seen from the middle. Returns the new angle. */
  function* round(foe, at, way, seconds) {
    air("fly", { loop: true, fade: 0.35 });
    let flap = 0;
    for (let t = 0; t < seconds && !jolt; t += foe.dt) {
      const pace = smoothstep(t, 0, 0.7) * (1 - 0.6 * smoothstep(t, seconds - 0.5, seconds));
      at += (way * SOAR.speed * pace * foe.dt) / SOAR.r;
      const near = 1 - Math.exp(-2.6 * foe.dt);
      foe.pos.x += (HALL.x + Math.sin(at) * SOAR.r - foe.pos.x) * near;
      foe.pos.z += (HALL.z + Math.cos(at) * SOAR.r - foe.pos.z) * near;
      foe.pos.y += (SOAR.y + Math.sin(t * 2.2) * 0.35 - foe.pos.y) * near;
      foe.turn(3.2, at + (way * Math.PI) / 2);
      if ((flap += foe.dt) > 0.7) {
        flap = 0;
        sound.play("dragon-wing", { at: foe.pos });
      }
      yield;
    }
    return at;
  }

  /** An arrow has gone through: it jerks back and sinks a little. */
  function* flinch(foe) {
    air("airhit", { fade: 0.06, hold: true });
    const y = foe.pos.y;
    yield* foe.wait(0.65, (k) => (foe.pos.y = y - Math.sin(k * Math.PI) * 0.7));
    jolt = false;
  }

  /** Stops in the air, its crystals flare, then ice runs over the floor towards her. An arrow while they flare stops it. */
  function* strafe(foe) {
    air("hover", { loop: true, fade: 0.3 });
    const zone = fx.zones.open({ shape: "line", x: foe.pos.x, z: foe.pos.z, reach: 15, wide: 1.1 });
    sound.play("dragon-inhale", { at: foe.pos });
    try {
      for (let t = 0; t < 1.7 && !jolt; t += foe.dt) {
        const k = t / 1.7;
        flare = smoothstep(k, 0.08, 0.4);
        if (k < 0.8) foe.turn(3);
        const from = foe.point(0, 1.5);
        zone.move(from.x, from.z, foe.heading);
        zone.warn(k);
        cast.look = { yaw: 0, pitch: 0.35 * k };
        yield;
      }
      if (jolt) {
        zone.end();
        return;
      }
      flare = 0;
      sound.play("dragon-breath", { at: foe.pos });
      const { heading } = foe;
      const time = 0.4; // that the breath takes to reach the floor
      let runs = false;
      yield* foe.wait(1.15 + time, (k, t) => {
        if (!runs && t >= time) {
          runs = true;
          hazards.row(zone, 13);
        }
        const far = 13 * t; // where it will be on the floor when it gets there
        if (far > zone.reach) return;
        const from = cast.mouth(mouth);
        const [dx, dz] = [zone.x + Math.sin(heading) * far - from.x, zone.z + Math.cos(heading) * far - from.z];
        for (let i = 0; i < 6; i++) {
          const kind = i < 2 ? 2 : 0;
          fx.particles.emit(kind, from.x, from.y, from.z, (dx + rand(-0.6, 0.6)) / time, -from.y / time, (dz + rand(-0.6, 0.6)) / time, kind ? rand(0.25, 0.5) : rand(0.04, 0.12), time, ICE, { drag: 0 });
        }
      });
    } finally {
      flare = 0;
      cast.look = null;
    }
  }

  /** Out of the sword's reach, around the hall. Three arrows bring it down; it comes down on her by itself, soon if she does not even draw. */
  function* soar(foe) {
    ground = 0;
    shots = 0;
    jolt = surprised = tried = false;
    flights++;
    foe.actor.play("roar", { rate: 1.2, to: 1.3, out: 0.3 });
    sound.play("dragon-roar", { at: foe.pos });
    yield* foe.wait(1, () => shake(0.04, foe.pos));
    foe.flying = foe.aloft = true;
    const up = foe.actor.play("takeoff", { rate: 1.2, hold: true }) || 0.9;
    sound.play("dragon-wing", { at: foe.pos });
    fx.mist(foe.pos, 30, 6, 1);
    yield* foe.wait(Math.min(up, 1.3), (k) => (foe.pos.y = SOAR.y * k * k));
    let at = Math.atan2(foe.pos.x - HALL.x, foe.pos.z - HALL.z);
    const way = Math.sin(foe.heading - at) >= 0 ? 1 : -1; // the way it is already facing
    for (let i = 0; i < (tried ? 5 : 1) && shots < SOAR.arrows; i++) {
      at = yield* round(foe, at, way, rand(1.8, 2.9));
      if (!jolt) yield* strafe(foe);
      if (jolt) yield* flinch(foe);
    }
    if (shots >= SOAR.arrows) yield* crash(foe);
    else {
      foe.aloft = false;
      yield* dive(foe, true);
    }
  }

  /** Falls out of the air and lies there: the longest opening of the fight. */
  function* crash(foe) {
    const hit = 1.2; // s until the floor, in the clip
    foe.actor.play("crash", { fade: 0.1, hold: true });
    sound.play("dragon-hurt", { at: foe.pos });
    const top = foe.pos.y;
    const from = { x: foe.pos.x, z: foe.pos.z };
    yield* foe.wait(hit, (k) => {
      foe.pos.y = top * (1 - k * k);
      // Away from the walls and the fire bowls
      foe.pos.x = lerp(from.x, HALL.x + (from.x - HALL.x) * 0.45, k);
      foe.pos.z = lerp(from.z, HALL.z + (from.z - HALL.z) * 0.45, k);
    });
    foe.pos.y = 0;
    foe.flying = foe.aloft = false;
    sound.play("dragon-land", { at: foe.pos, volume: 1.3 });
    rumble(1, 400);
    shake(1, foe.pos);
    fx.mist(foe.pos, 50, 7, 1);
    yield* foe.rest(5.2);
    yield* foe.wait(foe.actor.play("recover", { rate: 0.85, fade: 0.25, out: 0.4 }) - 0.3);
  }

  /** The roof comes down. */
  function* storm(foe) {
    foe.actor.play("roar", { rate: 1.2, out: 0.5 });
    sound.play("dragon-roar", { at: foe.pos });
    yield* foe.wait(0.7, () => shake(0.05, foe.pos));
    yield* foe.wait(2.2, (k) => {
      shake(0.02, foe.pos);
      if (Math.random() > foe.dt * 5.5) return;
      // Every other one where she is
      const near = Math.random() < 0.5 ? 1.2 : 6;
      const x = player.pos.x + rand(-near, near);
      const z = player.pos.z + rand(-near, near);
      if (Math.hypot(x - HALL.x, z - HALL.z) < HALL.r - 0.5) hazards.icicle(x, z);
    });
  }

  function* brain(foe) {
    const far = foe.distance();
    if (foe.hunted() && foe.wounds > [0.3, 0.65][flights]) {
      yield* soar(foe);
      return;
    }
    if (ground >= 3) {
      if (foe.wounds > 0.45 && Math.random() < 0.6) yield* storm(foe);
      yield* dive(foe);
      return;
    }
    if (far > 7.5) yield* foe.go(3, 2.2, () => foe.distance() < 6.5, { most: 2.5 });
    else yield* foe.go(1.6, 2.6, () => Math.abs(foe.off()) < 0.35, { most: 1.4 });
    ground++;
    const now = foe.distance();
    const behind = Math.abs(foe.off()) > 1.2;
    if (now < 4.6 && (behind || Math.random() < 0.4)) yield* tail(foe);
    else if (now < 5) yield* claw(foe);
    else yield* breath(foe);
    if (foe.wounds > 0.6 && now < 5 && Math.random() < 0.5) {
      yield* foe.wait(0.25);
      yield* claw(foe);
    }
    yield* foe.rest(1.7);
  }

  const foe = createFoe(game, cast, {
    radius: 1.35, health: 22, armour: 0.15, high: 2.6, reel: 5, brain,
    onHurt: (f, through) => through && sound.play("dragon-hurt", { at: f.pos, gap: 1.1 }),
    onDown(f) {
      cast.look = null;
      f.flying = f.aloft = false;
      flare = 0;
      f.pos.y = 0;
      onDown(f);
    },
  });
  // A long body: three rounds in a row, none while it is in the air.
  foe.solid = () => (foe.flying || !foe.actor.seen ? [] : [[1.35, 0.75], [0, 1.1], [-1.3, 0.8]].map(([ahead, r]) => Object.assign(foe.point(0, ahead), { r })));
  // For the bow
  foe.aloft = false; // out of the sword's reach
  foe.hunted = () => Boolean(player.bow); // it only flies its rounds if she can shoot
  const parts = [["head", "head", 0.75], ["chest", "spine2", 1.1], ["wingL", "wingL2", 0.9], ["wingR", "wingR2", 0.9]].map(([name, joint, r]) => ({ name, r, joint: find(foe.actor.root, joint), x: 0, y: 0, z: 0 }));
  /** Spheres in the world that an arrow can hit. */
  foe.targets = () => {
    if (!foe.alive || !foe.actor.seen) return [];
    for (const part of parts) {
      const { x, y, z } = whereIs(part.joint, joint);
      Object.assign(part, { x, y, z });
    }
    return parts;
  };
  /** An arrow has hit one of them. strong: from a fully drawn bow. Returns true if it went through. */
  foe.shot = (target, strong = false) => {
    if (!foe.alive) return false;
    if (!foe.aloft) return foe.hurt(strong ? 1 : 0.5, target);
    const flares = flare > 0.35;
    const through = shots < SOAR.arrows && !jolt && (flares || (strong && !surprised && !target.name.startsWith("wing")));
    // In the air it never dies: the last blow is hers, with the sword
    if (!through || foe.health > 1.1) foe.hurt(through ? 1 : 0.2, target, through);
    if (!through) return false;
    if (!flares) surprised = true;
    jolt = true;
    shots++;
    return true;
  };
  const { update, reset } = foe;
  foe.reset = (at) => {
    ground = flights = shots = flare = 0;
    jolt = surprised = foe.flying = foe.aloft = false;
    cast.look = null;
    reset(at);
  };
  let phase = 0;
  foe.update = (dt) => {
    update(dt);
    if (foe.aloft && player.drawn >= 0) tried = true;
    const want = foe.open ? 0.1 : 0.9 + flare * 3.2;
    foe.skin.glow.value += (want - foe.skin.glow.value) * Math.min(1, dt * 5);
    if (foe.speed > 0.8 && foe.pos.y < 0.1) {
      phase += (foe.speed * dt) / 1.5;
      if (phase > 1) {
        phase -= 1;
        sound.play("golem-step", { at: foe.pos, volume: 0.5, rate: 1.25 });
        shake(0.12, foe.pos);
      }
    }
    if (foe.wounds > 0.7 && foe.alive && Math.random() < dt * 8) fx.particles.emit(1, foe.pos.x + clamp(rand(-1, 1), -1, 1), foe.pos.y + rand(1, 2.4), foe.pos.z + rand(-1, 1), 0, 0.8, 0, rand(0.1, 0.22), 0.7, FIRE);
  };
  return foe;
}
