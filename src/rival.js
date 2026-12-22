// The hero, the fox or the innkeeper as an opponent who fights on their own: runs up, waits a moment, strikes, gets away and
// comes back. What they are asked is what golem.js answers, so duel.js can fight either.
import * as THREE from "three";

const HEALTH = 9;
const TOPPLE = 3; // damage in a row that throws them to the ground
const FORGET = 2.5; // s after which it no longer counts as in a row
const REMATCH = 4; // s after they were beaten
const JUMP = 5.3; // m/s, as in player.js
const GRAVITY = 14.8;
const HIGH = 0.3; // m off the ground is enough to let a wave pass below
const WITS = 0.6; // how often they get away from a slam
const REFLEX = 0.45; // how often they hop back from a blow and answer it at once
const HOP = 2.6; // m/s upwards
const STYLES = {
  hero: { radius: 0.28, start: 1.9, blows: 3, tell: [0.35, 0.8], away: [0.9, 1.7], chest: 1.15 },
  fox: { radius: 0.4, start: 2.3, blows: 1, tell: [0.25, 0.6], away: [0.7, 1.3], chest: 0.5 },
  innkeeper: { radius: 0.32, start: 1.8, blows: 3, tell: [0.4, 0.9], away: [1, 1.8], chest: 1.15 },
};
const { clamp, randFloat } = THREE.MathUtils;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * form: from loadElf(), loadFox() or loadInnkeeper(). style: one of STYLES. home: { x, z, heading }. size: m, radius of who they fight.
 * showWounds(dt, share): 0 unhurt, 1 beaten. onHit(dx, dz): a blow has landed, in that direction.
 */
