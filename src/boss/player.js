// The heroine and her fox form: running, jumping, the change in mid-air, striking, the shield, and what the cold does to her.
import { Vector3 } from "../core/babylon.js";
import { clamp, go, smoothstep, wrap } from "../core/numbers.js";
import { FIRE, ICE } from "./effects.js";

export const HITS = 6; // it takes to freeze her
const GRAVITY = 15;
const JUMP = 5.5; // m/s upwards
const LIFT = 4.6; // a change of form in the air carries her up again
const JUMP_MEMORY = 0.14; // s a press just before landing still counts
const STRIKE_MEMORY = 0.28;
const CHANGE = 0.6; // s
const SAFE = 0.25; // s of it in which nothing can hurt her
const BETWEEN = 1.1; // s from one change to the next
const BROAD = 0.32; // m from her middle to what she bumps into
const AIM = 5; // m within which she turns to an enemy by herself
const PERFECT = 0.25; // s after raising the shield in which it throws things back
const DRAWN = 0.75; // s until the bow is fully drawn
const QUICK = 0.26; // s a quick shot takes
const RELIGHT = 1; // s the lantern has to be held to a bowl that has burnt out
const NEXT = 0.5; // s until she reaches for the next arrow

/**
 * hero, fox: { actor, skin, moves, ... } from cast.js. onCold(hits): she has got colder. arrows: from src/items/arrows.js.
 * view(into): the way the camera looks.
 */