export function createRival(form, style, { home, size, showWounds, onHit }) {
  const { radius, start, blows, tell, away, chest } = STYLES[style];
  const pos = new THREE.Vector3();
  const push = new THREE.Vector3(); // m/s, thrown or shoved
  let heading;
  let health;
  let speed;
  let turnRate;
  let rise;
  let airborne;
  let down; // s until they are up
  let hurtFor; // damage in a row
  let since; // s since the last of it
  let move; // the blow they are in
  let left; // blows left in this combo
  let wait; // s they stand before striking
  let flee; // s they still keep away
  let side = 1;
  let dodges = null; // whether they saw this slam coming
  let swung = false; // the player's blow is one they have already thought about
  let gone; // s since they were beaten

  function reset() {
    if (down > 0 || health <= 0) form.standUp();
    if (airborne) form.land?.();
    pos.set(home.x, 0, home.z);
    push.set(0, 0, 0);
    heading = home.heading;
    health = HEALTH;
    speed = turnRate = rise = down = hurtFor = since = flee = gone = 0;
    airborne = false;
    move = null;
    left = 0;
    wait = randFloat(...tell);
  }
  reset();
  form.root.rotation.order = "YXZ";

  function turnTo(want, rate, dt) {
    const step = clamp(wrap(want - heading), -rate * dt, rate * dt);
    heading += step;
    turnRate = step / dt;
    return Math.abs(wrap(want - heading));
  }
  function getAway() {
    flee = randFloat(...away);
    side = Math.random() < 0.5 ? -1 : 1;
    move = null;
    left = 0;
    wait = randFloat(...tell);
  }

  // Returns the speed they want.
  function think(dt, player, height, vulnerable, ready, { slam, swinging }) {
    const dx = player.x - pos.x;
    const dz = player.z - pos.z;
    const dist = Math.hypot(dx, dz);
    const towards = Math.atan2(dx, dz);
    const gap = dist - size; // m to the skin

    const surprised = swinging && !swung;
    swung = swinging;
    if (surprised && !airborne && gap < 2 && !(move?.time > 0.15) && Math.random() < REFLEX) {
      push.set(-dx / dist, 0, -dz / dist).multiplyScalar(5.5);
      heading = towards;
      airborne = true;
      rise = HOP;
      form.jump?.();
      move = null;
      flee = 0;
      wait = 0.05;
      return 0;
    }
    if (move) {
      move.time += dt;
      if (move.time < move.hit) turnTo(towards, 7, dt);
      if (!move.landed && move.time >= move.hit) {
        move.landed = true;
        if (gap < move.reach && Math.abs(wrap(towards - heading)) < 1.1 && vulnerable && height < 0.75) onHit(dx / dist, dz / dist);
      }
      if (!move) return 0; // that was the player's last health, see leave()
      if (move.time >= move.next && left > 0 && gap < start + 0.6 && ready) strike();
      else if (move.time >= move.length) getAway();
      return move && move.time < move.until && gap > 0.5 ? move.speed : 0;
    }
    if (!slam) dodges = null;
    else {
      dodges ??= Math.random() < WITS;
      const x = pos.x - slam.x;
      const z = pos.z - slam.z;
      if (dodges && Math.hypot(x, z) < slam.reach + 0.6) {
        turnTo(Math.atan2(x, z), 9, dt);
        if (slam.left < 0.12 && !airborne) {
          airborne = true;
          rise = JUMP;
          form.jump?.();
        }
        return form.runSpeed;
      }
    }
    if (flee > 0 || !ready) {
      flee -= dt;
      // In an arc around the player, further out while close.
      turnTo(towards + side * (gap < 2.6 ? 2.3 : 1.45), 6, dt);
      return gap > 6 ? 0 : form.runSpeed * 0.8;
    }
    const off = turnTo(towards, 7, dt);
    if (airborne) return 0;
    if (gap > start) return off < 1 ? form.runSpeed : form.walkSpeed;
    wait -= dt; // the moment in which one can see it coming
    if (wait <= 0 && off < 0.3) {
      left = blows;
      strike();
    }
    return 0;
  }
  function strike() {
    move = { ...form.attack(blows - left), time: 0, landed: false };
    left--;
  }

  return {
    pos,
    /** Every hit counts. */
    open: true,
    get health() {
      return health;
    },
    get alive() {
      return health > 0 && down <= 0;
    },
    get engaged() {
      return health > 0;
    },
    falling: false,
    reset,
    /** The player is beaten: they keep off, and are unhurt again. */
    leave() {
      health = HEALTH;
      getAway();
    },
    inReach(from, facing, reach, around = false) {
      if (health <= 0 || down > 0.4 || (around && pos.y > HIGH)) return false;
      const dx = pos.x - from.x;
      const dz = pos.z - from.z;
      return Math.hypot(dx, dz) < reach + radius && (around || Math.abs(wrap(Math.atan2(dx, dz) - facing)) < 1.2);
    },
    hurt(damage, at) {
      if (health <= 0) return 0;
      const loss = Math.min(health, damage);
      health -= loss;
      hurtFor += loss;
      since = 0;
      push.set(pos.x - at.x, 0, pos.z - at.z).normalize().multiplyScalar(1.6);
      at.y = pos.y + chest;
      if (health <= 0 || hurtFor >= TOPPLE) {
        if (airborne) form.land?.();
        airborne = false;
        push.multiplyScalar(health <= 0 || damage > 2 ? 3 : 2);
        heading = Math.atan2(-push.x, -push.z);
        down = form.knockDown(health <= 0);
        if (health <= 0) down = Infinity;
        hurtFor = gone = 0;
        getAway();
      } else if (Math.random() < 0.5) getAway();
      return loss;
    },
    /** player's doings: swinging: a blow is on its way, slam: { left: s until it lands, x, z, reach } or null. ready: false while the player is on the floor. */
    update(dt, player, height, vulnerable, ready, doings) {
      since += dt;
      if (since > FORGET) hurtFor = 0;
      if (health <= 0) {
        gone += dt;
        if (gone > REMATCH) {
          form.standUp();
          health = HEALTH;
          down = 0;
          flee = 2;
        }
      }
      down -= dt;
      turnRate = 0;
      const want = down > 0 ? 0 : think(dt, player, height, vulnerable, ready, doings);
      speed += (want - speed) * Math.min(1, dt * (move ? 22 : down > 0 ? 30 : 7));
      pos.x += (Math.sin(heading) * speed + push.x) * dt;
      pos.z += (Math.cos(heading) * speed + push.z) * dt;
      push.multiplyScalar(Math.exp(-dt * 3.5));
      if (airborne) {
        pos.y += rise * dt;
        rise -= GRAVITY * dt;
        if (pos.y <= 0) {
          pos.y = 0;
          airborne = false;
          form.land?.();
        }
      }
      form.root.position.copy(pos);
      form.root.rotation.y = heading;
      form.update(dt, speed, turnRate);
      showWounds(dt, 1 - health / HEALTH);
    },
    /** Keeps the player from walking through them. */
    pushOut(position, playerRadius) {
      if (down > 0 || pos.y > 0.4) return;
      const dx = position.x - pos.x;
      const dz = position.z - pos.z;
      const d = Math.hypot(dx, dz);
      const reach = radius + playerRadius;
      if (d >= reach || d < 1e-4) return;
      position.x = pos.x + (dx / d) * reach;
      position.z = pos.z + (dz / d) * reach;
    },
    clearView: () => 1,
  };
}