export function createPlayer({ hero, fox, place, fx, sound, rumble, onCold, arrows, view }) {
  const forms = { hero, fox };
  const pos = new Vector3();
  const spot = new Vector3();
  let form = "hero";
  let heading = Math.PI;
  let solid = 0; // how far the ice has closed around her once she is frozen
  let speed = 0;
  let rise = 0;
  let airborne = false;
  let changed = false; // she has already changed in this jump
  let wantsJump = 0;
  let wantsStrike = 0;
  let change = -1; // s into the change of form, or -1
  let sinceChange = 9; // s
  let blow = null; // the attack she is in: { ...move, time, landed }
  let step = 0; // which blow of the row comes next
  let since = 9; // s since the last blow
  let shield = -1; // s it has been up, or -1
  let hand = "sword"; // what she holds, from src/items/belt.js
  let power = 1; // how strong it is, 1 to 3
  let draw = -1; // s the bow has been drawn, or -1
  let quick = false; // it is let go by itself
  let reload = 0; // s until the next arrow
  let after = null; // what she aims at
  const bowAt = new Vector3();
  const lamp = new Vector3();
  let lifted = false; // the lantern, high in front of her
  let kindled = 0; // s she has held it to a bowl
  const relit = new Set(); // bowls that have burnt a second time
  const sight = new Vector3(0, 0, 1); // the way the arrow will fly
  let cold = 0; // hits she has taken
  let chill = 0; // what one sees of them
  let down = 0; // s until she is up again
  let safe = 0; // s in which nothing can hurt her
  let frozen = false;
  let slip = 0; // s she is slowed by ice on the floor
  let foot = 0;
  const push = new Vector3();
  const pace = new Vector3(); // m/s she steps behind the shield
  let rime = 0;
  let heat = 0; // the warmth of a fire bowl, 0 to 1

  const walker = place.walker(BROAD);

  const body = () => forms[form];
  const middle = () => spot.set(pos.x, pos.y + (form === "hero" ? 0.75 : 0.4), pos.z);

  function toggle() {
    change = sinceChange = 0;
    changed = true;
    form = form === "hero" ? "fox" : "hero";
    shield = -1;
    blow = null;
    if (!airborne) airborne = true;
    rise = Math.max(rise, LIFT);
    const { actor } = body();
    actor.play(form === "fox" ? "leap" : "jump", { hold: true, from: body().moves.air?.from ?? 0, to: body().moves.air?.to ?? actor.length(form === "fox" ? "leap" : "jump"), fade: 0.05 });
    fx.flash(middle(), FIRE, 7);
    fx.changes.whirl(pos, { high: 1.15, wide: 0.55, seconds: CHANGE + 0.15 });
    sound.play(form === "fox" ? "transform-fire" : "transform-back");
    if (form === "fox" && Math.random() < 0.5) sound.play("fox-yip");
    rumble(0.5, 180);
  }

  /** The ground has ended below her. */
  function falls() {
    airborne = true;
    rise = 0;
    blow = null;
    const { from = 0, to } = body().moves.air ?? {};
    body().actor.play(form === "fox" ? "leap" : "jump", { from: from + ((to ?? from) - from) * 0.5, to, hold: true, fade: 0.2 });
  }
  function land() {
    airborne = false;
    changed = false;
    rise = 0;
    if (!blow) body().actor.stop(0.16);
    fx.mist(pos, 5, 1.1, 0.25);
    sound.play("step-stone", { volume: 0.9, rate: 0.8 });
  }

  /** Where an arrow would go now. */
  function takeAim(foe) {
    hero.nock(bowAt);
    view(sight);
    if (quick) sight.y = Math.max(sight.y, 0.02);
    after = arrows.aim(bowAt, sight, foe, quick ? Infinity : foe?.aloft ? 1.2 : 0.6);
    // Nothing there: the camera looks down on her, the arrow flies a little higher
    if (after === null) sight.set(sight.x, sight.y + 0.16, sight.z).normalize();
  }
  function shoot() {
    const strong = draw >= DRAWN;
    arrows.shoot(bowAt, sight, { strength: power, strong, after });
    const { release } = hero.moves.bow;
    if (!quick) hero.actor.play("bow-shot", { from: release, fade: 0.04, out: 0.2 });
    hero.nocked = false;
    sound.play("sword-swing", { rate: strong ? 1.5 : 1.8, volume: 0.7 });
    rumble(strong ? 0.45 : 0.25, 70);
    draw = -1;
    quick = false;
    reload = NEXT;
  }
  function bow(dt, input, can, foe) {
    reload -= dt;
    if (!can || form !== "hero" || airborne || change >= 0) {
      draw = -1;
      quick = false;
      return;
    }
    wantsStrike = input.strike ? STRIKE_MEMORY : wantsStrike - dt;
    if (draw < 0) {
      if (reload > 0 || !(input.shield || wantsStrike > 0)) return;
      draw = 0;
      quick = !input.shield;
      const { reach, draw: full, release } = hero.moves.bow;
      if (quick) hero.actor.play("bow-shot", { from: release - QUICK, fade: 0.1, out: 0.2 });
      else hero.actor.play("bow-shot", { from: reach, to: full, rate: (full - reach) / (DRAWN - 0.1), fade: 0.12, out: 0.1 });
      wantsStrike = 0;
      sound.play("shield-up", { volume: 0.35, rate: 1.4 });
    } else draw += dt;
    takeAim(foe);
    heading += wrap(Math.atan2(sight.x, sight.z) - heading) * Math.min(1, dt * 16);
    if (input.loose || wantsStrike > 0) quick ||= draw < QUICK;
    if (quick ? draw >= QUICK : input.loose || wantsStrike > 0) {
      wantsStrike = 0;
      shoot();
    } else if (!quick && !input.shield) {
      draw = -1; // she lets it down again
      hero.actor.stop(0.2);
    }
  }
  /** Held up, the lantern keeps ice off her feet and lights a bowl that has burnt out, each of them once. */
  function light(dt, input, can) {
    lifted = can && input.shield && form === "hero" && !airborne && change < 0;
    const bowl = lifted && place.bowls.find((b) => b.wants && b.warmth <= 0 && !relit.has(b) && Math.hypot(b.x - pos.x, b.z - pos.z) < 1.9);
    if (lifted) slip = 0;
    if (!bowl) return (kindled = 0);
    kindled += dt;
    hero.lampAt(lamp);
    if (Math.random() < dt * 40) fx.particles.emit(0, lamp.x, lamp.y - 0.2, lamp.z, (bowl.x - lamp.x) * 1.4, 0.7, (bowl.z - lamp.z) * 1.4, 0.03, 0.6, FIRE);
    if (kindled < RELIGHT) return;
    relit.add(bowl);
    bowl.warmth = 1;
    kindled = 0;
    sound.play("fire-bowl-light", { at: lamp });
    rumble(0.4, 160);
  }

  function strike(foe) {
    const { moves, actor } = body();
    const row = form === "hero" && hand === "hammer" ? hero.hammering : moves.blows;
    step = since < 0.55 ? (step + 1) % row.length : 0;
    const move = row[step];
    blow = { ...move, time: 0, landed: false };
    actor.play(move.clip, { from: move.from, to: move.to, rate: move.rate, fade: 0.08, out: 0.22 });
    if (foe?.alive) {
      const dx = foe.pos.x - pos.x;
      const dz = foe.pos.z - pos.z;
      // Closer enemies need a shorter lunge.
      blow.speed *= clamp((Math.hypot(dx, dz) - foe.radius - 0.7) / 1.2, 0.1, 1);
    }
    sound.play(form === "fox" ? "fox-bite" : "sword-swing", { rate: (form === "hero" && hand === "hammer" ? 0.7 : 1) + step * 0.05 });
    if (Math.random() < 0.55 && form === "hero") {
      sound.play("hero-attack", { volume: 0.8 });
      hero.mouth?.cry(0.28);
    }
  }

  /** Small crystals grow on what has turned to ice, bigger ones once she is frozen, and a little of it drifts away. */
  function frosty(dt) {
    if (chill < 0.01 || change >= 0) return;
    const { skin } = body();
    const grown = skin.rime(chill, (at, k, i) => {
      const out = Math.atan2(at.x - pos.x, at.z - pos.z);
      const size = (0.016 + 0.02 * ((i * 0.37) % 1)) * k * (1 + solid);
      fx.pieces.put(["ice-blade", "frost-puff", "ice-cluster"][i % 3], at.x - Math.sin(out) * size * 0.3, at.y - size * 0.2, at.z - Math.cos(out) * size * 0.3, size, { turn: out + ((i * 0.71) % 1) - 0.5, lean: 0.35 + 0.9 * ((i * 0.53) % 1), wide: 1.3, fixed: true });
      if (Math.floor(rime) !== Math.floor(rime + dt * 9 * chill) && i === Math.floor(Math.random() * 40)) fx.drift(at);
    });
    rime += dt * 9 * chill * Boolean(grown);
  }

  const player = {
    pos,
    get heading() {
      return heading;
    },
    set heading(turn) {
      heading = turn;
    },
    get form() {
      return form;
    },
    get speed() {
      return speed;
    },
    get airborne() {
      return airborne;
    },
    radius: BROAD,
    get frozen() {
      return frozen;
    },
    get down() {
      return down > 0;
    },
    get cold() {
      return cold;
    },
    /** What she holds, and how strong it is. */
    hold(id, strength) {
      if (id !== hand) {
        shield = draw = -1;
        blow = null;
        lifted = false;
      }
      hand = id;
      power = strength;
    },
    bow: false, // she carries it, so what flies can be reached
    /** The bow is drawn: 0 to 1, or -1. */
    get drawn() {
      return draw < 0 ? -1 : Math.min(1, draw / DRAWN);
    },
    sight,
    get blocking() {
      return shield >= 0;
    },
    /** How high the ground below her is. pos.y is counted from it. */
    get ground() {
      return walker.ground;
    },
    /** m/s she moves, as x and z: for enemies that aim ahead. */
    get drift() {
      return { x: Math.sin(heading) * speed, z: Math.cos(heading) * speed };
    },
    middle,

    place(x, z, turn) {
      pos.set(x, 0, z);
      walker.put(place.floor?.(x, z));
      walker.move(pos, 0);
      heading = turn;
      speed = rise = 0;
      push.set(0, 0, 0);
      if (airborne) body().actor.stop(0); // or she would stay in the pose of the jump
      airborne = changed = false;
    },
    /** As fresh as in the beginning. */
    reset() {
      cold = down = slip = 0;
      relit.clear();
      safe = 1;
      frozen = false;
      blow = null;
      shield = change = draw = -1;
      form = "hero";
      for (const { actor, skin } of Object.values(forms)) {
        actor.stop(0);
        skin.gone.value = 0;
      }
    },
    /** Takes some of the cold away. */
    thaw(by = 1) {
      cold = Math.max(0, cold - by);
    },
    /** For scenes in which she only looks on. */
    calm() {
      blow = null;
      shield = draw = -1;
      speed = 0;
    },
    rest: null, // where she lies or sits, if the story holds her there: { x, y, z, flat: on her back, rad her head lies higher }
    /** A move without a purpose in the fight, for the story. how: see actor.js. */
    pose: (clip, how) => (form === "hero" ? hero.actor.play(clip, how) : 0),
    cheer: () => form === "hero" && hero.actor.play("cheer"),

    /**
     * Something hits her. from: { x, z } where it comes from. heavy: throws her down. ice: s she is slowed.
     * block: the shield helps. Returns "hit", "block", "perfect" or null if it missed her.
     */
    hit({ from, heavy = false, block = true, ice = 0, share = 1 }) {
      if (safe > 0 || down > 0 || (change >= 0 && change < SAFE) || frozen) return null;
      const dx = pos.x - from.x;
      const dz = pos.z - from.z;
      const d = Math.hypot(dx, dz) || 1;
      if (block && shield >= 0 && Math.abs(wrap(Math.atan2(-dx, -dz) - heading)) < 1.35) {
        const perfect = shield < PERFECT;
        push.set(dx / d, 0, dz / d).scaleInPlace(heavy ? 5 : 2.4);
        spot.set(pos.x - (dx / d) * 0.5, pos.y + 0.8, pos.z - (dz / d) * 0.5);
        fx.burst(spot, perfect ? 26 : 12, perfect ? 4 : 2.2, perfect ? FIRE : ICE);
        fx.flash(spot, perfect ? FIRE : ICE, perfect ? 18 : 7);
        sound.play(perfect ? "shield-reflect" : "shield-block");
        rumble(perfect ? 0.7 : 0.4, 120);
        hero.actor.play("blockhit", { fade: 0.05, out: 0.14 });
        safe = 0.25;
        return perfect ? "perfect" : "block";
      }
      cold = Math.min(HITS, cold + share);
      onCold?.(cold);
      blow = null;
      shield = draw = -1;
      slip = Math.max(slip, ice);
      const { actor, skin } = body();
      skin.flash.value = 1;
      push.set(dx / d, 0, dz / d).scaleInPlace(heavy ? 7 : 3.5);
      if (heavy) heading = Math.atan2(-dx, -dz);
      fx.shatter(middle(), { x: dx / d, z: dz / d });
      fx.flash(middle(), ICE, 5);
      sound.play(form === "fox" ? "fox-hurt" : "hero-hurt");
      sound.play("ice-break", { volume: 0.5 });
      if (form === "hero") hero.mouth?.cry(0.35);
      rumble(1, heavy ? 320 : 180);
      if (cold >= HITS) {
        frozen = true;
        speed = 0;
        sound.play("hero-freeze");
        sound.play("hero-cold");
        actor.play("hit", { to: actor.length("hit") * 0.35, hold: true });
        return "hit";
      }
      if (heavy && form === "hero" && actor.has("knockdown")) {
        const fall = actor.play("knockdown", { rate: body().moves.fallRate ?? 1.3, hold: true, fade: 0.06 });
        down = Math.min(fall, 1.1) + 0.9;
      } else {
        actor.play("hit", { rate: 1.3, fade: 0.05 });
        down = heavy ? 0.7 : 0.32;
      }
      safe = down + 0.75;
      return "hit";
    },
    /** Ice on the floor below her. */
    chillFeet() {
      if (form === "hero" && !airborne) slip = Math.max(slip, 0.15);
    },

    /** foe: whom she fights, or null. solid: rounds she cannot walk through. free: she may act. onLand(blow): asks whether a blow hits. */
    update(dt, input, yaw, { foe, solid = foe?.solid() ?? [], free, onLand }) {
      const { moves, actor } = body();
      safe -= dt;
      slip -= dt;
      since += dt;
      sinceChange += dt;
      const wasDown = down > 0;
      down -= dt;
      if (wasDown && down <= 0.9 && actor.move === "knockdown" && !frozen) actor.play("getup", { rate: actor.length("getup") / 0.95, fade: 0.2 }) || actor.stop(0.3);
      const can = free && down <= 0 && !frozen;
      const archer = hand === "bow" && form === "hero";
      if (archer) bow(dt, input, can, foe);
      if (hand === "lantern") light(dt, input, can);
      const aiming = draw >= 0;

      // ---- Which way
      let want = 0;
      let stepped = false;
      const tilt = Math.min(1, Math.hypot(input.x, input.y));
      const busy = blow && blow.time < blow.next;
      if (can && tilt > 0.12 && !busy) {
        const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
        const to = Math.atan2(sin * input.y + cos * input.x, cos * input.y - sin * input.x);
        const holds = aiming || (shield >= 0 && foe?.alive);
        if (!holds) heading += wrap(to - heading) * Math.min(1, dt * (airborne ? 5 : 13));
        want = moves.run * (tilt > 0.85 ? 1 : tilt * 0.75) * (shield >= 0 ? 0.27 : aiming ? 0.27 : lifted ? 0.5 : 1) * (slip > 0 ? 0.5 : 1);
        if (holds) {
          // Behind the shield she faces the enemy and steps where the stick points.
          const across = 1 - 0.3 * Math.abs(Math.sin(wrap(to - heading))); // slower to the side
          spot.set(Math.sin(to), 0, Math.cos(to)).scaleInPlace(want * across);
          go(pace, spot, Math.min(1, dt * 9));
          stepped = true;
          want = 0;
        }
      }
      if (can && foe?.alive && (shield >= 0 || (blow && !blow.landed))) {
        const dx = foe.pos.x - pos.x;
        const dz = foe.pos.z - pos.z;
        if (shield >= 0 || Math.hypot(dx, dz) < AIM + foe.radius) heading += wrap(Math.atan2(dx, dz) - heading) * Math.min(1, dt * 14);
      }
      if (!stepped) pace.scaleInPlace(Math.exp(-dt * 12));
      if (blow) want = blow.time < blow.hit ? blow.speed : 0;
      speed += (want - speed) * Math.min(1, dt * (airborne ? 3 : blow ? 20 : 11));
      if (frozen) speed = 0;

      // ---- The shield
      const up = can && input.shield && hand === "sword" && form === "hero" && !airborne && !busy;
      if (up && shield < 0) {
        shield = 0;
        sound.play("shield-up", { volume: 0.6 });
      } else if (!up && shield >= 0) {
        shield = -1;
      } else if (up) shield += dt;

      // ---- Jumping and changing
      wantsJump = input.jump && can ? JUMP_MEMORY : wantsJump - dt;
      if (can && change < 0) {
        if (input.change || (input.jump && airborne && !changed)) {
          wantsJump = 0;
          if ((!airborne || !changed) && sinceChange > BETWEEN) toggle();
        } else if (wantsJump > 0 && !airborne) {
          wantsJump = 0;
          blow = null;
          airborne = true;
          rise = JUMP;
          const { from, to } = moves.air ?? {};
          actor.play(form === "fox" ? "leap" : "jump", { from, to, hold: true, fade: 0.08 });
          sound.play("jump", { volume: 0.7 });
        }
      }
      if (airborne) {
        const g = GRAVITY * (rise < 0 ? 1.25 : 1);
        pos.y += rise * dt - 0.5 * g * dt * dt;
        rise -= g * dt;
        if (rise < 0 && pos.y <= 0) {
          pos.y = 0;
          land();
        }
      }

      // ---- Striking
      if (!archer) wantsStrike = input.strike && can ? STRIKE_MEMORY : wantsStrike - dt;
      if (blow) {
        if (down > 0 || frozen) blow = null;
        else {
          blow.time += dt;
          if (!blow.landed && blow.time >= blow.hit) {
            blow.landed = true;
            onLand(blow);
          }
          since = 0;
          if (blow.time >= blow.length) blow = null;
        }
      }
      if (!archer && !(hand === "lantern" && form === "hero") && wantsStrike > 0 && can && change < 0 && shield < 0 && (!blow || blow.time >= blow.next) && (!airborne || form === "fox")) {
        wantsStrike = 0;
        strike(foe);
      }

      // ---- Where she ends up
      pos.x += (Math.sin(heading) * speed + push.x + pace.x) * dt;
      pos.z += (Math.cos(heading) * speed + push.z + pace.z) * dt;
      push.scaleInPlace(Math.exp(-dt * (shield >= 0 ? 9 : 4)));
      for (const { x, z, r } of solid) {
        const dx = pos.x - x;
        const dz = pos.z - z;
        const d = Math.hypot(dx, dz) || 1e-3;
        const near = r + this.radius;
        if (d < near && pos.y < 1.2) {
          pos.x = x + (dx / d) * near;
          pos.z = z + (dz / d) * near;
        }
      }
      if (this.rest) {
        pos.copyFrom(this.rest);
        walker.put();
      }
      walker.move(pos, dt);
      if (!airborne && pos.y > 0.02 && !this.rest) falls();

      // ---- Warmth of a burning bowl
      heat = 0;
      if (cold > 0 && !frozen) {
        for (const bowl of place.bowls) {
          if (bowl.warmth <= 0 || bowl.fire < 0.5 || Math.hypot(bowl.x - pos.x, bowl.z - pos.z) > 1.7) continue;
          bowl.warmth -= dt / 0.9;
          heat = 1;
          if (Math.random() < dt * 40) fx.particles.emit(0, bowl.x, 1.3, bowl.z, (pos.x - bowl.x) * 1.5, 0.6, (pos.z - bowl.z) * 1.5, 0.03, 0.7, FIRE);
          if (bowl.warmth <= 0) {
            this.thaw(1);
            sound.play("hero-thaw");
            fx.swirl(pos, 1.2, 0.5, 24, FIRE);
          }
        }
      }

      // Whoever runs moves her legs: no pose outlasts its reason
      if (body().actor.held && speed > 0.6 && !airborne && down <= 0 && !frozen && !this.rest) body().actor.stop(0.12);

      this.show(dt);
    },

    /** Puts the bodies where she is. */
    show(dt) {
      if (change >= 0) {
        change += dt;
        const k = clamp(change / CHANGE, 0, 1);
        const old = form === "hero" ? "fox" : "hero";
        forms[old].skin.gone.value = smoothstep(k, 0.05, 0.38);
        forms[form].skin.gone.value = 1 - smoothstep(k, 0.34, 0.7);
        if (k === 1) {
          change = -1;
          forms[form].skin.gone.value = 0;
        }
      }
      chill += (clamp(cold / HITS, 0, 1) - chill) * Math.min(1, dt * 7);
      const shake = heat * 0.004;
      const ground = this.ground;
      // Behind the shield she steps where the stick points and keeps facing the enemy
      const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
      Object.assign(hero.actor.stance, { on: shield >= 0 ? "shield" : draw >= 0 && !airborne ? "bow" : lifted ? "lantern" : null, ahead: lifted ? speed : pace.x * sin + pace.z * cos, aside: lifted ? 0 : pace.x * cos - pace.z * sin });
      const drawn = draw < 0 ? 0 : quick ? 1 : smoothstep(draw, 0.2, 0.32);
      Object.assign(hero, { nocked: draw >= 0, pull: drawn, pitch: draw >= 0 ? Math.asin(clamp(sight.y, -0.5, 0.75)) : null });
      for (const name in forms) {
        const { actor, skin } = forms[name];
        actor.seen = skin.gone.value < 0.97 && (name === form || (change >= 0 && change < CHANGE * 0.4));
        actor.root.scaling.setAll(1 - 0.6 * skin.gone.value);
        actor.root.position.set(pos.x + (Math.random() - 0.5) * shake, pos.y + ground, pos.z);
        actor.root.rotation.set(this.rest?.flat ? this.rest.flat - Math.PI / 2 : 0, heading, 0);
        skin.frost.value = chill < 0.004 ? 0 : chill;
        skin.solid.value = solid < 0.01 ? 0 : solid;
        skin.flash.value *= Math.exp(-dt * 9);
        if (!actor.seen) continue;
        forms[name].update(frozen ? dt * 0.02 : dt, airborne ? 0 : speed, blow && name === form ? blow : null);
      }
      frosty(dt);
      // Frozen: ice closes around her feet
      solid += ((frozen ? 1 : 0) - solid) * Math.min(1, dt * (frozen ? 3.5 : 20));
      if (solid > 0.02) {
        // Pushed up out of the floor: a low, broken ring, higher behind her than in front
        for (let i = 0; i < 16; i++) {
          const a = i * 2.39996;
          const r = (form === "hero" ? 0.24 : 0.3) + 0.2 * ((i * 0.618) % 1);
          const behind = 0.5 - 0.5 * Math.cos(a);
          const high = (0.2 + 0.2 * ((i * 0.377) % 1) + 0.26 * behind) * (i % 3 ? 1.25 : 0.8);
          const up = clamp(solid * 1.5 - 0.5 * ((i * 0.271) % 1), 0, 1);
          const turn = heading + a;
          fx.pieces.put(i % 3 ? "ice-blade" : "ice-cluster", pos.x + Math.sin(turn) * r, -high * (1.05 - 0.75 * up), pos.z + Math.cos(turn) * r, high, { turn, lean: 0.3 + 0.35 * ((i * 0.53) % 1), wide: i % 3 ? 1.3 : 1 });
        }
      }
      // Steps
      if (!airborne && speed > 1 && down <= 0) {
        foot += (speed * dt) / (form === "hero" ? 1.05 : 0.8);
        if (foot > 1) {
          foot -= 1;
          sound.play("step-stone", { volume: form === "hero" ? 0.45 : 0.22, rate: form === "hero" ? 1 : 1.4, vary: 0.12 });
        }
      }
    },
  };
  return player;
}
